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
 * A predicate per audience. `expired` is derived from the user's subscription
 * status reported by Remnawave. `trial` is an account that is still active and
 * has never paid: Remnawave reports a trial and a paid subscription alike as
 * ACTIVE, so payment history is what tells them apart.
 */
const audienceFilters: Record<BroadcastAudience, AudienceFilter> = {
  all: () => true,
  expired: (user) => user.status === 'EXPIRED',
  trial: (user, { paidUserIds }) => user.status === 'ACTIVE' && !paidUserIds.has(user.id),
};

export const audienceNeedsPaymentHistory = (audience: BroadcastAudience): boolean =>
  audience === 'trial';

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
