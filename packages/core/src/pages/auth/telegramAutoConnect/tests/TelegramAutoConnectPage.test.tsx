import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TelegramAutoConnectPage from '../TelegramAutoConnectPage';

const { connectEmail } = vi.hoisted(() => ({
  connectEmail: {
    isConnecting: false,
    connectFailed: false,
    retryConnect: vi.fn(),
    channelGate: null as null | {
      isChecking: boolean;
      notSubscribed: boolean;
      join: () => void;
      check: () => void;
    },
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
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
    connectEmail.channelGate = null;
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

  const gate = (overrides = {}) => ({
    isChecking: false,
    notSubscribed: false,
    join: vi.fn(),
    check: vi.fn(),
    ...overrides,
  });

  it('asks to join the channel, with a button to join and one to check', () => {
    connectEmail.channelGate = gate();
    render(<TelegramAutoConnectPage />);

    fireEvent.click(screen.getByRole('button', { name: 'channelGate.join' }));
    fireEvent.click(screen.getByRole('button', { name: 'channelGate.check' }));

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(connectEmail.channelGate.join).toHaveBeenCalledTimes(1);
    expect(connectEmail.channelGate.check).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('channelGate.notSubscribed')).toBeNull();
  });

  it('says the subscription was not found after a failed check', () => {
    connectEmail.channelGate = gate({ notSubscribed: true });

    render(<TelegramAutoConnectPage />);

    expect(screen.getByText('channelGate.notSubscribed')).toBeTruthy();
  });

  it('does not check twice while a check is running', () => {
    connectEmail.channelGate = gate({ isChecking: true });
    render(<TelegramAutoConnectPage />);

    fireEvent.click(screen.getByRole('button', { name: /channelGate.check/ }));

    expect(connectEmail.channelGate.check).not.toHaveBeenCalled();
  });

  it('cannot be closed without subscribing', () => {
    connectEmail.channelGate = gate();
    render(<TelegramAutoConnectPage />);

    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});
