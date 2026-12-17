import type { SubscriptionPlanDto } from '@workspace/types';
import { coreEnv } from '../../../../env';
import { useAuthStoreInfo } from '../../../../stores';
import { usePromoValidation } from './usePromoValidation';
import { useStripePayment } from './useStripePayment';
import { useTelegramStarsPayment } from './useTelegramStarsPayment';
import { useYookassaPayment } from './useYookassaPayment';

// Telegram users pay without giving an email: the payment is tied to their
// account by userId. Set to true to ask a Telegram user with no email on file
// for one on the payment page again.
const ASK_TELEGRAM_USERS_FOR_EMAIL = false;

export function usePayment(plan: SubscriptionPlanDto | undefined) {
  const { tgUser, rmnUser } = useAuthStoreInfo();
  const { supportUrl } = coreEnv;

  const needsEmailInput = ASK_TELEGRAM_USERS_FOR_EMAIL && Boolean(tgUser) && !rmnUser?.email;

  const yookassa = useYookassaPayment(plan);
  const stripe = useStripePayment(plan);
  const stars = useTelegramStarsPayment(plan);
  const { validatePromo, checkPromo } = usePromoValidation();

  return {
    supportUrl,
    needsEmailInput,
    validatePromo,
    checkPromo,
    ...yookassa,
    ...stripe,
    ...stars,
  };
}
