import { useOverlayState } from '@heroui/react';
import { Key, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loading, PromoDrawer, StarsPaymentSuccessDrawer } from '../../../components';
import { useBackButton, useNavigation, usePlans, useStarsPlans } from '../../../hooks';
import { useAppRoutes } from '../../../runtime';
import {
  useAuthStoreInfo,
  useNavbarStore,
  usePlansPageStore,
  usePlatformStore,
  useTermsStore,
} from '../../../stores';
import { currentScope, mapPlans, phCapture } from '../../../utils';
import { hapticSuccess } from '../../../utils/browser/haptics';
import { warmWhopCheckout } from '../../checkout/whopCheckout/utils/whopWarmUp';
import { usePayment } from '../payment/hooks/usePayment';
import { useSavedPayment } from '../payment/hooks/useSavedPayment';
import { useFirstPurchase } from './hooks/useFirstPurchase';
import { type PlanPaymentMethod, PlansComponent } from './PlansComponent';

const FIRST_PURCHASE_DEFAULT_DAYS = 30;
const RETURNING_DEFAULT_DAYS = 365;

/** An account that never paid has no tabs, so plans leads back to its welcome screen. */
function BackToWelcome() {
  const navigate = useNavigation();
  const { profileHomePath } = useAppRoutes();
  useBackButton(() => navigate(profileHomePath));
  return null;
}

export default function PlansPage() {
  const { t } = useTranslation();
  const navigate = useNavigation();
  const { profilePaymentPath, profileSubscriptionPath } = useAppRoutes();
  const regularPlans = usePlans();
  const { platformType } = usePlatformStore();
  const canPayWithStars = platformType === 'telegram';
  const starsPlans = useStarsPlans();
  const [paymentMethod, setPaymentMethod] = useState<PlanPaymentMethod>('yookassa');
  const plans = canPayWithStars && paymentMethod === 'stars' ? starsPlans : regularPlans;
  const firstPurchase = useFirstPurchase();
  const isFirstPurchase = firstPurchase === true;
  const { rmnUser } = useAuthStoreInfo();
  const cameFromWelcome = isFirstPurchase && rmnUser?.status === 'EXPIRED';
  const defaultPeriod = isFirstPurchase ? FIRST_PURCHASE_DEFAULT_DAYS : RETURNING_DEFAULT_DAYS;
  const [pickedPeriod, setPickedPeriod] = useState<number | null>(null);
  const appliedPromo = usePlansPageStore((state) => state.appliedPromo);
  const { setAppliedPromo } = usePlansPageStore((state) => state.actions);
  const selectedPeriod = pickedPeriod ?? defaultPeriod;

  const { hasActiveMethod, isLoading } = useSavedPayment();
  const { setNavbarVisible } = useNavbarStore();
  const { isOpen: isTermsOpen } = useTermsStore();
  const promoDrawer = useOverlayState();

  const sortedPlans = mapPlans(plans);
  const selectedPlan = sortedPlans.find((p) => p.days === selectedPeriod) ?? sortedPlans[0];
  const {
    needsEmailInput,
    isPaying,
    isStarsPaying,
    starsError,
    successState,
    checkPromo,
    handleYookassaPayment,
    handleStarsPayment,
  } = usePayment(selectedPlan);

  // YooKassa and Stars pay straight from here, with any promo applied in the
  // promo drawer. A user with no email on file still needs the payment page.
  const paysFromPlansPage =
    (platformType === 'telegram' || currentScope() === 'ru') && !needsEmailInput;

  useEffect(() => {
    warmWhopCheckout(currentScope());
  }, []);

  useEffect(() => {
    if (firstPurchase === undefined) return;
    phCapture('plans_viewed', {
      default_days: defaultPeriod,
      is_first_purchase: firstPurchase,
      variant: 'default',
    });
  }, [firstPurchase, defaultPeriod]);

  useEffect(() => {
    if (hasActiveMethod) {
      navigate(profilePaymentPath);
    }
  });

  useEffect(() => {
    setNavbarVisible(!promoDrawer.isOpen && !successState.isOpen && !isTermsOpen);
  }, [setNavbarVisible, promoDrawer.isOpen, successState.isOpen, isTermsOpen]);

  const handleSelectionChange = (key: Key) => {
    setPickedPeriod(Number(key));
  };

  const handlePaymentMethodChange = (method: PlanPaymentMethod) => {
    setPaymentMethod(method);
    phCapture('payment_method_selected', { payment_method: method });
  };

  const handlePromoApply = async (promoCode: string) => {
    const check = await checkPromo(promoCode);
    if (!check.valid) return;
    setAppliedPromo(promoCode ? { code: promoCode, effect: check.effect } : undefined);
    if (promoCode) hapticSuccess();
    promoDrawer.close();
  };

  const payFromPlansPage = async () => {
    if (paymentMethod === 'stars') {
      const paid = await handleStarsPayment(appliedPromo?.code);
      if (paid) {
        successState.close();
        navigate(profileSubscriptionPath);
      }
      return;
    }

    await handleYookassaPayment(undefined, appliedPromo?.code);
  };

  const handleSubmit = () => {
    const plan = selectedPlan;
    if (!plan) return;
    const selection = {
      days: plan.days,
      amount: Number(plan.planPricing.total),
      currency: plan.planPricing.currencyCode,
    };
    phCapture(
      'plan_selected',
      canPayWithStars ? { ...selection, payment_method: paymentMethod } : selection,
    );
    if (paysFromPlansPage) {
      void payFromPlansPage();
      return;
    }
    navigate(`${profilePaymentPath}/${plan.planId}`);
  };

  if (hasActiveMethod || isLoading || firstPurchase === undefined) return <Loading />;

  return (
    <>
      {cameFromWelcome && <BackToWelcome />}
      <PlansComponent
        data={sortedPlans}
        showTerms={paysFromPlansPage}
        error={starsError}
        activePeriod={selectedPeriod}
        showPriceOnButton={isFirstPurchase}
        showPromoBadge={isFirstPurchase}
        onPromoBadgeApply={paysFromPlansPage ? handlePromoApply : undefined}
        isPaying={isPaying || isStarsPaying}
        onPromoPress={paysFromPlansPage ? promoDrawer.open : undefined}
        appliedPromo={appliedPromo?.code}
        promoEffect={appliedPromo?.effect}
        onPromoRemove={() => setAppliedPromo(undefined)}
        paymentMethod={canPayWithStars ? paymentMethod : undefined}
        onPaymentMethodChange={canPayWithStars ? handlePaymentMethodChange : undefined}
        onSubmit={handleSubmit}
        handleSelectionChange={handleSelectionChange}
      />
      <PromoDrawer
        isOpen={promoDrawer.isOpen}
        isPending={isPaying || isStarsPaying}
        onClose={promoDrawer.close}
        onContinue={handlePromoApply}
        continueLabel={t('plans.applyPromo')}
      />
      <StarsPaymentSuccessDrawer
        isOpen={successState.isOpen}
        onClose={() => {
          successState.close();
          navigate(profileSubscriptionPath);
        }}
      />
    </>
  );
}
