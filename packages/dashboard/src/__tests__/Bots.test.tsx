import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Bots from '../pages/Bots';

vi.mock('../api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
  BASE: '/api',
}));

import { api } from '../api';

const mockGet = vi.mocked(api.get);
function renderBots() {
  return render(
    <MemoryRouter>
      <Bots />
    </MemoryRouter>,
  );
}

describe('Bots page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue([]);
  });

  it('renders page header', async () => {
    renderBots();
    expect(screen.getByText('Bots')).toBeInTheDocument();
  });

  it('fetches bots on mount', async () => {
    renderBots();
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
    renderBots();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Test Bot' })).toHaveAttribute('href', '/bots/1');
    });
  });

  it('renders create bot button', async () => {
    renderBots();
    await waitFor(() => {
      expect(screen.getByText('Create Bot')).toBeInTheDocument();
    });
  });

  it('renders empty state when no bots', async () => {
    mockGet.mockResolvedValue([]);
    renderBots();
    await waitFor(() => {
      expect(screen.getByText('No bots match your filters')).toBeInTheDocument();
    });
  });
});
