# Security model

BotHive treats the data it holds as sensitive: platform tokens, chat credentials and admin sessions. This page documents how they are protected and what operators must do to keep a deployment safe.

## Secrets at rest

- **Account credentials** (tokens, refresh tokens, client secrets, API keys) are encrypted with **AES-256-GCM** before they touch the database. The API never returns them — it only reports `credentials.token: true` / `hasSecret: true`.
- **Webhook HMAC secrets** are encrypted with the same cipher (`enc:` prefix). Legacy plaintext values still verify on delivery, but every new write is encrypted — decrypting happens only at delivery time inside the workers.
- The `ENCRYPTION_KEY` (32-byte hex) is validated at startup; the API **refuses to start** without it. The system supports key versioning and rotation via `ENCRYPTION_KEYS` (see [Key rotation](#key-rotation) below).
- **Passwords** are hashed with **scrypt** plus a global `PASSWORD_PEPPER`. The API also refuses to start without a strong pepper.
- Sessions use **httpOnly**, `SameSite=Lax` cookies carrying short-lived JWTs. A constant-time dummy hash keeps login timing uniform for unknown emails.

### Key rotation

BotHive supports **key versioning** for encryption keys. Each encrypted credential is prefixed with its key version (e.g., `enc:v1:...`), allowing the system to decrypt data encrypted with older keys.

**Single key (legacy mode):** Set `ENCRYPTION_KEY` for backward compatibility. All data is encrypted with version `v1`.

**Multiple keys (rotation mode):** Set `ENCRYPTION_KEYS` with comma-separated `version:key` pairs. The **last** entry is the current encryption key; all previous entries are legacy keys used only for decryption.

Example:

```bash
ENCRYPTION_KEYS="v1:old-key,v2:new-key"
```

This configuration:

- Encrypts new data with `v2` (derived from `new-key`)
- Decrypts `enc:v1:...` data using `old-key`
- Decrypts `enc:v2:...` data using `new-key`

**Rotation procedure:**

1. Add the new key to `ENCRYPTION_KEYS` while keeping the old key:
   ```bash
   ENCRYPTION_KEYS="v1:old-key,v2:new-key"
   ```
2. Deploy to all API and worker instances (rolling restart is safe — both keys are available).
3. Trigger re-encryption: `POST /api/backup/rotate-encryption` (admin only). This re-encrypts all stored credentials with the current key (`v2`).
4. Verify all bots, webhooks, and proxies still work.
5. Once confirmed, remove the old key:
   ```bash
   ENCRYPTION_KEYS="v2:new-key"
   ```
   Or revert to single-key mode:
   ```bash
   ENCRYPTION_KEY="new-key"
   ```

> **Important:** The rotation endpoint (`POST /api/backup/rotate-encryption`) re-encrypts all credentials in the database. Run it during a maintenance window and verify functionality before removing the old key.

## Authentication & RBAC

- JWTs are **pinned to issuer/audience** (`bothive` / `bothive-dashboard`) at both signing and verification, so a token minted for another service cannot be replayed against the API.
- Roles are **re-read from the database on every request**, never trusted from the JWT claim — a demoted or deleted user loses access immediately, even with a stale token. The WebSocket log stream does the same re-check.
- Fail-closed: an unknown/missing role resolves to read-only `viewer`.
- Only `admin` can create/delete users, change roles, and manage scripts, queues, webhooks, settings, backups and **bulk operations**. `viewer` is read-only (GET/HEAD/OPTIONS only).
- Bulk-operation errors are returned as a fixed `operation failed` message — raw exception text is never echoed to clients.
- BotHive refuses to demote or delete the **last admin**, and you cannot delete your own account.
- Login, registration and password changes are **rate-limited** in Redis.
- User management is only reachable by admins: `POST/DELETE /api/auth/users`, `PATCH /api/auth/users/:id/role`.

## SSRF hardening

- Webhook targets and script `fetch` URLs are checked against **private / loopback** ranges.
- DNS checks are enabled by default, resolve hostnames and reject private-IP results; setting `WEBHOOK_DNS_CHECK=false` disables hostname resolution checks and should not be used in production.
- Script `fetch` re-validates **every redirect hop**. DNS checking is separate from connection establishment; restrict worker egress to approved destinations as defense in depth.
- `ALLOW_PRIVATE_WEBHOOK_URLS=true` disables these protections — it must never be set in production.

## Sandbox

**Trust boundary:** only reviewed, trusted administrator-authored scripts and filter expressions are supported. [Node's VM](https://nodejs.org/api/vm.html) is not a security boundary and a worker thread is not an isolated OS process. Do not accept arbitrary third-party code.

- VM contexts disable string and WebAssembly code generation; API return values use sanitized wrappers. Synchronous execution has a timeout and scripts can have per-bot cooldowns.
- Custom actions execute in a worker thread started with an empty environment and a wall-clock timeout. Asynchronous runaways can be terminated without blocking the parent event loop.
- Custom action threads have a 128 MiB V8 old-generation limit (`Worker.resourceLimits.maxOldGenerationSizeMb`) and a concurrency cap. This does not cap external allocations or total RSS. In-process filters do not have independent heap quotas.
- Save-time pattern checks screen known unsafe code constructs, risky regexes and disallowed webhook URLs, including backup imports. They do not prove code safety.
- Untrusted code would require separate least-privilege OS/container isolation with CPU, memory, filesystem and network constraints.

- Backup imports reject payloads from a **newer format version** rather than silently mis-importing them.

## Transport & headers

- The API and dashboard emit security headers on every response: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy` and **HSTS** (`Strict-Transport-Security`).
- Login/register responses that carry the JWT in the body set `Cache-Control: no-store` so proxies and browsers cannot cache the token.
- Behind a proxy, terminate TLS there (Let's Encrypt / LB) and set `TRUST_PROXY=true` so `request.ip` honors `X-Forwarded-For` for correct rate limiting. Leave `TRUST_PROXY` unset when exposed directly to avoid IP spoofing.
- `EXPOSE_ERROR_STACK=true` includes stack traces in API errors — never enable it in production.

## Metrics

- `GET /metrics` is protected: `METRICS_TOKEN` (Bearer) if set, otherwise JWT auth. `METRICS_OPEN=true` disables protection — local experiments only.

## Operator checklist

- [ ] Unique, strong `JWT_SECRET`, `ENCRYPTION_KEY`, `PASSWORD_PEPPER` in `.env` — never committed.
- [ ] Use the first-admin bootstrap command for production and save the generated password. The fixed local demo seed is not for production.
- [ ] Only give `admin` to people who need it; prefer `viewer` for read-only access. Run only reviewed administrator-authored scripts and expressions.
- [ ] Keep `ALLOW_PRIVATE_WEBHOOK_URLS`, `EXPOSE_ERROR_STACK`, `METRICS_OPEN` unset.
- [ ] Set `TRUST_PROXY=true` exactly when the API is behind a trusted proxy.
- [ ] Backups (`GET /api/backup/export`) contain encrypted credentials — store the JSON like a secret.
- [ ] Verify release image signatures with `cosign verify` before deploying.
- [ ] Crypto bot responses never expose the wallet private key; a config save that omits it preserves the stored key. If a manual DB edit ever removes it, the wallet becomes address-only (workers only ever needed the address).

## Supply-chain integrity

- Releases sign Docker images with **cosign** (keyless, via GitHub OIDC). Verify a published image before deploying it:

  ```bash
  cosign verify ssrjkk/bothive-api:<tag> \
    --certificate-identity-regexp 'https://github.com/ssrjkk/bothive/.github/workflows/release.yml@refs/tags/v.*' \
    --certificate-oidc-issuer 'https://token.actions.githubusercontent.com'
  ```

  (Replace `bothive-api` with `bothive-workers` / `bothive-dashboard` and `<tag>` with the release tag.)

- Every push/PR builds a **CycloneDX SBOM** and runs a **Trivy misconfiguration scan** of `Dockerfile` and `docker-compose.yml` (CIS Docker Benchmark-aligned checks). Results land in the GitHub Security tab and workflow artifacts.
