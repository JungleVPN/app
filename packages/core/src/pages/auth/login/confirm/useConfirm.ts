import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useNavigation } from '../../../../hooks';
import { useAppRoutes } from '../../../../runtime';
import {
  captureReferral,
  trackLoginEmailChanged,
  trackLoginOtpResendFailed,
  trackLoginOtpResent,
  trackLoginOtpVerified,
  trackLoginOtpVerifyFailed,
} from '../../../../utils';
import { useEmailCode } from '../../emailCode/useEmailCode';

export function useConfirm() {
  const { profileSubscriptionPath } = useAppRoutes();
  const [searchParams] = useSearchParams();
  const navigate = useNavigation();
  const { t } = useTranslation();

  const email = searchParams.get('email');

  const code = useEmailCode({
    email,
    createUser: false,
    countdownAtStart: true,
    needsLoginToken: false,
    unexpectedError: t('errors.unknown'),
    resendError: (error) => error.message,
    onVerified: () => {
      trackLoginOtpVerified();
      navigate(searchParams.get('to') ?? profileSubscriptionPath);
    },
    onInvalidCode: trackLoginOtpVerifyFailed,
    onResent: trackLoginOtpResent,
    onResendFailed: trackLoginOtpResendFailed,
  });

  useEffect(() => {
    captureReferral();
  }, []);

  useEffect(() => {
    if (!email) navigate('/login', { replace: true });
  }, [email, navigate]);

  const handleChangeEmail = () => {
    trackLoginEmailChanged();
    navigate('/login');
  };

  return {
    otp: code.otp,
    timer: code.timer,
    error: code.error,
    loading: code.loading,
    handleOtpChange: code.handleOtpChange,
    handleSubmit: code.handleSubmit,
    handleResend: code.handleResend,
    handleChangeEmail,
  };
}
