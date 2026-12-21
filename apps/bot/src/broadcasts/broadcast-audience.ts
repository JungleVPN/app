import { UserDto } from '@workspace/types';

/**
 * Target audience for a broadcast.
 *
 * Selecting WHO receives a broadcast is kept separate from the delivery logic
 * (see broadcasts.service.ts / broadcast.base.ts). To add a new segment, add a
 * key here and a predicate in `audienceFilters` - no changes to delivery code.
 */
export type BroadcastAudience = 'all' | 'expired' | 'trial';

export const DEFAULT_AUDIENCE: BroadcastAudience = 'all';

/**
 * What Remnawave cannot say about a user. Payments live in a separate service,
 * so the ids of everyone who has paid are looked up once per broadcast.
 */
export type AudienceContext = { paidUserIds: ReadonlySet<number> };

type AudienceFilter = (user: UserDto, context: AudienceContext) => boolean;

/**
 * A predicate per audience. Remnawave reports only the subscription status, and
 * a trial looks like a paid subscription, so payment history tells them apart.
 * `expired` is an expired account that has paid before: an account that expired
 * without ever paying (a lapsed trial, or a pay-first signup) is reachable only
 * through `all`. `trial` is an account that is still active and has never paid.
 */
const audienceFilters: Record<BroadcastAudience, AudienceFilter> = {
  all: () => true,
  expired: (user, { paidUserIds }) => user.status === 'EXPIRED' && paidUserIds.has(user.id),
  trial: (user, { paidUserIds }) => user.status === 'ACTIVE' && !paidUserIds.has(user.id),
};

export const audienceNeedsPaymentHistory = (audience: BroadcastAudience): boolean =>
  audience !== 'all';

const audienceLabels: Record<BroadcastAudience, string> = {
  all: 'all',
  expired: 'expired paying',
  trial: 'trial',
};

/** How an audience is named to the admin, e.g. "Starting broadcast to expired paying users". */
export const audienceLabel = (audience: BroadcastAudience): string => audienceLabels[audience];

export function isBroadcastAudience(value: string): value is BroadcastAudience {
  return value in audienceFilters;
}

/**
 * Resolve an audience from a raw command token (e.g. the word after `/message`).
 * Falls back to the default ("all") when the token is missing or unknown, so
 * the existing "send to everyone" behaviour is preserved.
 */
export function parseAudience(value: string | undefined): BroadcastAudience {
  return value && isBroadcastAudience(value) ? value : DEFAULT_AUDIENCE;
}

export function filterUsersByAudience(
  users: UserDto[],
  audience: BroadcastAudience,
  context: AudienceContext,
): UserDto[] {
  return users.filter((user) => audienceFilters[audience](user, context));
}
