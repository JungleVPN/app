import type { PlanPricing, PromoEffect, YookassaPromoCodeDto } from '@workspace/types';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadError, Loading, PaymentMethodIcons } from '../../../components';
import { loadPlans } from '../../../hooks';
import { useAppRoutes, usePaymentsApi } from '../../../runtime';
import {
  getAdClicks,
  rememberPendingPurchase,
  rememberPendingYookassaPayment,
  trackCheckoutStarted,
} from '../../../utils';
import { promoTotal } from '../../profile/plans/utils/promoTotal';
import { ActiveSubscriptionDialog } from '../getSubscription/components/ActiveSubscriptionDialog';
import { CheckoutForm } from '../getSubscription/components/CheckoutForm';
import type { PromoDiscount } from '../getSubscription/components/CheckoutOrderSummary';
import { PromoCodeField } from '../getSubscription/components/PromoCodeField';
import { type CheckoutRequest, useCheckout } from '../getSubscription/hooks/useCheckout';
import { isPromoCodeInvalidError } from '../getSubscription/utils/checkoutErrors';

/** What the order summary says a code does: a cheaper total, or days on top of the plan. */
function promoDiscount(
  pricing: PlanPricing,
  effect: PromoEffect,
  t: TFunction,
): PromoDiscount | undefined {
  if (effect.type === 'bonus_months') {
    return { label: t('getSubscription.promo.bonus_days', { count: effect.days }) };
  }
  if (effect.type === 'percentage') {
    return {
      total: promoTotal(pricing, effect),
      label: t('getSubscription.promo_discount', { percent: effect.percent }),
    };
  }
  return undefined;
}

/**
 * RU checkout through YooKassa: the same email step and order summary as the
 * global page, up to the point a payment can begin.
 *
 * Unlike Paddle, YooKassa has no client-side checkout to mount — the backend
 * creates the payment and answers with a confirmation URL, so this page ends
 * in a redirect out of the app rather than a route change. The payment id is
 * remembered first: `/payment/success` sees the same return URL whether the
 * payer paid or cancelled, and that id is how it tells the two apart. The
 * plan total is remembered with it, for the Google Ads conversion.
 */
export default function RuStartCheckoutPage() {
  const paymentsApi = usePaymentsApi();
  const { paymentReturnPath } = useAppRoutes();
  const { t } = useTranslation();
  const [promo, setPromo] = useState<YookassaPromoCodeDto | null>(null);
  const [promoRejected, setPromoRejected] = useState(false);

  const startCheckout = async ({ email, planId, selectedPeriod }: CheckoutRequest) => {
    const session = await paymentsApi
      .createPublicYookassaSession({
        email,
        planId,
        returnUrl: `${window.location.origin}${paymentReturnPath}`,
        toltReferralId: window.tolt_referral ?? null,
        adClicks: getAdClicks(),
        ...(promo ? { promoCode: promo.code } : {}),
      })
      .catch((error: unknown) => {
        if (isPromoCodeInvalidError(error)) {
          setPromo(null);
          setPromoRejected(true);
        }
        throw error;
      });

    if (!session?.url) return;

    rememberPendingYookassaPayment(session.id);
    const pricing = checkout.plan?.planPricing;
    rememberPendingPurchase({
      transactionId: session.id,
      ...(pricing
        ? { value: Number(promoTotal(pricing, promo?.effect)), currency: pricing.currencyCode }
        : {}),
    });
    trackCheckoutStarted({ paymentProvider: 'yookassa', days: selectedPeriod });

    window.location.href = session.url;
  };

  const checkout = useCheckout(startCheckout);

  if (checkout.isLoading) return <Loading />;
  if (checkout.loadFailed) return <LoadError reason='failed_to_load_plans' onRetry={loadPlans} />;

  const selectedPlan = checkout.plan;
  const promoCodeSlot = selectedPlan && (
    <PromoCodeField
      check={(promoCode) => {
        setPromoRejected(false);
        return paymentsApi.checkPublicYookassaPromoCode({
          email: checkout.payerEmail,
          planId: selectedPlan.planId,
          promoCode,
        });
      }}
      applied={promo}
      promoRejected={promoRejected}
      onApplyChange={setPromo}
    />
  );

  return (
    <>
      <CheckoutForm
        promoCodeSlot={promoCodeSlot}
        promoDiscount={
          promo && selectedPlan
            ? promoDiscount(selectedPlan.planPricing, promo.effect, t)
            : undefined
        }
        isAuthenticated={checkout.isAuthenticated}
        email={checkout.email}
        emailError={checkout.emailError}
        checkoutError={checkout.checkoutError}
        isPending={checkout.isPending}
        selectedPeriod={checkout.selectedPeriod}
        paymentMethodsSlot={<PaymentMethodIcons />}
        plan={checkout.plan}
        canSubmit={checkout.plan !== undefined}
        completeEmailStep={checkout.validateEmail}
        handleSubmit={checkout.handleSubmit}
        handleEmailChange={checkout.handleEmailChange}
      />
      <ActiveSubscriptionDialog
        email={checkout.activeSubscriptionEmail}
        isLoggedIn={checkout.isAuthenticated}
        onClose={checkout.dismissActiveSubscription}
      />
    </>
  );
}
