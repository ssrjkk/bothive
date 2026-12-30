// @vitest-environment node
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { decryptCredential } from '@bothive/core';
import { accountRoutes } from '../routes/accounts.js';
import { webhookRoutes } from '../routes/webhooks.js';
import { errorHandler } from '../middleware/error-handler.js';

vi.mock('../utils/auth-hook.js', () => ({
  requireAuth: async (request: FastifyRequest) => {
    Object.assign(request, { user: { id: 'u1', role: 'admin' } });
  },
}));

describe('account and webhook request validation', () => {
  let app: FastifyInstance;
  type MutationInput = { data: Record<string, unknown> };
  const accountCreate = vi.fn(async ({ data }: MutationInput) => ({ id: 'a1', ...data }));
  const accountUpdate = vi.fn(async ({ data }: MutationInput) => ({ id: 'a1', ...data }));
  const botFind = vi.fn(async () => null);
  const webhookCreate = vi.fn(async ({ data }: MutationInput) => ({ id: 'w2', ...data }));
  const webhookUpdate = vi.fn(async ({ data }: MutationInput) => ({ id: 'w1', ...data }));
  const count = async () => 0;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = Fastify();
    app.setErrorHandler(errorHandler);
    app.decorateRequest('prisma');
    app.addHook('onRequest', async (request) => {
      Object.assign(request, {
        prisma: {
          account: {
            count,
            create: accountCreate,
            update: accountUpdate,
            findUnique: async () => ({
              id: 'a1',
              name: 'A',
              platform: 'twitch',
              _count: { bots: 0 },
            }),
          },
          bot: { count, findUnique: botFind },
          webhook: {
            count,
            create: webhookCreate,
            findUnique: async () => ({
              id: 'w1',
              name: 'W',
              url: 'https://example.com/hook',
              events: ['message'],
              secret: null,
              enabled: true,
            }),
            update: webhookUpdate,
          },
        },
      });
    });
    await app.register(accountRoutes, { prefix: '/accounts' });
    await app.register(webhookRoutes, { prefix: '/webhooks' });
  });

  afterEach(async () => {
    await app.close();
  });

  it('retains the Client Secret submitted by the dashboard without revealing it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/accounts',
      payload: {
        name: 'Twitch',
        platform: 'twitch',
        credentials: { clientId: 'test-id', secret: 'test-secret' },
      },
    });
    expect(res.statusCode).toBe(200);
    expect(
      decryptCredential(accountCreate.mock.calls[0][0].data.secret as string | undefined),
    ).toBe('test-secret');
    expect(res.json().data.credentials.secret).toBe(true);
    expect(res.json().data).not.toHaveProperty('secret');
    expect(res.body).not.toContain('test-secret');
  });

  it('accepts the documented clientSecret and accessToken aliases on create', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/accounts',
      payload: {
        name: 'Youtube',
        platform: 'youtube',
        credentials: { clientSecret: 'alias-secret', accessToken: 'alias-token' },
      },
    });
    expect(res.statusCode).toBe(200);
    const data = accountCreate.mock.calls[0][0].data;
    expect(decryptCredential(data.secret as string | undefined)).toBe('alias-secret');
    expect(decryptCredential(data.token as string | undefined)).toBe('alias-token');
  });

  it('keeps explicit credential clearing supported by PATCH', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/accounts/a1',
      payload: { credentials: { secret: null, apiKeys: [] } },
    });
    expect(res.statusCode).toBe(200);
    expect(accountUpdate.mock.calls[0][0].data).toEqual({ secret: null, apiKeys: [] });
  });

  it('rejects malformed account credentials instead of silently discarding them', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/accounts/a1',
      payload: { credentials: { token: 42 } },
    });
    expect(res.statusCode).toBe(422);
    expect(accountUpdate).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('rejects blank webhook bot IDs on create or update', async (botId) => {
    const create = await app.inject({
      method: 'POST',
      url: '/webhooks',
      payload: { name: 'Fixture', url: 'https://example.com/hook', events: ['message'], botId },
    });
    const update = await app.inject({
      method: 'PATCH',
      url: '/webhooks/w1',
      payload: { botId },
    });
    expect(create.statusCode).toBe(422);
    expect(update.statusCode).toBe(422);
    expect(botFind).not.toHaveBeenCalled();
    expect(webhookCreate).not.toHaveBeenCalled();
    expect(webhookUpdate).not.toHaveBeenCalled();
  });

  it('keeps null as the explicit all-bots selection', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/webhooks/w1',
      payload: { botId: null },
    });
    expect(res.statusCode).toBe(200);
    expect(webhookUpdate.mock.calls[0][0].data).toMatchObject({ botId: null });
  });

  it.each([
    ['PATCH', '/accounts/a1'],
    ['POST', '/webhooks'],
    ['PATCH', '/webhooks/w1'],
  ] as const)('returns validation error for null JSON body on %s %s', async (method, url) => {
    const res = await app.inject({
      method,
      url,
      headers: { 'content-type': 'application/json' },
      payload: 'null',
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(accountUpdate).not.toHaveBeenCalled();
    expect(webhookUpdate).not.toHaveBeenCalled();
  });
});
