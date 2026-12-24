# Script engine

Scripts are the automation layer of BotHive. Each script is attached to a **bot**, fires on a platform **trigger** (or a timer), and runs in a restricted Node `vm` context. Only reviewed administrator-authored code is supported.

## Triggers

| Trigger        | Fires when                                        |
| -------------- | ------------------------------------------------- |
| `message`      | the bot receives a chat message                   |
| `follow`       | someone follows the channel/account               |
| `subscribe`    | someone subscribes (or gifts a sub)               |
| `donation`     | a donation / bit / super-chat is detected         |
| `comment`      | a comment is received (e.g. YouTube live chat)    |
| `interval`     | on a timer (see `INTERVAL_POLL_MS`, default 30s)  |
| `raid`         | the channel is raided (Twitch)                    |
| `host`         | the channel is hosted (Twitch)                    |
| `price`        | a crypto price threshold is crossed               |
| `signal`       | a crypto trading signal fires                     |
| `trade`        | a crypto trade executes                           |
| `reaction`     | a reaction is added to a message (Discord, Slack) |
| `member_join`  | a member joins (Discord, Slack)                   |
| `team_join`    | a user joins the workspace (Slack)                |
| `like`         | a post is liked (Bluesky)                         |
| `repost`       | a post is reposted (Bluesky)                      |
| `mention`      | the bot is mentioned (Bluesky)                    |
| `quote`        | a post is quoted (Bluesky)                        |
| `reply`        | a reply is received (Bluesky)                     |
| `notification` | a notification is received (Bluesky)              |

## The event object (`ctx.event`)

Every trigger receives an event object. Besides the platform payload fields
(merged at top level, e.g. `ctx.event.text`, `ctx.event.chatId`), it always
carries the envelope fields:

