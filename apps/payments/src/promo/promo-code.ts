const INVISIBLE_OR_SPACE = /[\s\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]/g;

/** A promo code as stored: upper-cased, without whitespace or the invisible marks chat apps add when copying. */
export const normalizePromoCode = (code: string): string =>
  code.replace(INVISIBLE_OR_SPACE, '').toUpperCase();
