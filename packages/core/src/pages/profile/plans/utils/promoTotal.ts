import type { PlanPricing, PromoEffect } from '@workspace/types';

const STARS_CURRENCY = 'XTR';
const MIN_CHARGE = 1;

const amountString = (amount: number): string =>
  Number.isInteger(amount) ? String(amount) : amount.toFixed(2);

/**
 * What the payer is charged for a plan after a promo, the same way the payments
 * service works it out: a percentage comes off to the kopeck (whole stars for
 * Telegram Stars), never below 1; any other effect leaves the total as it is.
 */
export function promoTotal(pricing: PlanPricing, effect?: PromoEffect): string {
  if (effect?.type !== 'percentage') return pricing.total;

  const percent = Math.min(Math.max(effect.percent, 0), 100);
  const discounted = Math.round(Number(pricing.total) * (100 - percent)) / 100;
  const charged = pricing.currencyCode === STARS_CURRENCY ? Math.round(discounted) : discounted;
  return amountString(Math.max(charged, MIN_CHARGE));
}
