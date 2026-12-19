const ONE_HOUR_MS = 60 * 60 * 1000;

type AccountDates = {
  expireAt?: Date | string | null;
  createdAt?: Date | string | null;
};

const timeOf = (value: Date | string | null | undefined): number =>
  value == null ? Number.NaN : new Date(value).getTime();

/**
 * A pay-first account is created already expired, so its expiry sits within an hour of its
 * creation; a trial account's sits TRIAL_PERIOD_IN_DAYS later. A missing or unreadable date
 * counts as a trial, keeping today's messages.
 */
export const neverHadTrial = (user: AccountDates): boolean =>
  timeOf(user.expireAt) - timeOf(user.createdAt) < ONE_HOUR_MS;
