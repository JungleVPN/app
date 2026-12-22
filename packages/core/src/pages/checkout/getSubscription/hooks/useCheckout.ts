import type { SubscriptionPlanDto } from '@workspace/types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { usePlans } from '../../../../hooks';
import { useAuthStore, usePlanById, usePlansStatus } from '../../../../stores';
import { phIdentifyGuestCheckout, scrollToTop, validateEmail } from '../../../../utils';
import { getCheckoutEmail } from '../../../../utils/payment/checkoutEmail';
import {
  checkoutErrorKey,
  isActiveSubscriptionError,
  isPromoCodeInvalidError,
  isThrottledError,
} from '../utils/checkoutErrors';

const EMPTY_EMAIL_ERROR = 'getSubscription.email_required_error';
const INVALID_EMAIL_ERROR = 'getSubscription.email_invalid_error';
const CHECKOUT_ERROR = 'getSubscription.checkout_error';

/**
 * The backend throttles this route per IP and per email. Telling a throttled
 * visitor to "try again" is the one instruction that cannot work, so the wait
 * is spelled out instead.
 */
const THROTTLED_ERROR = 'getSubscription.throttled_error';

/** What a provider needs to begin a payment: a validated payer and the plan they picked. */
export interface CheckoutRequest {
  email: string;
  planId: string;
  selectedPeriod: number;
}

export interface Checkout {
  plan: SubscriptionPlanDto | undefined;
  selectedPeriod: number | null;
  isAuthenticated: boolean;
  /** True until the plans have loaded. */
  isLoading: boolean;
  /** True once the plans could not be fetched — there is no plan to pay for until a retry. */
  loadFailed: boolean;
  email: string;
  /** The email the payment is made under: the signed-in account's, else the typed one. */
  payerEmail: string;
  emailError: string;
  checkoutError: string | null;
  isPending: boolean;
  /** The email whose account already subscribes — also the dialog's open state. */
  activeSubscriptionEmail: string | null;
  handleEmailChange: (value: string) => void;
  /** Checks the payer's email, showing the reason when it is missing or malformed. */
  validateEmail: () => boolean;
  /** Validates and starts the checkout; resolves whether it started. */
  handleSubmit: () => Promise<boolean>;
  dismissActiveSubscription: () => void;
}

/**
 * Everything a checkout page does that isn't provider-specific: resolving the
 * plan from the route, email entry and validation, and turning a refused
 * checkout into the right message.
 *
 * A provider supplies only `startCheckout` — what it actually means to begin
 * paying (Stripe and YooKassa redirect to a hosted session, Paddle mounts an
 * inline checkout). It throws on failure; this hook classifies the error.
 */
export function useCheckout(startCheckout: (request: CheckoutRequest) => Promise<void>): Checkout {
  const { planId } = useParams();
  const { t } = useTranslation();
  const { authUser } = useAuthStore();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [activeSubscriptionEmail, setActiveSubscriptionEmail] = useState<string | null>(null);

  useEffect(() => {
    scrollToTop();
  }, []);

  // The email submitted on an earlier visit to the checkout, or before a reload.
  useEffect(() => {
    const storedEmail = getCheckoutEmail();
    if (storedEmail) setEmail(storedEmail);
  }, []);

  // Starts the one-time fetch if the visitor deep-linked here without passing
  // through the landing page; otherwise the store already holds the plans.
  usePlans();

  const status = usePlansStatus();
  const plan = usePlanById(planId);
  const selectedPeriod = plan?.days ?? null;

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (emailError) setEmailError('');
  };

  const payerEmail = authUser?.email ?? email;

  const checkEmail = (): boolean => {
    if (!payerEmail.trim()) {
      setEmailError(t(EMPTY_EMAIL_ERROR));
      return false;
    }
    if (!validateEmail(payerEmail)) {
      setEmailError(t(INVALID_EMAIL_ERROR));
      return false;
    }
    return true;
  };

  const handleSubmit = async (): Promise<boolean> => {
    if (!checkEmail() || !plan) return false;

    setIsPending(true);
    setCheckoutError(null);
    setActiveSubscriptionEmail(null);
    // Before the checkout starts, so its events already land on the buyer.
    if (!authUser) phIdentifyGuestCheckout(payerEmail);
    try {
      await startCheckout({ email: payerEmail, planId: plan.planId, selectedPeriod: plan.days });
      return true;
    } catch (error) {
      if (isActiveSubscriptionError(error)) {
        setActiveSubscriptionEmail(payerEmail);
        return false;
      }
      if (isPromoCodeInvalidError(error)) {
        setCheckoutError(t(checkoutErrorKey(error)));
        return false;
      }
      setCheckoutError(t(isThrottledError(error) ? THROTTLED_ERROR : CHECKOUT_ERROR));
      return false;
    } finally {
      setIsPending(false);
    }
  };

  return {
    plan,
    selectedPeriod,
    isAuthenticated: Boolean(authUser),
    isLoading: status === 'idle' || status === 'loading',
    loadFailed: status === 'error',
    email,
    payerEmail,
    emailError,
    checkoutError,
    isPending,
    activeSubscriptionEmail,
    handleEmailChange,
    validateEmail: checkEmail,
    handleSubmit,
    dismissActiveSubscription: () => {
      setEmail('');
      setActiveSubscriptionEmail(null);
    },
  };
}
