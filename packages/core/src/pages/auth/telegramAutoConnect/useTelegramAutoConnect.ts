import { backButton, openTelegramLink } from '@tma.js/sdk-react';
import type { CreateUserResponseDto, UpdateUserResponseDto } from '@workspace/types';
import { useEffect, useRef, useState } from 'react';
import { useAnalyticsApi, useRemnawaveApi } from '../../../api';
import { useNavigation } from '../../../hooks';
import { applyUserLang } from '../../../i18n';
import { useAppRoutes } from '../../../runtime';
import { useAuthStoreActions, useAuthStoreInfo, usePlatformStore } from '../../../stores';
import {
  captureReferral,
  clearAttribution,
  clearReferral,
  getAttribution,
  getReferral,
  phCapture,
  phIdentify,
} from '../../../utils';

type ConnectedUser = CreateUserResponseDto | UpdateUserResponseDto;

/**
 * Creates the account of a first-time mini app user from their Telegram
 * identity alone, with no email step, then lands them on the subscription
 * page. Replaces the email form of `useConnectEmail` for the mini app.
 *
 * A trial newcomer outside the channel gets `channelGate` instead, and the
 * account is created only once a check finds them subscribed.
 */
export function useTelegramAutoConnect() {
  const { profileSubscriptionPath } = useAppRoutes();
  const remnawaveApi = useRemnawaveApi();
  const analyticsApi = useAnalyticsApi();
  const navigate = useNavigation();
  const { rmnUser, tgUser } = useAuthStoreInfo();
  const { setRmnUser } = useAuthStoreActions();
  const { platformType } = usePlatformStore();
  // Guards against double creation from React Strict Mode or repeated renders
  // before rmnUser lands in the store.
  const connectingRef = useRef(false);
  const [connectFailed, setConnectFailed] = useState(false);
  // Bumped by a retry, which re-runs the connect below.
  const [connectAttempt, setConnectAttempt] = useState(0);
  // The channel still to be joined; null when nothing stands in the way.
  const [requiredChannel, setRequiredChannel] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [notSubscribed, setNotSubscribed] = useState(false);
  const gateShownRef = useRef(false);

  // First-touch-guarded — no-op once the referral cookie is set.
  useEffect(() => {
    captureReferral();
  }, []);

  useEffect(() => {
    if (rmnUser && tgUser) {
      navigate(profileSubscriptionPath);
      return;
    }
    if (platformType === 'telegram') backButton.hide();
  }, [tgUser, rmnUser, navigate, profileSubscriptionPath, platformType]);

  const shouldConnect = platformType === 'telegram' && !!tgUser && !rmnUser;

  // biome-ignore lint/correctness/useExhaustiveDependencies: connectAttempt is how a retry re-runs the connect
  useEffect(() => {
    if (!shouldConnect || connectingRef.current) return;
    connectingRef.current = true;

    const saveTelegramLanguage = async () => {
      if (!tgUser?.language_code) return;
      try {
        await remnawaveApi.upsertMyMetadata({ lang: tgUser.language_code });
      } catch (err) {
        console.error(err);
      }
    };

    const onConnected = (user: ConnectedUser) => {
      setRmnUser(user);
      void saveTelegramLanguage();
      const attribution = getAttribution();
      if (attribution) analyticsApi.trackUserCreated(user, attribution);
      clearReferral();
      clearAttribution();
      phIdentify(String(user.id));
      navigate(profileSubscriptionPath);
    };

    const onFailed = () => {
      connectingRef.current = false;
      setRequiredChannel(null);
      setConnectFailed(true);
    };

    // The guard stays taken: only the check button asks again.
    const onChannelRequired = (channelUrl: string) => {
      setRequiredChannel(channelUrl);
      setIsChecking(false);
      if (gateShownRef.current) {
        setNotSubscribed(true);
        phCapture('channel_gate_check_failed');
        return;
      }
      gateShownRef.current = true;
      if (tgUser?.language_code) applyUserLang(tgUser.language_code);
      phCapture('channel_gate_shown');
    };

    const createAccount = async () => {
      if (gateShownRef.current) phCapture('channel_gate_passed');
      setRequiredChannel(null);
      const user = await remnawaveApi.connectEmail('', {
        referralCode: getReferral() ?? undefined,
      });
      return user ? onConnected(user) : onFailed();
    };

    remnawaveApi
      .getChannelSubscription()
      .then((channel) =>
        channel.required ? onChannelRequired(channel.channelUrl) : createAccount(),
      )
      .catch((err) => {
        console.error(err);
        onFailed();
      });
  }, [
    connectAttempt,
    shouldConnect,
    tgUser,
    remnawaveApi,
    analyticsApi,
    navigate,
    profileSubscriptionPath,
    setRmnUser,
  ]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional fire-once
  useEffect(() => {
    if (!rmnUser) phCapture('initial_page_viewed', { platform: 'telegram' });
  }, []);

  const isConnecting = shouldConnect && !connectFailed && !requiredChannel;

  const retryConnect = () => {
    setConnectFailed(false);
    setConnectAttempt((attempt) => attempt + 1);
  };

  const channelGate = requiredChannel
    ? {
        isChecking,
        notSubscribed: notSubscribed && !isChecking,
        join: () => {
          phCapture('channel_gate_join_clicked');
          openTelegramLink(requiredChannel);
        },
        check: () => {
          setIsChecking(true);
          connectingRef.current = false;
          setConnectAttempt((attempt) => attempt + 1);
        },
      }
    : null;

  return { isConnecting, connectFailed, retryConnect, channelGate };
}
