import type { TSubscriptionPageLanguageCode } from '@workspace/types';
import { type ReactNode, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useAnalyticsApi, useRemnawaveApi } from '../api';
import { LoadError, Loading, Navbar } from '../components';
import { SubscriptionLinkDialog } from '../components/subscription/SubscriptionLinkWidget/SubscriptionLinkDialog';
import { useNavigation, useSavedMethodsData, useSubscriptionData, useToltCapture } from '../hooks';
import { applyUserLang } from '../i18n';
import { TermsDialog } from '../pages/profile/payment/components/TermsDialog';
import { useFirstPurchase } from '../pages/profile/plans/hooks/useFirstPurchase';
import { useAppRoutes, usePaymentsApi } from '../runtime';
import {
  useAuthStore,
  useAuthStoreActions,
  useAuthStoreInfo,
  usePlatformStore,
  useSubscriptionConfigStoreActions,
} from '../stores';
import { Container } from '../ui';
import { captureReferral, hasPendingYookassaPayment, phIdentify } from '../utils';

export function ProfileLayout() {
  const navigate = useNavigation();
  const remnawaveApi = useRemnawaveApi();
  const analyticsApi = useAnalyticsApi();
  const { tgUser, authUser, rmnUser } = useAuthStoreInfo();
  const { setRmnUser, setUserScope } = useAuthStoreActions();
  const { platformType } = usePlatformStore();
  const { getConnectEmailPath, publicPlansPath } = useAppRoutes();
  const paymentsApi = usePaymentsApi();
  const { setLanguage } = useSubscriptionConfigStoreActions();
  // Bumped by a retry, which re-runs the account lookup below.
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [lookupFailed, setLookupFailed] = useState(false);
  // Hand any affiliate attribution to the backend as soon as the user is known.
  // It lives only in this browser session, but the payment it should credit may
  // settle days later — or be a renewal with no browser involved at all.
  // Self-guarded: no-ops without a referral or once already captured.
  useToltCapture(rmnUser?.id, paymentsApi);

  // Re-capture on every profile-route entry: an invited user can land here
  // after an auth redirect before they've created an account.
  // captureReferral() is first-touch-guarded, so this is a no-op once the
  // cookie is set.
  useEffect(() => {
    captureReferral();
  }, []);

  // Locks html/body scroll in favor of an inner #root scroll container — see
  // the `.scroll-lock` rule in globals.css for why the fixed bottom
  // tab bar needs this. Scoped to this layout so other routes scroll natively.
  useEffect(() => {
    document.documentElement.classList.add('scroll-lock');
    return () => document.documentElement.classList.remove('scroll-lock');
  }, []);

  // Resolve the remnawave user from the available auth identity.
  //
  // Web:  looks up by email (authUser.email); redirects to getConnectEmailPath if not found.
  // TMA:  looks up by telegramId (tgUser.id);  redirects to getConnectEmailPath if not found.
  //
  // A TMA miss is the start of the free trial: getConnectEmailPath auto-connects the
  // account, which the panel opens with TRIAL_PERIOD_IN_DAYS of access. The trial is a
  // Telegram-only offer.
  //
  // On the web — global and RU alike — an account only exists once a payment has settled,
  // so "not found" is the ordinary state of a logged-in visitor who has not subscribed
  // yet. They are offered a plan instead.
  //
  // Guard: skip the API call if rmnUser is already in the store — this avoids a
  // redundant lookup when the user just came through ConnectEmailPage, which
  // already resolved and stored the user before navigating here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: lookupAttempt is how a retry re-runs this lookup
  useEffect(() => {
    if (useAuthStore.getState().rmnUser) return;
    if (authUser?.email || tgUser?.id) {
      remnawaveApi
        .getMe()
        .then((user) => {
          setRmnUser(user ?? null);
          // Reported once the lookup settles so the open carries the account,
          // which lets the backend tie the Telegram identity to its payments.
          if (platformType === 'telegram' && tgUser?.id) {
            analyticsApi.trackTmaOpened({
              telegramId: Number(tgUser.id),
              userId: user?.id ?? null,
              email: user?.email ?? null,
            });
          }
          if (user) {
            // Ties this browser's anonymous distinct_id to the canonical userId, so
            // client-side events (plan_selected, subscription_viewed, ...) merge into
            // the same PostHog person as backend-dispatched events (payment_succeeded).
            phIdentify(String(user.id));
          } else if (platformType === 'telegram') {
            navigate(getConnectEmailPath);
          } else navigate(publicPlansPath);
        })
        .catch((err) => {
          console.error(err);
          setLookupFailed(true);
        });
    }
  }, [
    lookupAttempt,
    authUser?.email,
    remnawaveApi,
    setRmnUser,
    tgUser?.id,
    navigate,
    getConnectEmailPath,
    publicPlansPath,
    platformType,
    analyticsApi,
  ]);

  useEffect(() => {
    if (!rmnUser) return;
    remnawaveApi
      .getMyMetadata()
      .then((meta) => {
        // The storefront this user actually belongs to, so pages specific to them
        // stop deciding it from whichever host they happen to be browsing.
        const scope = meta?.scope;
        setUserScope(scope === 'ru' || scope === 'global' ? scope : null);

        const currentLang = (
          platformType === 'telegram' && tgUser?.language_code
            ? tgUser.language_code
            : (meta?.lang ?? navigator.language.split('-')[0])
        ) as TSubscriptionPageLanguageCode;

        applyUserLang(currentLang);
        setLanguage(currentLang);

        if (currentLang !== meta?.lang) {
          remnawaveApi.upsertMyMetadata({ lang: currentLang }).catch(console.error);
        }
      })
      .catch(console.error);
  }, [
    platformType,
    remnawaveApi.getMyMetadata,
    remnawaveApi.upsertMyMetadata,
    rmnUser,
    setLanguage,
    setUserScope,
    tgUser?.language_code,
  ]);

  const retryLookup = () => {
    setLookupFailed(false);
    setLookupAttempt((attempt) => attempt + 1);
  };

  const subscriptionLoad = useSubscriptionData(rmnUser?.shortUuid);
  useSavedMethodsData(rmnUser?.id);

  const frame = (content: ReactNode) => (
    <Container
      maxWidth={'sm'}
      className={`${platformType === 'web' ? 'pt-32 pb-22' : 'pt-4 pb-22'}`}
    >
      {content}
    </Container>
  );
  const page = lookupFailed ? (
    <LoadError reason='could_not_get_account_data' onRetry={retryLookup} />
  ) : (
    <Outlet context={subscriptionLoad} />
  );

  return (
    <>
      {rmnUser?.status === 'EXPIRED' ? (
        <ExpiredAccountView frame={frame} page={page} />
      ) : (
        <>
          {frame(page)}
          {rmnUser && <Navbar />}
        </>
      )}
      <SubscriptionLinkDialog />
      <TermsDialog />
    </>
  );
}

