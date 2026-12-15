import { describe, expect, it } from 'vitest';
import { matchPromoCode } from './promo-code';

const ACTIVE = ['WELCOME_10', 'WELCOME_BACK_20', 'GET_20_OFF', 'HI', 'ОСЕНЬ'] as const;

describe('matchPromoCode', () => {
  it.each([
    ['welcome_10', 'WELCOME_10'],
    [' welcome_10​', 'WELCOME_10'],
    ['осень', 'ОСЕНЬ'],
    ['HI', 'HI'],
  ])('finds %s as typed, ignoring case and whitespace', (typed, expected) => {
    expect(matchPromoCode(typed, ACTIVE)).toBe(expected);
  });

  it.each([
    ['WELCOME10', 'WELCOME_10'],
    ['welcome-10', 'WELCOME_10'],
    ['WELCOME.BACK.20', 'WELCOME_BACK_20'],
  ])('finds %s when only separators differ', (typed, expected) => {
    expect(matchPromoCode(typed, ACTIVE)).toBe(expected);
  });

  it.each([
    ['WELLCOME10', 'WELCOME_10'],
    ['WELLCOME_10', 'WELCOME_10'],
    ['WELOCOME_10', 'WELCOME_10'],
    ['WELCOM_10', 'WELCOME_10'],
    ['WELCOMR_10', 'WELCOME_10'],
    ['WELCOME_1', 'WELCOME_10'],
  ])('forgives one wrong, missing or extra letter in %s', (typed, expected) => {
    expect(matchPromoCode(typed, ACTIVE)).toBe(expected);
  });

  it('does not forgive two slips', () => {
    expect(matchPromoCode('WELLCOM_10', ACTIVE)).toBeNull();
  });

  it('does not forgive a slip in a code shorter than six characters', () => {
    expect(matchPromoCode('HO', ACTIVE)).toBeNull();
    expect(matchPromoCode('ОСЕНЪ', ACTIVE)).toBeNull();
  });

  it('forgives a slip in a code of exactly six characters', () => {
    expect(matchPromoCode('SPRINF', ['SPRING'])).toBe('SPRING');
  });

  it('finds the code inside a pasted broadcast message', () => {
    const pasted =
      '🎁🎁🎁 Для тебя доступна скидка 20% на оплату, действует всего 3 дня, поэтому успей воспользоваться 🙌 Держи промокод: WELCOME_BACK_20';
    expect(matchPromoCode(pasted, ACTIVE)).toBe('WELCOME_BACK_20');
  });

  it('prefers the longest code found inside pasted text', () => {
    expect(matchPromoCode('промокод: SUMMER_2026', ['SUMMER', 'SUMMER_2026'])).toBe('SUMMER_2026');
  });

  it('does not find a code shorter than six characters inside other text', () => {
    expect(matchPromoCode('THINK', ACTIVE)).toBeNull();
  });

  it('finds nothing when two codes fit equally well', () => {
    expect(matchPromoCode('WELCOME_30', ['WELCOME_10', 'WELCOME_20'])).toBeNull();
  });

  it('prefers the code typed exactly when two codes differ only by separators', () => {
    expect(matchPromoCode('welcome-10', ['WELCOME_10', 'WELCOME-10'])).toBe('WELCOME-10');
  });

  it('finds nothing when two codes differ from the typed one only by separators', () => {
    expect(matchPromoCode('WELCOME10', ['WELCOME_10', 'WELCOME-10'])).toBeNull();
  });

  it('prefers a code differing only by separators over one a letter away', () => {
    expect(matchPromoCode('WELCOME10', ['WELCOME_10', 'WELCOME_11'])).toBe('WELCOME_10');
  });

  it('prefers an exact match over a near one', () => {
    expect(matchPromoCode('WELCOME_20', ['WELCOME_10', 'WELCOME_20'])).toBe('WELCOME_20');
  });

  it('finds nothing for an unrelated or empty code', () => {
    expect(matchPromoCode('BOBURBEK', ACTIVE)).toBeNull();
    expect(matchPromoCode('', ACTIVE)).toBeNull();
    expect(matchPromoCode('🎁', ACTIVE)).toBeNull();
  });
});
