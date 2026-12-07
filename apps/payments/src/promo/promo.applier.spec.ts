import type { PromoEffect } from '@workspace/types';
import { describe, expect, it } from 'vitest';
import { bonusMonthsFromEffect, discountedAmount } from './promo.applier';

describe('bonusMonthsFromEffect', () => {
  it('returns the configured months for a bonus_months effect', () => {
    expect(bonusMonthsFromEffect({ type: 'bonus_months', days: 2 })).toBe(2);
    expect(bonusMonthsFromEffect({ type: 'bonus_months', days: 0 })).toBe(0);
  });

  it('returns 0 for discounts, which take money off instead of adding days', () => {
    expect(bonusMonthsFromEffect({ type: 'percentage', percent: 10 })).toBe(0);
    expect(bonusMonthsFromEffect({ type: 'fixed_amount', amount: 2, currency: 'EUR' })).toBe(0);
  });

  it('returns 0 for an unknown effect type (forward-compat guard)', () => {
    expect(bonusMonthsFromEffect({ type: 'mystery' } as unknown as PromoEffect)).toBe(0);
  });
});

describe('discountedAmount', () => {
  it('takes the percentage off the price', () => {
    expect(discountedAmount(1000, { type: 'percentage', percent: 10 })).toBe(900);
  });

  it('rounds to whole kopecks', () => {
    expect(discountedAmount(599, { type: 'percentage', percent: 10 })).toBe(539.1);
    expect(discountedAmount(199, { type: 'percentage', percent: 33 })).toBe(133.33);
  });

  it('never charges less than one rouble', () => {
    expect(discountedAmount(10, { type: 'percentage', percent: 100 })).toBe(1);
  });

  it('leaves the price alone for effects that are not a percentage discount', () => {
    expect(discountedAmount(599, { type: 'bonus_months', days: 7 })).toBe(599);
    expect(discountedAmount(599, { type: 'fixed_amount', amount: 2, currency: 'EUR' })).toBe(599);
  });

  it('ignores a percentage outside 0-100', () => {
    expect(discountedAmount(599, { type: 'percentage', percent: -5 })).toBe(599);
    expect(discountedAmount(599, { type: 'percentage', percent: 150 })).toBe(1);
  });
});
