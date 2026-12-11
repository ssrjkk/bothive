import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { ReactNode } from 'react';
import Dashboard from '../pages/Dashboard';

vi.mock('../api', () => ({
  api: {
    get: vi.fn(),
  },
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => children,
  BarChart: ({ children }: { children?: ReactNode }) => children,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Cell: () => null,
}));

import { api } from '../api';

const mockGet = vi.mocked(api.get);

describe('Dashboard page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockImplementation((path: string) => {
      if (path === '/stats') return Promise.resolve({ byPlatform: [], byStatus: [] });
      if (path.startsWith('/logs')) return Promise.resolve({ logs: [] });
      if (path === '/health/workers') return Promise.resolve([]);
      return Promise.resolve({});
    });
  });

  it('renders page header', async () => {
    render(<Dashboard />);
    await waitFor(() => {
      expect(screen.getByText('Bots by Platform')).toBeInTheDocument();
    });
  });

  it('fetches dashboard data on mount', async () => {
    render(<Dashboard />);
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalled();
    });
  });
  it('keeps the last fleet snapshot visible and labels it stale until retry succeeds', async () => {
    let statsReads = 0;
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/stats') {
        if (++statsReads === 2) throw new Error('synthetic unavailable');
        return { totalBots: 4, activeBots: 2, byPlatform: [], byStatus: [] };
      }
      if (path.startsWith('/logs')) return { logs: [] };
      if (path === '/health/workers') return [{ platform: 'telegram', alive: true, activeBots: 2 }];
      return {};
    });
    render(<Dashboard />);
    expect(await screen.findByRole('heading', { name: 'Fleet overview' })).toBeInTheDocument();
    expect(screen.getByText('WORKERS ONLINE')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open bot fleet' })).toHaveAttribute('href', '/bots');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh dashboard' }));
    expect(await screen.findByText('Stale snapshot')).toBeInTheDocument();
    expect(screen.getByText('Bots by Platform')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry refresh' }));
    await waitFor(() => expect(screen.queryByText('Stale snapshot')).not.toBeInTheDocument());
  });
});