/**
 * An expired account that has never paid — a pay-first newcomer or a trial
 * that lapsed unpaid — has nothing to manage, so it is sent to the welcome
 * screen once and gets only the Home and Payment tabs until a payment
 * reactivates it. One opened on plans itself, as the fail page's retry does,
 * is left there. Mounted for expired
 * accounts alone, so no one else's payment history is read.
 *
 * Nothing of the page is shown until the payment history answers: showing it
 * meanwhile flashed the expired subscription page, tabs included, before the
 * redirect. If the history cannot be read, the page and tabs come back, so a
 * payer is never locked out.
 *
 * The page comes back only once the route has really changed. The router moves
 * a render after `navigate` is called, so flagging the redirect done at the call
 * drew one frame of the page being left. Every navigation, even to the path
 * already open, gets a new location key, which is what is compared.
 *
 * Sent once, not on every route change: paying happens under this layout too.
 * A payer just back from YooKassa goes to the return page instead, which waits
 * for the webhook to reactivate the account rather than welcoming them again.
 */
function ExpiredAccountView({
  frame,
  page,
}: {
  frame: (content: ReactNode) => ReactNode;
  page: ReactNode;
}) {
  const navigate = useNavigation();
  const { profileHomePath, profilePlansPath, paymentReturnPath } = useAppRoutes();
  const firstPurchase = useFirstPurchase();
  const neverPaid = firstPurchase === true;
  const { key: locationKey, pathname } = useLocation();
  // Plans is where the welcome screen leads, so a visit that starts there stays.
  const [openedOnPlans] = useState(() => pathname === profilePlansPath);
  const welcomes = neverPaid && !openedOnPlans;
  // The location the redirect left from; null until it has been sent.
  const [sentFrom, setSentFrom] = useState<string | null>(null);
  const arrived = sentFrom !== null && locationKey !== sentFrom;

  useEffect(() => {
    if (!welcomes || sentFrom !== null) return;
    setSentFrom(locationKey);
    navigate(hasPendingYookassaPayment() ? paymentReturnPath : profileHomePath);
  }, [welcomes, sentFrom, locationKey, navigate, profileHomePath, paymentReturnPath]);

  if (firstPurchase === undefined || (welcomes && !arrived)) return frame(<Loading />);

  return (
    <>
      {frame(page)}
      <Navbar variant={neverPaid ? 'payFirst' : undefined} />
    </>
  );
}
