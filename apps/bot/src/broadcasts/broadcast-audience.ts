import { UserDto } from '@workspace/types';

/**
 * Target audience for a broadcast.
 *
 * Selecting WHO receives a broadcast is kept separate from the delivery logic
 * (see broadcasts.service.ts / broadcast.base.ts). To add a new segment, add a
 * key here and a predicate in `audienceFilters` - no changes to delivery code.
 */
export type BroadcastAudience = 'all' | 'expired' | 'trial' | 'payfirst';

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
 * without ever paying (a lapsed trial, or a pay-first signup) belongs to
 * `payfirst`. `trial` is an account that is still active and has never paid.
 */
const audienceFilters: Record<BroadcastAudience, AudienceFilter> = {
  all: () => true,
  expired: (user, { paidUserIds }) => user.status === 'EXPIRED' && paidUserIds.has(user.id),
  trial: (user, { paidUserIds }) => user.status === 'ACTIVE' && !paidUserIds.has(user.id),
  payfirst: (user, { paidUserIds }) => user.status === 'EXPIRED' && !paidUserIds.has(user.id),
};

export const audienceNeedsPaymentHistory = (audience: BroadcastAudience): boolean =>
  audience !== 'all';

const audienceLabels: Record<BroadcastAudience, string> = {
  all: 'all',
  expired: 'expired paying',
  trial: 'trial',
  payfirst: 'expired never-paid',
};

/** How an audience is named to the admin, e.g. "Starting broadcast to expired paying users". */
export const audienceLabel = (audience: BroadcastAudience): string => audienceLabels[audience];

export function isBroadcastAudience(value: string): value is BroadcastAudience {
  return Object.hasOwn(audienceFilters, value);
}

export type ParsedAudience =
  | { ok: true; audience: BroadcastAudience }
  | { ok: false; error: string };

/**
 * Resolve an audience from whatever follows the command, e.g. `/message expired`.
 * No word means everyone. Anything unrecognised is refused, because a typo must
 * never widen a broadcast to all users.
 */
export function parseAudience(words: string): ParsedAudience {
  if (words === '') return { ok: true, audience: DEFAULT_AUDIENCE };
  if (isBroadcastAudience(words)) return { ok: true, audience: words };

  const known = Object.keys(audienceFilters).join(', ');
  return {
    ok: false,
    error: `Unknown audience "${words}". Use ${known}, or no word for everyone. Nothing was sent.`,
  };
}

export function filterUsersByAudience(
  users: UserDto[],
  audience: BroadcastAudience,
  context: AudienceContext,
): UserDto[] {
  return users.filter((user) => audienceFilters[audience](user, context));
}
