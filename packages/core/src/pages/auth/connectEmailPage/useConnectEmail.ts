import { backButton, type User } from '@tma.js/sdk-react';
import {
  EMAIL_LINKED_TO_OTHER_TELEGRAM_CODE,
  EMAIL_VERIFICATION_REQUIRED_CODE,
} from '@workspace/types';
import { type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError, useAnalyticsApi, useRemnawaveApi } from '../../../api';
import { useNavigation } from '../../../hooks';
import { useAppRoutes } from '../../../runtime';
import { useAuthStoreActions, useAuthStoreInfo, usePlatformStore } from '../../../stores';
import {
  captureReferral,
  clearAttribution,
  clearReferral,
  currentScope,
  getAttribution,
  getReferralUserId,
  phCapture,
  phIdentify,
  trackEmailStepSubmitted,
  trackEmailStepViewed,
  validateEmail,
} from '../../../utils';
import { useEmailCode } from '../emailCode/useEmailCode';

type ConnectStep = 'email' | 'code';

const conflictCode = (err: unknown): string | null => {
  if (!(err instanceof ApiClientError) || err.status !== 409) return null;
  const { data } = err;
  if (typeof data !== 'object' || data === null || !('code' in data)) return null;
  return typeof data.code === 'string' ? data.code : null;
};

