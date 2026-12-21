/**
 * The pay-first experiment: a share of new Telegram signups gets no free trial.
 * A user is in the group when the last two digits of their Telegram id are below the percent,
 * so 0 puts nobody in it and 100 puts everyone in it.
 */
export const isPayFirst = (telegramId: number, percent: number): boolean =>
  telegramId % 100 < percent;

/**
 * Reads PUBLIC_PAY_FIRST_PERCENT. Only a whole number from 0 to 100 counts; anything else
 * (unset, blank, non-numeric, fractional, negative or above 100) turns the experiment off.
 */
export const parsePayFirstPercent = (value: string | undefined | null): number => {
  if (typeof value !== 'string') return 0;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  const percent = Number(trimmed);
  return percent <= 100 ? percent : 0;
};