| Field       | Meaning                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| `type`      | the trigger type (`message`, `follow`, ...)                                                               |
| `platform`  | `telegram` / `twitch` / `youtube` / `twitter` / `discord` / `slack` / `bluesky` / `crypto`                |
| `botId`     | the bot the event belongs to                                                                              |
| `timestamp` | ISO timestamp of the original emission                                                                    |
| `v`         | contract version of the payload shape (see `packages/core/src/contracts/`) — bump-safe parsing            |
| `eventId`   | idempotency key (derived from the platform's natural id when one exists)                                  |
| `replayed`  | `true` when the event was re-emitted by the replay API — use it to skip side effects that must not repeat |

A script can therefore write `if (ctx.event.replayed) return;` to avoid acting
on replays, or key its own dedup state on `ctx.event.eventId`.

## Actions exposed to scripts

| Action                                     | Platform           | Description                                                 |
| ------------------------------------------ | ------------------ | ----------------------------------------------------------- |
| `sendMessage(chatId, text)`                | telegram           | send a chat message                                         |
| `sendPhoto(chatId, url)`                   | telegram           | send a photo by URL                                         |
| `deleteMessage(chatId, msgId)`             | telegram           | delete a message                                            |
| `say(channel, text)`                       | twitch             | send an IRC message                                         |
| `timeout(channel, user, seconds, reason?)` | twitch             | timeout a viewer                                            |
| `tweet(text)`                              | twitter            | post a tweet                                                |
| `reply(text, tweetId?)`                    | twitter            | reply to the triggering event                               |
| `react(...)`                               | telegram / twitter | react to a message / tweet                                  |
| `post(text)`                               | bluesky            | post a new message                                          |
| `like(uri, cid)`                           | bluesky            | like a post                                                 |
| `repost(uri, cid)`                         | bluesky            | repost a post                                               |
| `follow(did)`                              | bluesky            | follow a user                                               |
| `addReaction(channelId, msgId, emoji)`     | discord / slack    | add a reaction to a message                                 |
| `updateMessage(channel, ts, text)`         | slack              | update a message                                            |
| `openModal(triggerId, view)`               | slack              | open a modal dialog                                         |
| `log(level, msg)`                          | all                | write to the bot's log stream                               |
| `fetch(url, opts)`                         | all                | SSRF-guarded HTTP fetch (checked on **every** redirect hop) |
| `remember(key, value, ttl)`                | all                | store a value in the bot's Redis-backed memory              |
| `recall(key)`                              | all                | read a value from memory                                    |
| `forget(key)`                              | all                | remove a value from memory                                  |
| `getPrice(symbol)`                         | crypto             | latest price for a trading pair                             |
| `getCandles(symbol, interval?, limit?)`    | crypto             | OHLC candles (`interval` defaults to `15m`)                 |
| `getBalance(asset)`                        | crypto             | exchange balance for one asset                              |
| `getWallet()`                              | crypto             | the bot's generated EVM wallet address                      |
| `marketBuy(symbol, amountUsdt)`            | crypto             | market BUY for a USDT amount                                |
| `marketSell(symbol, quantity)`             | crypto             | market SELL for a base-asset quantity                       |

Actions are only exposed where the platform adapter implements them; calling a missing action fails the script safely.

### Crypto actions

The six `crypto` actions above execute **only while a crypto worker is running**. That worker is opt-in and is not started by `docker compose up`:

```bash
docker compose --profile crypto up -d workers-crypto
```

Without it, a crypto bot's scripts are accepted, saved and scheduled, but nothing consumes the work — the actions never run and no error is raised. See [Crypto trading (opt-in)](../README.md#crypto-trading-opt-in) for the safety defaults (`tradeMode` defaults to `dry`; `maxDailyOrderValueUsdt` defaults to `0`, i.e. no daily cap) before enabling it.

## Script API types

The `api` and `ctx` sandbox globals are typed, so editors give you autocomplete and type-checking while writing scripts. Declarations are generated from `packages/workers/src/script-api.ts` into [docs/script-api.d.ts](script-api.d.ts) — point your editor at that file (or the source of truth) when authoring scripts.

Regenerate after changing the script API:

```bash
npm run script:types
```

## Execution limits

- A per-script `maxExecutionMs` (100–600 000 ms; unset = no global limit) caps the **whole action chain** against a wall-clock deadline: once the deadline passes, the script stops between steps and the worker logs a warning. It is validated at save time, so scripts can't accidentally run forever.
- Each custom action has a synchronous VM timeout and a worker-thread wall-clock timeout; neither makes arbitrary code safe.
- Per-bot `rateLimitPerMinute` in the bot config limits how many actions that bot can dispatch per minute (enforced via Redis across the whole worker fleet), on top of the global per-window limit.

## Execution safeguards and trust boundary

- Node VM contexts expose restricted globals and sanitize API return values. They are [not a security boundary](https://nodejs.org/api/vm.html) for arbitrary code.
- Script `fetch` re-checks redirects against the configured SSRF policy.
- Custom action threads have a wall-clock timeout and a V8 old-generation limit, not a complete process memory quota. In-process filters have a synchronous timeout and no independent heap limit.
- Scripts can have a per-bot cooldown. Only trusted administrators should supply scripts or expressions; review generated and imported scripts before enabling them.

## Save-time safety checks

The API validates a script's config before it is stored (and again on backup import):

- **risky regex patterns** are screened for known catastrophic-backtracking constructs; this is not a proof that all accepted patterns are safe.
- **custom code** is screened for known risky tokens and patterns (such as `constructor`, `process`, and `globalThis`); these checks are not comprehensive.
- **webhook URLs** inside scripts must pass the same SSRF rules as the Webhooks feature.

## Management

- **Manual CRUD** — `POST /api/scripts`, `GET/PATCH/DELETE /api/scripts/:id`.
- **Generator** — `GET /api/scripts/patterns` lists reusable prompt patterns; `POST /api/scripts/generate` turns a pattern + params into a draft script you can review before enabling.
- **Test** — `POST /api/scripts/:id/test` publishes a synthetic event (`sample`) straight into the bot's trigger channel, letting you dry-run a script without waiting for a real event.
- **Bulk ops** — `POST /api/bulk/scripts` with `enable` / `disable` / `delete`.

Changes are broadcast to workers over Redis pub/sub, so a script edit takes effect without restarts.
