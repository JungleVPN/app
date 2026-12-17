import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TelegramAutoConnectPage from '../TelegramAutoConnectPage';

const { connectEmail } = vi.hoisted(() => ({
  connectEmail: {
    isConnecting: false,
    connectFailed: false,
    retryConnect: vi.fn(),
  },
}));

vi.mock('../useTelegramAutoConnect', () => ({ useTelegramAutoConnect: () => connectEmail }));
vi.mock('../../../../components', () => ({
  Loading: () => <p>loading</p>,
  LoadError: ({ reason, onRetry }: { reason: string; onRetry: () => void }) => (
    <button type='button' data-reason={reason} onClick={onRetry}>
      retry
    </button>
  ),
}));

describe('TelegramAutoConnectPage', () => {
  afterEach(() => {
    cleanup();
    connectEmail.isConnecting = false;
    connectEmail.connectFailed = false;
  });

  it('shows a spinner while the account is being created', () => {
    connectEmail.isConnecting = true;

    render(<TelegramAutoConnectPage />);

    expect(screen.getByText('loading')).toBeTruthy();
  });

  it('offers a retry once creating the account has failed', () => {
    connectEmail.connectFailed = true;
    render(<TelegramAutoConnectPage />);
    expect(screen.getByRole('button', { name: 'retry' }).getAttribute('data-reason')).toBe(
      'connect_email_to_tg',
    );

    fireEvent.click(screen.getByRole('button', { name: 'retry' }));

    expect(connectEmail.retryConnect).toHaveBeenCalledTimes(1);
  });

  it('never asks for an email, even before creating the account has started', () => {
    render(<TelegramAutoConnectPage />);

    expect(screen.getByText('loading')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
