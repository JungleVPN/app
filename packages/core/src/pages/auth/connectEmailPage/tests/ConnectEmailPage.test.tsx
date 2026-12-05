import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConnectEmailPage from '../ConnectEmailPage';

const { connectEmail } = vi.hoisted(() => ({
  connectEmail: {
    email: '',
    error: null as string | null,
    hasError: false,
    isLoading: false,
    isConnecting: false,
    connectFailed: false,
    retryConnect: vi.fn(),
    handleEmailChange: vi.fn(),
    handleSubmit: vi.fn(),
    step: 'email' as 'email' | 'code',
    otp: '',
    resendTimer: 0,
    handleOtpChange: vi.fn(),
    handleResend: vi.fn(),
    handleChangeEmail: vi.fn(),
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../../ui', () => ({
  Block: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  Paragraph: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('../useConnectEmail', () => ({ useConnectEmail: () => connectEmail }));
vi.mock('../../../../components', () => ({
  Loading: () => <p>loading</p>,
  LoadError: ({ reason, onRetry }: { reason: string; onRetry: () => void }) => (
    <button type='button' data-reason={reason} onClick={onRetry}>
      retry
    </button>
  ),
}));

describe('ConnectEmailPage', () => {
  afterEach(() => {
    cleanup();
    connectEmail.isConnecting = false;
    connectEmail.connectFailed = false;
    connectEmail.step = 'email';
    connectEmail.email = '';
    connectEmail.error = null;
    connectEmail.hasError = false;
    connectEmail.resendTimer = 0;
  });

  it('shows a spinner while the account is being created', () => {
    connectEmail.isConnecting = true;

    render(<ConnectEmailPage />);

    expect(screen.getByText('loading')).toBeTruthy();
  });

  it('offers a retry once creating the account has failed', () => {
    connectEmail.connectFailed = true;
    render(<ConnectEmailPage />);
    expect(screen.getByRole('button', { name: 'retry' }).getAttribute('data-reason')).toBe(
      'connect_email_to_tg',
    );

    fireEvent.click(screen.getByRole('button', { name: 'retry' }));

    expect(connectEmail.retryConnect).toHaveBeenCalledTimes(1);
  });

  it('asks for an email first', () => {
    render(<ConnectEmailPage />);

    expect(screen.getByText('connectEmailPage.enter_email')).toBeTruthy();
    expect(screen.queryByText('connectEmailPage.code_title')).toBeNull();
  });

  describe('when the email belongs to an existing account', () => {
    const showCodeStep = (overrides: Partial<typeof connectEmail> = {}) => {
      Object.assign(connectEmail, { step: 'code', email: 'owner@example.com', ...overrides });
      render(<ConnectEmailPage />);
    };

    it('asks for the code sent to that email instead of the email form', () => {
      showCodeStep();

      expect(screen.getByText('connectEmailPage.code_title')).toBeTruthy();
      expect(screen.getByText('owner@example.com')).toBeTruthy();
      expect(screen.getByLabelText('a11y.otpCode')).toBeTruthy();
      expect(screen.queryByText('connectEmailPage.enter_email')).toBeNull();
    });

    it('shows why the code was refused', () => {
      showCodeStep({ error: 'confirm.error_invalid_code', hasError: true });

      expect(screen.getByText('confirm.error_invalid_code')).toBeTruthy();
    });

    it('holds the resend button during the countdown', () => {
      showCodeStep({ resendTimer: 42 });

      const resend = screen.getByRole('button', { name: 'confirm.resend_in' });
      expect(
        resend.hasAttribute('disabled') || resend.getAttribute('aria-disabled') === 'true',
      ).toBe(true);
    });

    it('sends a new code once the countdown ends', () => {
      showCodeStep({ resendTimer: 0 });

      fireEvent.click(screen.getByRole('button', { name: 'confirm.resend_otp' }));

      expect(connectEmail.handleResend).toHaveBeenCalledTimes(1);
    });

    it('lets the user go back and change the email', () => {
      showCodeStep();

      fireEvent.click(screen.getByRole('button', { name: 'confirm.change_email' }));

      expect(connectEmail.handleChangeEmail).toHaveBeenCalledTimes(1);
    });
  });
});
