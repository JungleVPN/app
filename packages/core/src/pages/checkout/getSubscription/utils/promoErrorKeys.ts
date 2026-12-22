import type { PromoErrorCode } from '@workspace/types';

/** Maps a server promo error code to a localized message key. */
export const PROMO_ERROR_KEYS: Readonly<Record<PromoErrorCode, string>> = {
  invalid: 'payment.promo.alert.invalid',
  not_active_yet: 'payment.promo.alert.notActiveYet',
  expired: 'payment.promo.alert.expired',
  not_eligible: 'payment.promo.alert.notEligible',
  not_new_user: 'payment.promo.alert.notNewUser',
  limit_reached: 'payment.promo.alert.limitReached',
  already_used: 'payment.promo.alert.alreadyUsed',
  not_for_plan: 'payment.promo.alert.notForPlan',
  unsupported_effect: 'payment.promo.alert.unsupportedEffect',
};
