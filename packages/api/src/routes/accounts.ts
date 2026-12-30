import type { FastifyInstance } from 'fastify';
import { CreateAccountSchema, UpdateAccountSchema, encryptCredential } from '@bothive/core';
import { parsePage } from '../utils/query.js';
import { requireAuth } from '../utils/auth-hook.js';
import {
  requestOwnerId,
  ownerScopedUnique,
  ownerScopedWhere,
  sendNotFound,
} from '../utils/tenancy.js';
import { checkQuota } from '@bothive/core';

const CREDENTIAL_FIELDS = [
  'token',
  'clientId',
  'secret',
  'refreshToken',
  'apiKey',
  'apiSecret',
] as const;

function encryptApiKeys(credentials?: Record<string, unknown>): Record<string, unknown> {
  const apiKeys = credentials?.apiKeys;
  if (!Array.isArray(apiKeys) || apiKeys.length === 0) return {};
  const encrypted = apiKeys
    .filter((pair): pair is { apiKey: string; apiSecret: string } =>
      Boolean(
        pair &&
        typeof pair === 'object' &&
        typeof (pair as { apiKey?: unknown }).apiKey === 'string' &&
        (pair as { apiKey: string }).apiKey.length > 0 &&
        typeof (pair as { apiSecret?: unknown }).apiSecret === 'string' &&
        (pair as { apiSecret: string }).apiSecret.length > 0,
      ),
    )
    .map((pair) => ({
      apiKey: encryptCredential(pair.apiKey),
      apiSecret: encryptCredential(pair.apiSecret),
    }));
  if (encrypted.length === 0) return {};
  return { apiKeys: encrypted };
}

function flattenCredentials(credentials?: Record<string, unknown>): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (!credentials) return data;
  for (const field of CREDENTIAL_FIELDS) {
    // Preserve the submitted canonical value, including explicit null clears;
    // only fall back to the API alias when the canonical field is absent.
    const canonical = credentials[field];
    const value =
      canonical !== undefined
        ? canonical
        : field === 'secret'
          ? credentials.clientSecret
          : field === 'token'
            ? credentials.accessToken
            : undefined;
    if (typeof value === 'string' && value.length > 0) {
      data[field] = encryptCredential(value);
    } else if (value === null) {
      // Explicit nulls clear the stored credential (PATCH only; POST ignores them).
      data[field] = null;
    }
  }
  if (Array.isArray(credentials.apiKeys) && credentials.apiKeys.length === 0) {
    // Explicit empty array clears the rotation pool.
    data.apiKeys = [];
  } else {
    Object.assign(data, encryptApiKeys(credentials));
  }
  return data;
}

function collectCredentials(account: {
  token?: string | null;
  clientId?: string | null;
  secret?: string | null;
  refreshToken?: string | null;
  apiKey?: string | null;
  apiSecret?: string | null;
  apiKeys?: unknown;
}): Record<string, boolean> {
  const present: Record<string, boolean> = {};
  for (const field of CREDENTIAL_FIELDS) {
    const value = account[field];
    if (typeof value === 'string' && value.length > 0) present[field] = true;
  }
  if (Array.isArray(account.apiKeys) && account.apiKeys.length > 0) {
    present.apiKeys = true;
  }
  return present;
}

function stripSecretFields(account: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...account };
  for (const field of CREDENTIAL_FIELDS) delete copy[field];
  delete copy.apiKeys;
  return copy;
}

export async function accountRoutes(app: FastifyInstance) {
  app.addHook('onRequest', requireAuth);

  app.get('/', { config: { rateLimit: { max: 180, timeWindow: '1 minute' } } }, async (request) => {
    const ownerId = requestOwnerId(request);
    const { take, skip } = parsePage(request.query as Record<string, unknown>, {
      limit: 100,
      maxLimit: 1000,
    });
    const accounts = await request.prisma.account.findMany({
      where: ownerScopedWhere(ownerId),
      include: { _count: { select: { bots: true } } },
      orderBy: { createdAt: 'desc' },
      take,
      skip,
    });
    return {
      success: true,
      data: accounts.map((account) => ({
        ...stripSecretFields(account),
        credentials: collectCredentials(account),
      })),
    };
  });

  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const account = await request.prisma.account.findUnique({
      where: ownerScopedUnique(requestOwnerId(request), request.params.id),
      include: { bots: { select: { id: true, name: true, platform: true, status: true } } },
    });
    if (!account) return sendNotFound(reply);
    return {
      success: true,
      data: { ...stripSecretFields(account), credentials: collectCredentials(account) },
    };
  });

  app.post<{ Body: { name: string; platform: string; credentials?: Record<string, unknown> } }>(
    '/',
    async (request, reply) => {
      const parsed = CreateAccountSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(422).send({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input',
            details: parsed.error.flatten().fieldErrors,
          },
        });
      }

      const ownerId = requestOwnerId(request);
      const [accountCount, botCount, webhookCount] = await Promise.all([
        request.prisma.account.count({ where: { ownerId } }),
        request.prisma.bot.count({ where: { ownerId } }),
        request.prisma.webhook.count({ where: { ownerId } }),
      ]);
      const quota = checkQuota(
        { accounts: accountCount, bots: botCount, webhooks: webhookCount },
        'accounts',
      );
      if (!quota.ok) {
        return reply.status(429).send({ success: false, error: quota.error });
      }

      const account = await request.prisma.account.create({
        data: {
          name: parsed.data.name,
          platform: parsed.data.platform,
          ownerId,
          ...flattenCredentials(parsed.data.credentials),
        },
      });
      return {
        success: true,
        data: { ...stripSecretFields(account), credentials: collectCredentials(account) },
      };
    },
  );

  app.patch<{
    Params: { id: string };
    Body: { name?: string; platform?: string; credentials?: Record<string, unknown> };
  }>('/:id', async (request, reply) => {
    const ownerId = requestOwnerId(request);
    const account = await request.prisma.account.findUnique({
      where: ownerScopedUnique(ownerId, request.params.id),
      include: { _count: { select: { bots: true } } },
    });
    if (!account) return sendNotFound(reply);

    const parsed = UpdateAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(422).send({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid input',
          details: parsed.error.flatten().fieldErrors,
        },
      });
    }

    const { name, platform, credentials } = parsed.data;
    if (platform !== undefined && platform !== account.platform && account._count.bots > 0) {
      return reply.status(409).send({
        success: false,
        error: {
          code: 'CONFLICT',
          message: 'Cannot change platform while the account has bots',
        },
      });
    }

    const data: Record<string, unknown> = {};
    if (name !== undefined) data.name = name;
    if (platform !== undefined) data.platform = platform;
    Object.assign(data, flattenCredentials(credentials));

    const updated = await request.prisma.account.update({
      where: ownerScopedUnique(ownerId, request.params.id),
      data,
    });
    return {
      success: true,
      data: { ...stripSecretFields(updated), credentials: collectCredentials(updated) },
    };
  });

  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const ownerId = requestOwnerId(request);
    const account = await request.prisma.account.findUnique({
      where: ownerScopedUnique(ownerId, request.params.id),
      include: { _count: { select: { bots: true } } },
    });
    if (!account) return sendNotFound(reply);
    if (account._count.bots > 0) {
      return reply.status(409).send({
        success: false,
        error: {
          code: 'CONFLICT',
          message: `Account has ${account._count.bots} bot(s); delete or reassign them first`,
        },
      });
    }

    await request.prisma.account.delete({ where: ownerScopedUnique(ownerId, request.params.id) });
    return { success: true };
  });
}
