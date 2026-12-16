import { backButton } from '@tma.js/sdk-react';
import type { CreateUserResponseDto, UpdateUserResponseDto } from '@workspace/types';
import { useEffect, useRef, useState } from 'react';
import { useAnalyticsApi, useRemnawaveApi } from '../../../api';
import { useNavigation } from '../../../hooks';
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
      setConnectFailed(true);
    };

    remnawaveApi
      .connectEmail('', { referralCode: getReferral() ?? undefined })
      .then((user) => (user ? onConnected(user) : onFailed()))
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

  const isConnecting = shouldConnect && !connectFailed;

  const retryConnect = () => {
    setConnectFailed(false);
    setConnectAttempt((attempt) => attempt + 1);
  };

  return { isConnecting, connectFailed, retryConnect };
}
