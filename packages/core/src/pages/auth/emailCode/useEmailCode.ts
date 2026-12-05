import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSupabaseClient } from '../../../runtime';
import type { AuthFailure } from '../../../utils';

export const OTP_LENGTH = 6;

const RESEND_SECONDS = 60;

type EmailCodeOptions = {
  email: string | null;
  createUser: boolean;
  countdownAtStart: boolean;
  needsLoginToken: boolean;
  unexpectedError: string;
  resendError: (error: Error) => string;
  onVerified: (loginToken: string | undefined) => Promise<void> | void;
  onInvalidCode?: (failure: AuthFailure) => void;
  onResent?: () => void;
  onResendFailed?: (error: Error) => void;
};

export function useEmailCode({
  email,
  createUser,
  countdownAtStart,
  needsLoginToken,
  unexpectedError,
  resendError,
  onVerified,
  onInvalidCode,
  onResent,
  onResendFailed,
}: EmailCodeOptions) {
  const supabase = useSupabaseClient();
  const { t } = useTranslation();
  const [otp, setOtp] = useState('');
  const [timer, setTimer] = useState(countdownAtStart ? RESEND_SECONDS : 0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (timer <= 0) return;
    const interval = setInterval(() => setTimer((v) => v - 1), 1000);
    return () => clearInterval(interval);
  }, [timer]);

  const rejectCode = (cause: AuthFailure) => {
    setOtp('');
    setError(t('confirm.error_invalid_code'));
    onInvalidCode?.(cause);
  };

  const verify = async (code: string) => {
    if (code.length !== OTP_LENGTH || !email || submittingRef.current) return;

    submittingRef.current = true;
    setError(null);
    setLoading(true);

    try {
      const verification = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
      const loginToken = verification.data.session?.access_token;
      if (verification.error) {
        rejectCode(verification.error);
        return;
      }
      if (needsLoginToken && !loginToken) {
        rejectCode(new Error('Verified without a session'));
        return;
      }
      await applyVerification(loginToken);
    } catch {
      setError(unexpectedError);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const applyVerification = async (loginToken: string | undefined) => {
    try {
      await onVerified(loginToken);
    } catch {
      setOtp('');
      setError(unexpectedError);
    }
  };

  const requestCode = () =>
    email
      ? supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: createUser } })
      : Promise.resolve({ error: new Error('No email to send a code to') });

  const restartCountdown = () => setTimer(RESEND_SECONDS);

  const handleOtpChange = async (code: string) => {
    setOtp(code);
    await verify(code);
  };

  const handleSubmit = () => verify(otp);

  const handleResend = async () => {
    if (timer > 0 || !email) return;

    const { error: sendError } = await requestCode();
    if (sendError) {
      onResendFailed?.(sendError);
      setError(resendError(sendError));
    } else {
      onResent?.();
    }
    restartCountdown();
  };

  const reset = () => {
    setOtp('');
    setError(null);
  };

  return {
    otp,
    timer,
    error,
    loading,
    requestCode,
    restartCountdown,
    handleOtpChange,
    handleSubmit,
    handleResend,
    reset,
  };
}
