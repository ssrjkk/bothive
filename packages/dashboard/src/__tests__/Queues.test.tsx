import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import Queues from '../pages/Queues';

vi.mock('../api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

import { api } from '../api';

const mockGet = vi.mocked(api.get);
const mockPost = vi.mocked(api.post);

describe('Queues page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/queues') return [];
      if (path === '/queues/failed') return [];
      if (path === '/queues/dead-letter') return [];
      return [];
    });
  });

  it('renders page header', async () => {
    render(<Queues />);
    expect(screen.getByText('Queues')).toBeInTheDocument();
  });

  it('fetches queue metrics on mount', async () => {
    render(<Queues />);
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/queues');
    });
    expect(mockGet).toHaveBeenCalledWith('/queues/failed');
    expect(mockGet).toHaveBeenCalledWith('/queues/dead-letter');
  });

  it('renders queue data when loaded', async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/queues') {
        return [
          { platform: 'telegram', waiting: 5, active: 2, completed: 100, failed: 3, delayed: 1 },
        ];
      }
      return [];
    });
    render(<Queues />);
    await waitFor(() => {
      expect(screen.getAllByText('telegram').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('renders dead-letter jobs and replays one', async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/queues/dead-letter') {
        return [
          {
            id: 'dlq-1',
            platform: 'twitch',
            name: 'connect',
            type: 'connect',
            botId: 'b1',
            failedReason: 'boom',
            attemptsMade: 3,
            timestamp: Date.now(),
          },
        ];
      }
      return [];
    });
    render(<Queues />);
    await waitFor(() => {
      expect(screen.getByText('boom')).toBeInTheDocument();
    });
    const replayButton = screen.getAllByRole('button', { name: 'Replay' })[0];
    fireEvent.click(replayButton);
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith('/queues/dead-letter/twitch/dlq-1/replay');
    });
  });

  it('shows why replay failed and refreshes a job that may no longer exist', async () => {
    mockGet.mockImplementation(async (path: string) =>
      path === '/queues/dead-letter'
        ? [
            {
              id: 'stale-job',
              platform: 'telegram',
              failedReason: 'worker failed',
              attemptsMade: 3,
              timestamp: 1,
            },
          ]
        : [],
    );
    mockPost.mockRejectedValueOnce(new Error('Dead-letter job not found'));
    render(<Queues />);

    fireEvent.click(await screen.findByRole('button', { name: 'Replay' }));

    expect(
      await screen.findByText('Could not replay job: Dead-letter job not found'),
    ).toBeVisible();
    await waitFor(() =>
      expect(mockGet.mock.calls.filter(([path]) => path === '/queues')).toHaveLength(2),
    );
    expect(screen.getByRole('button', { name: 'Replay' })).toBeEnabled();
  });

  it('shows partial batch replay and refreshes the remaining dead-letter jobs', async () => {
    const job = { id: 'pending-job', platform: 'twitch', attemptsMade: 3, timestamp: 1 };
    let remaining = [job, { ...job, id: 'replayed-job' }];
    mockGet.mockImplementation(async (path: string) =>
      path === '/queues/dead-letter' ? remaining : [],
    );
    mockPost.mockImplementationOnce(async () => {
      remaining = [job];
      throw new Error('Replayed 1, failed 1');
    });
    render(<Queues />);

    fireEvent.click(await screen.findByRole('button', { name: 'Replay all' }));

    expect(
      await screen.findByText('Could not replay all jobs: Replayed 1, failed 1'),
    ).toBeVisible();
    expect(await screen.findByText('Dead Letter Queue (1)')).toBeVisible();
  });

  it('renders refresh button', async () => {
    render(<Queues />);
    await waitFor(() => {
      expect(screen.getByText('Refresh')).toBeInTheDocument();
    });
  });
});
