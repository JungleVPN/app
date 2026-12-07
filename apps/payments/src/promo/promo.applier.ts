import type { PromoEffect } from '@workspace/types';

/**
 * Pure effect appliers. Each promo effect type has exactly one handler here, so
 * adding a new effect (e.g. a discount) is a single entry — no payment-flow or
 * service changes. Keeping these pure makes them trivially unit-testable.
 */

/** Bonus subscription months granted by an effect (0 if it doesn't grant any). */
export function bonusMonthsFromEffect(effect: PromoEffect): number {
  switch (effect.type) {
    case 'bonus_months':
      return effect.days;
    default:
      // Exhaustiveness guard: a new effect type must be handled explicitly.
      return 0;
  }
}

const MIN_CHARGE_RUB = 1;

/** Price after an effect: a percentage comes off, rounded to whole kopecks; any other effect leaves it alone. */
export function discountedAmount(price: number, effect: PromoEffect): number {
  if (effect.type !== 'percentage' || effect.percent < 0) return price;

  const percent = Math.min(effect.percent, 100);
  const discounted = Math.round(price * (100 - percent)) / 100;
  return Math.max(discounted, MIN_CHARGE_RUB);
}
