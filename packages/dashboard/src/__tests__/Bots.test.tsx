import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import Bots from '../pages/Bots';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  BASE: '/api',
}));

let fixtureSearch = '';

vi.mock('react-router-dom', async () => {
  const React = await import('react');
  return {
    useSearchParams: () => React.useState(() => new URLSearchParams(fixtureSearch)),
    Link: ({
      to,
      state,
      ...props
    }: React.ComponentProps<'a'> & {
      to: string;
      state?: { botsSearch?: string };
    }) =>
      React.createElement('a', { ...props, href: to, 'data-previous-search': state?.botsSearch }),
  };
});

const mockGet = vi.mocked(api.get);
const sample = [
  {
    id: 'stream',
    name: 'Stream Assistant',
    platform: 'twitch',
    status: 'running',
    account: { name: 'Broadcast', id: 'a1' },
    _count: { logs: 12 },
    createdAt: '2024-01-01',
  },
  {
    id: 'help',
    name: 'Helpdesk',
    platform: 'telegram',
    status: 'idle',
    account: { name: 'Support', id: 'a2' },
    _count: { logs: 0 },
    createdAt: '2024-01-01',
  },
];

function mount(path = '/bots') {
  fixtureSearch = path.split('?')[1] ?? '';
  return render(<Bots />);
}

function mockBots(rows = sample) {
  mockGet.mockImplementation(async (path) => (path === '/bots' ? rows : []));
}

describe('Bots page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBots([]);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('renders the heading and fetches the bot list', async () => {
    mount();
    expect(screen.getByRole('heading', { name: 'Bots' })).toBeInTheDocument();
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/bots'));
  });

  it('shows a first-bot action only when the fleet is empty', async () => {
    mount();
    expect(await screen.findByText('No bots yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create your first bot' })).toBeInTheDocument();
  });

  it('uses a native editor link carrying the active search', async () => {
    mockBots();
    mount('/bots?q=%20BROADCAST%20');
    const link = await screen.findByRole('link', { name: 'Stream Assistant' });
    expect(link).toHaveAttribute('href', '/bots/stream');
    expect(link).toHaveAttribute('data-previous-search', 'q=+BROADCAST+');
    expect(screen.queryByText('Helpdesk')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search by bot or account' })).toHaveValue(
      ' BROADCAST ',
    );
  });

  it('offers to clear mismatched filters, not create a bot', async () => {
    mockBots();
    mount('/bots?q=missing');
    expect(await screen.findByText('No bots match these filters')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create your first bot' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('link', { name: 'Helpdesk' })).toBeInTheDocument();
  });

  it('keeps last loaded results on refresh failure and recovers on retry', async () => {
    let attempts = 0;
    mockGet.mockImplementation(async (path) => {
      if (path !== '/bots') return [];
      if (++attempts === 2) throw new Error('Unavailable');
      return sample;
    });
    mount();
    await screen.findByRole('link', { name: 'Helpdesk' });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh bot list' }));
    expect(await screen.findByText('Could not refresh the bot list')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Helpdesk' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(screen.queryByText('Could not refresh the bot list')).not.toBeInTheDocument(),
    );
  });

  it('uses compact cards with the same editor link and controls on narrow screens', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(max-width: 1159px)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    mockBots();
    mount();
    const list = await screen.findByRole('list', { name: 'Bots list' });
    const card = within(list).getAllByRole('listitem')[0];
    expect(within(card).getByRole('link', { name: 'Stream Assistant' })).toHaveAttribute(
      'href',
      '/bots/stream',
    );
    expect(within(card).getByText('Broadcast')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
