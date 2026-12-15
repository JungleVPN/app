const INVISIBLE_OR_SPACE = /[\s\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]/g;
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]/gu;
const FORGIVING_MIN_LENGTH = 6;

/** A promo code as stored: upper-cased, without whitespace or the invisible marks chat apps add when copying. */
export const normalizePromoCode = (code: string): string =>
  code.replace(INVISIBLE_OR_SPACE, '').toUpperCase();

const keyOf = (code: string): string => code.toUpperCase().replace(NOT_LETTER_OR_DIGIT, '');

const isWithinOneEdit = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  const firstDiff = [...shorter].findIndex((char, index) => char !== longer[index]);
  if (firstDiff === -1) return true;
  const skip = shorter.length === longer.length ? 1 : 0;
  return shorter.slice(firstDiff + skip) === longer.slice(firstDiff + 1);
};

const onlyOne = (codes: readonly string[]): string | null => (codes.length === 1 ? codes[0] : null);

const longestUnique = (codes: readonly string[]): string | null => {
  const longest = Math.max(...codes.map((code) => keyOf(code).length));
  return onlyOne(codes.filter((code) => keyOf(code).length === longest));
};

/**
 * The known code a payer meant: typed exactly, with different separators, with one
 * letter slipped (codes of six or more characters), or inside a pasted message.
 * Null when nothing fits or two codes fit equally well.
 */
export const matchPromoCode = (typed: string, knownCodes: readonly string[]): string | null => {
  const typedKey = keyOf(typed);

  const exact = knownCodes.find((code) => code === normalizePromoCode(typed));
  if (exact) return exact;

  const sameKey = knownCodes.filter((code) => keyOf(code) === typedKey);
  if (sameKey.length > 0) return onlyOne(sameKey);

  const forgivable = knownCodes.filter((code) => keyOf(code).length >= FORGIVING_MIN_LENGTH);

  const oneSlip = forgivable.filter((code) => isWithinOneEdit(keyOf(code), typedKey));
  if (oneSlip.length > 0) return onlyOne(oneSlip);

  const inside = forgivable.filter((code) => typedKey.includes(keyOf(code)));
  return inside.length > 0 ? longestUnique(inside) : null;
};
