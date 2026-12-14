import { useOverlayState } from '@heroui/react';
import { Key, useEffect, useState } from 'react';
import { Loading, PromoDrawer, StarsPaymentSuccessDrawer } from '../../../components';
import { useNavigation, usePlans, useStarsPlans } from '../../../hooks';
import { useAppRoutes } from '../../../runtime';
import { useNavbarStore, usePlatformStore, useTermsStore } from '../../../stores';
import { currentScope, mapPlans, phCapture } from '../../../utils';
import { warmWhopCheckout } from '../../checkout/whopCheckout/utils/whopWarmUp';
import { usePayment } from '../payment/hooks/usePayment';
import { useSavedPayment } from '../payment/hooks/useSavedPayment';
import { type PlanPaymentMethod, PlansComponent } from './PlansComponent';

export default function PlansPage() {
  const navigate = useNavigation();
  const { profilePaymentPath, profileSubscriptionPath } = useAppRoutes();
  const regularPlans = usePlans();
  const { platformType } = usePlatformStore();
  const canPayWithStars = platformType === 'telegram';
  const starsPlans = useStarsPlans();
  const [paymentMethod, setPaymentMethod] = useState<PlanPaymentMethod>('yookassa');
  const plans = canPayWithStars && paymentMethod === 'stars' ? starsPlans : regularPlans;
  const [selectedPeriod, setSelectedPeriod] = useState<number>(365);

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
    validatePromo,
    handleYookassaPayment,
    handleStarsPayment,
  } = usePayment(selectedPlan);

  // YooKassa and Stars pay straight from here, promo drawer first. A Telegram
  // user with no email on file still needs the payment page to give one.
  const paysFromPlansPage =
    (platformType === 'telegram' || currentScope() === 'ru') && !needsEmailInput;

  useEffect(() => {
    phCapture('plans_viewed');
    warmWhopCheckout(currentScope());
  }, []);

  useEffect(() => {
    if (hasActiveMethod) {
      navigate(profilePaymentPath);
    }
  });

  useEffect(() => {
    setNavbarVisible(!promoDrawer.isOpen && !successState.isOpen && !isTermsOpen);
  }, [setNavbarVisible, promoDrawer.isOpen, successState.isOpen, isTermsOpen]);

  const handleSelectionChange = (key: Key) => {
    setSelectedPeriod(Number(key));
  };

  const handlePaymentMethodChange = (method: PlanPaymentMethod) => {
    setPaymentMethod(method);
    phCapture('payment_method_selected', { payment_method: method });
  };

  const handlePromoContinue = async (promoCode: string) => {
    if (promoCode && !(await validatePromo(promoCode))) return;
    const code = promoCode || undefined;

    if (paymentMethod === 'stars') {
      const paid = await handleStarsPayment(code);
      promoDrawer.close();
      if (paid) {
        successState.close();
        navigate(profileSubscriptionPath);
      }
      return;
    }

    await handleYookassaPayment(undefined, code);
    promoDrawer.close();
  };

  const handleSubmit = () => {
    const plan = selectedPlan;
    if (!plan) return;
    phCapture(
      'plan_selected',
      canPayWithStars ? { days: plan.days, payment_method: paymentMethod } : { days: plan.days },
    );
    if (paysFromPlansPage) {
      promoDrawer.open();
      return;
    }
    navigate(`${profilePaymentPath}/${plan.planId}`);
  };

  if (hasActiveMethod || isLoading) return <Loading />;

  return (
    <>
      <PlansComponent
        data={sortedPlans}
        showTerms={paysFromPlansPage}
        error={starsError}
        activePeriod={selectedPeriod}
        paymentMethod={canPayWithStars ? paymentMethod : undefined}
        onPaymentMethodChange={canPayWithStars ? handlePaymentMethodChange : undefined}
        onSubmit={handleSubmit}
        handleSelectionChange={handleSelectionChange}
      />
      <PromoDrawer
        isOpen={promoDrawer.isOpen}
        isPending={isPaying || isStarsPaying}
        onClose={promoDrawer.close}
        onContinue={handlePromoContinue}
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
