import { Key, useEffect, useState } from 'react';
import { Loading } from '../../../components';
import { useNavigation, usePlans, useStarsPlans } from '../../../hooks';
import { useAppRoutes } from '../../../runtime';
import { usePlatformStore } from '../../../stores';
import { currentScope, mapPlans, phCapture } from '../../../utils';
import { warmWhopCheckout } from '../../checkout/whopCheckout/utils/whopWarmUp';
import { useSavedPayment } from '../payment/hooks/useSavedPayment';
import { type PlanPaymentMethod, PlansComponent } from './PlansComponent';

export default function PlansPage() {
  const navigate = useNavigation();
  const { profilePaymentPath } = useAppRoutes();
  const regularPlans = usePlans();
  const { platformType } = usePlatformStore();
  const canPayWithStars = platformType === 'telegram';
  const starsPlans = useStarsPlans();
  const [paymentMethod, setPaymentMethod] = useState<PlanPaymentMethod>('yookassa');
  const plans = canPayWithStars && paymentMethod === 'stars' ? starsPlans : regularPlans;
  const [selectedPeriod, setSelectedPeriod] = useState<number>(365);

  const { hasActiveMethod, isLoading } = useSavedPayment();

  useEffect(() => {
    phCapture('plans_viewed');
    warmWhopCheckout(currentScope());
  }, []);

  useEffect(() => {
    if (hasActiveMethod) {
      navigate(profilePaymentPath);
    }
  });

  const sortedPlans = mapPlans(plans);

  const handleSelectionChange = (key: Key) => {
    setSelectedPeriod(Number(key));
  };

  const handlePaymentMethodChange = (method: PlanPaymentMethod) => {
    setPaymentMethod(method);
    phCapture('payment_method_selected', { payment_method: method });
  };

  const handleSubmit = () => {
    const plan = sortedPlans.find((p) => p.days === selectedPeriod) ?? sortedPlans[0];
    if (!plan) return;
    phCapture(
      'plan_selected',
      canPayWithStars ? { days: plan.days, payment_method: paymentMethod } : { days: plan.days },
    );
    navigate(`${profilePaymentPath}/${plan.planId}`);
  };

  if (hasActiveMethod || isLoading) return <Loading />;

  return (
    <PlansComponent
      data={sortedPlans}
      activePeriod={selectedPeriod}
      paymentMethod={canPayWithStars ? paymentMethod : undefined}
      onPaymentMethodChange={canPayWithStars ? handlePaymentMethodChange : undefined}
      onSubmit={handleSubmit}
      handleSelectionChange={handleSelectionChange}
    />
  );
}