export function useConnectEmail() {
  const { profileSubscriptionPath, authGateRedirectPath } = useAppRoutes();
  const remnawaveApi = useRemnawaveApi();
  const analyticsApi = useAnalyticsApi();
  const navigate = useNavigation();
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [hasError, setHasError] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<ConnectStep>('email');
  const { authUser, rmnUser, tgUser, loading } = useAuthStoreInfo();
  const { setRmnUser } = useAuthStoreActions();
  const { platformType } = usePlatformStore();
  const connectingRef = useRef(false);
  const [connectFailed, setConnectFailed] = useState(false);
  // Bumped by a retry, which re-runs the web auto-connect below.
  const [connectAttempt, setConnectAttempt] = useState(0);
  const isGlobal = currentScope() === 'global';

  // Re-run on every landing: if the user arrives directly at /subscribe with
  // a ?ref= param, capture it. First-touch-guarded — no-op once the cookie
  // is set.
  useEffect(() => {
    captureReferral();
  }, []);

  // Navigation side-effects based on auth + account state:
  //   - Already resolved → subscription page
  //   - Web, auth resolved, no session → login gate (email verified via magic link first)
  //   - TMA → hide back button
  useEffect(() => {
    if (rmnUser && (authUser || tgUser)) {
      navigate(profileSubscriptionPath);
      return;
    }
    if (platformType === 'web' && !loading && !authUser) {
      navigate(authGateRedirectPath);
      return;
    }
    if (platformType === 'telegram') {
      backButton.hide();
    }
  }, [
    authUser,
    tgUser,
    rmnUser,
    loading,
    navigate,
    profileSubscriptionPath,
    authGateRedirectPath,
    platformType,
  ]);

  // Web auto-connect: once Supabase auth resolves and there's still no remnawave
  // account, create it automatically using the verified JWT email — no form input
  // needed since the email was already collected during magic-link login.
  //
  // RU only. On the global domains an account is a paid artefact: it is created by
  // the backend when a Stripe checkout started from PreCheckoutPage succeeds, so
  // merely logging in must not conjure one. A logged-in global visitor with no
  // account is sent to the subscription page, which offers them a plan.
  //
  // connectingRef guards against double-invocation from React Strict Mode or
  // multiple onAuthStateChange fires before rmnUser lands in the store.
  // biome-ignore lint/correctness/useExhaustiveDependencies: connectAttempt is how a retry re-runs the connect
  useEffect(() => {
    if (platformType !== 'web' || !authUser || rmnUser || connectingRef.current) return;
    if (isGlobal) {
      navigate(profileSubscriptionPath);
      return;
    }
    connectingRef.current = true;

    remnawaveApi
      .connectEmail('', { inviterId: getReferralUserId() ?? undefined })
      .then((user) => {
        if (!user) {
          connectingRef.current = false;
          setConnectFailed(true);
          return;
        }
        setRmnUser(user);
        const attribution = getAttribution();
        if (attribution) analyticsApi.trackUserCreated(user, attribution);
        clearReferral();
        clearAttribution();
        phIdentify(String(user.id));
        navigate(`/profile/subscription`);
      })
      .catch((err) => {
        connectingRef.current = false;
        console.error(err);
        setConnectFailed(true);
      });
  }, [
    connectAttempt,
    platformType,
    authUser,
    rmnUser,
    isGlobal,
    remnawaveApi,
    analyticsApi,
    navigate,
    profileSubscriptionPath,
    setRmnUser,
  ]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional fire-once
  useEffect(() => {
    if (!rmnUser) {
      phCapture('initial_page_viewed', {
        platform: platformType === 'telegram' ? 'telegram' : 'web',
      });
    }
    // The web checkout counts its own email step; this page is the TMA's.
    if (!rmnUser && platformType === 'telegram') trackEmailStepViewed({ days: null });
  }, []);

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (error) {
      setHasError(false);
      setError('');
    }
  };

  const validateEmailInput = (): string | null => {
    if (!email.trim()) return t('connectEmailPage.error_empty_email');
    if (!validateEmail(email)) return t('connectEmailPage.error_invalid_email');
    return null;
  };

  // TMA flow — look up by email, link the Telegram identity, then land on the portal.
  //
  // If an account exists (e.g. a web user who already signed up): attach this telegramId
  // so future logins resolve via Telegram without asking for email again.
  //
  // If no account exists yet: create one with both email and telegramId so the user
  // can access their subscription from both Telegram and the web.
  const submitTelegramUser = async (tgUser: User, loginToken?: string) => {
    const user = await remnawaveApi.connectEmail(email, {
      inviterId: getReferralUserId() ?? undefined,
      ...(loginToken ? { loginToken } : {}),
    });

    setRmnUser(user ?? null);

    if (user) {
      if (tgUser.language_code) {
        await remnawaveApi.upsertMyMetadata({ lang: tgUser.language_code });
      }
      const attribution = getAttribution();
      if (attribution) analyticsApi.trackUserCreated(user, attribution);
      clearReferral();
      clearAttribution();
      phIdentify(String(user.id));
    }

    navigate(profileSubscriptionPath);
  };

  const showError = (message: string) => {
    setError(message);
    setHasError(true);
  };

  const emailCode = useEmailCode({
    email,
    createUser: true,
    countdownAtStart: false,
    needsLoginToken: true,
    unexpectedError: t('connectEmailPage.error_failed_to_create'),
    resendError: () => t('connectEmailPage.error_code_not_sent'),
    onVerified: async (loginToken) => {
      if (tgUser) await submitTelegramUser(tgUser, loginToken);
    },
  });

  const handleConnectRefusal = async (err: unknown) => {
    const code = conflictCode(err);
    if (code === EMAIL_LINKED_TO_OTHER_TELEGRAM_CODE) {
      showError(t('connectEmailPage.error_email_linked_to_other_telegram'));
      return;
    }
    if (code !== EMAIL_VERIFICATION_REQUIRED_CODE) {
      showError(t('connectEmailPage.error_failed_to_create'));
      return;
    }
    const { error: sendError } = await emailCode.requestCode();
    if (sendError) {
      showError(t('connectEmailPage.error_code_not_sent'));
      return;
    }
    emailCode.restartCountdown();
    setStep('code');
  };

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    setError('');
    setHasError(false);

    const validationError = validateEmailInput();
    if (validationError) {
      setError(validationError);
      setHasError(true);
      return;
    }

    setIsLoading(true);
    try {
      if (tgUser) {
        trackEmailStepSubmitted({ days: null });
        await submitTelegramUser(tgUser);
      }
    } catch (err) {
      await handleConnectRefusal(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangeEmail = () => {
    setStep('email');
    emailCode.reset();
    setError('');
    setHasError(false);
  };

  const isConnecting =
    platformType === 'web' && !isGlobal && !!authUser && !rmnUser && !connectFailed;

  const retryConnect = () => {
    setConnectFailed(false);
    setConnectAttempt((attempt) => attempt + 1);
  };

  const onCodeStep = step === 'code';

  return {
    email,
    error: onCodeStep ? emailCode.error : error,
    hasError: onCodeStep ? emailCode.error !== null : hasError,
    isLoading: isLoading || emailCode.loading,
    isConnecting,
    connectFailed,
    retryConnect,
    handleEmailChange,
    handleSubmit,
    step,
    otp: emailCode.otp,
    resendTimer: emailCode.timer,
    handleOtpChange: emailCode.handleOtpChange,
    handleResend: emailCode.handleResend,
    handleChangeEmail,
  };
}
