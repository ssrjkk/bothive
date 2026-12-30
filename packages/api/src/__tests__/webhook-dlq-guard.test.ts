// @vitest-environment node
import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queue = vi.hoisted(() => ({
  getJob: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('bullmq', () => ({
  Queue: class {
    getJob = queue.getJob;
    add = queue.add;
    remove = queue.remove;
  },
  Job: class {},
}));
vi.mock('ioredis', () => ({ Redis: class { on = vi.fn(); } }));
vi.mock('@bothive/core', () => ({ redisConnectionOptions: () => ({}) }));
vi.mock('../otel.js', () => ({ getBullmqOtel: () => undefined }));
vi.mock('../utils/auth-hook.js', () => ({
  requireAuth: async () => {},
  requireAdmin: async () => {},
}));

import { replayDeadLetterJob } from '../services/queue.js';
import { queueRoutes } from '../routes/queues.js';

describe('unavailable webhook dead-letter replay', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    queue.getJob.mockResolvedValue({ id: 'fixture', data: { type: 'deliver' } });
  });

  it('retains the local record without enqueuing any outgoing delivery', async () => {
    const result = await replayDeadLetterJob('webhook', 'fixture');
    expect(result).toEqual({
      ok: false,
      code: 'REPLAY_UNAVAILABLE',
      reason: 'Webhook replay unavailable; dead-letter record retained',
    });
    expect(queue.getJob).toHaveBeenCalledWith('fixture');
    expect(queue.add).not.toHaveBeenCalled();
    expect(queue.remove).not.toHaveBeenCalled();
  });

  it('reports an explicit non-delivery result instead of success or not-found', async () => {
    const app = Fastify();
    try {
      await app.register(queueRoutes);
      const res = await app.inject({ method: 'POST', url: '/dead-letter/webhook/fixture/replay' });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ success: false, error: { code: 'REPLAY_UNAVAILABLE' } });
      expect(queue.add).not.toHaveBeenCalled();
      expect(queue.remove).not.toHaveBeenCalled();
      queue.getJob.mockResolvedValueOnce(undefined);
      const absent = await app.inject({ method: 'POST', url: '/dead-letter/webhook/missing/replay' });
      expect(absent.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
