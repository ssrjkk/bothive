import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { createElement, type ComponentPropsWithoutRef } from 'react';
import Bots from '../pages/Bots';

vi.mock('../api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
  BASE: '/api',
}));

// Match the Link contract without loading the second React copy used by the
// workspace-hoisted router under the root Vitest configuration.
vi.mock('react-router-dom', () => ({
  Link: ({ to, ...props }: ComponentPropsWithoutRef<'a'> & { to: string }) =>
    createElement('a', { ...props, href: to }),
}));

import { api } from '../api';

const mockGet = vi.mocked(api.get);

describe('Bots page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue([]);
  });

  it('renders page header', async () => {
    render(<Bots />);
    expect(screen.getByText('Bots')).toBeInTheDocument();
  });

  it('fetches bots on mount', async () => {
    render(<Bots />);
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/bots');
    });
  });

  it('renders bot names as links to their editors', async () => {
    mockGet.mockResolvedValue([
      {
        id: '1',
        name: 'Test Bot',
        platform: 'telegram',
        status: 'running',
        createdAt: '2024-01-01',
      },
    ]);
    render(<Bots />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Test Bot' })).toHaveAttribute('href', '/bots/1');
    });
  });

  it('renders create bot button', async () => {
    render(<Bots />);
    await waitFor(() => {
      expect(screen.getByText('Create Bot')).toBeInTheDocument();
    });
  });

  it('renders empty state when no bots', async () => {
    mockGet.mockResolvedValue([]);
    render(<Bots />);
    await waitFor(() => {
      expect(screen.getByText('No bots match your filters')).toBeInTheDocument();
    });
  });
});
