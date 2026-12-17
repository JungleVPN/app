import type { PlanPricing, PromoEffect } from '@workspace/types';
import { describe, expect, it } from 'vitest';
import { promoTotal } from '../utils/promoTotal';

const pricing = (total: string, currencyCode = 'RUB'): PlanPricing => ({
  total,
  monthly: '0',
  fullTotal: null,
  discountPercent: 0,
  currencyCode,
});

const percent = (value: number): PromoEffect => ({ type: 'percentage', percent: value });

describe('promoTotal', () => {
  it('keeps the plan total when no promo is applied', () => {
    expect(promoTotal(pricing('200'))).toBe('200');
  });

  it('keeps the plan total for a promo that adds days instead of money off', () => {
    expect(promoTotal(pricing('200'), { type: 'bonus_months', days: 30 })).toBe('200');
  });

  it('keeps the plan total for a fixed amount, which our checkouts do not take off', () => {
    expect(promoTotal(pricing('200'), { type: 'fixed_amount', amount: 50, currency: 'RUB' })).toBe(
      '200',
    );
  });

  it('takes a percentage off a rouble total in whole roubles when it comes out even', () => {
    expect(promoTotal(pricing('200'), percent(15))).toBe('170');
  });

  it('keeps kopecks when a percentage leaves them', () => {
    expect(promoTotal(pricing('199'), percent(15))).toBe('169.15');
  });

  it('writes kopecks with two digits', () => {
    expect(promoTotal(pricing('199'), percent(10))).toBe('179.10');
  });

  it('ignores a negative percentage, as the checkout does', () => {
    expect(promoTotal(pricing('200'), percent(-10))).toBe('200');
  });

  it('charges at least one rouble, as the checkout does', () => {
    expect(promoTotal(pricing('200'), percent(100))).toBe('1');
  });

  it('rounds a Stars total to whole stars, as Telegram takes no fractions', () => {
    expect(promoTotal(pricing('150', 'XTR'), percent(15))).toBe('128');
  });

  it('charges at least one star', () => {
    expect(promoTotal(pricing('150', 'XTR'), percent(100))).toBe('1');
  });
});
