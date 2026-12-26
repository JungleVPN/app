import { UserDto } from '@workspace/types';
import { describe, expect, it } from 'vitest';
import {
  audienceLabel,
  audienceNeedsPaymentHistory,
  filterUsersByAudience,
  isBroadcastAudience,
  parseAudience,
} from './broadcast-audience';

const user = (overrides: Partial<UserDto>): UserDto => ({ ...overrides }) as UserDto;

const active = user({ telegramId: 1, status: 'ACTIVE' });
const expired = user({ telegramId: 2, status: 'EXPIRED' });
const limited = user({ telegramId: 3, status: 'LIMITED' });
const trialing = user({ id: 10, telegramId: 4, status: 'ACTIVE' });
const paying = user({ id: 11, telegramId: 5, status: 'ACTIVE' });
const lapsedTrial = user({ id: 12, telegramId: 6, status: 'EXPIRED' });

const lapsedPayer = user({ id: 15, telegramId: 9, status: 'EXPIRED' });

const nobodyPaid = { paidUserIds: new Set<number>() };

describe('isBroadcastAudience', () => {
  it('recognises known segments', () => {
    expect(isBroadcastAudience('all')).toBe(true);
    expect(isBroadcastAudience('expired')).toBe(true);
    expect(isBroadcastAudience('trial')).toBe(true);
    expect(isBroadcastAudience('payfirst')).toBe(true);
  });

  it('rejects unknown segments', () => {
    expect(isBroadcastAudience('active')).toBe(false);
    expect(isBroadcastAudience('')).toBe(false);
  });
});

describe('parseAudience', () => {
  it.each(['all', 'expired', 'trial', 'payfirst'])('accepts "%s"', (word) => {
    expect(parseAudience(word)).toEqual({ ok: true, audience: word });
  });

  it('means everyone when no word is given', () => {
    expect(parseAudience('')).toEqual({ ok: true, audience: 'all' });
  });

  it.each([
    'nonsense',
    'pay first',
    'Expired',
    'trial expired',
    'constructor',
    'toString',
  ])('refuses "%s" rather than sending to everyone', (words) => {
    expect(parseAudience(words)).toEqual({
      ok: false,
      error: `Unknown audience "${words}". Use all, expired, trial, payfirst, or no word for everyone. Nothing was sent.`,
    });
  });
});

describe('filterUsersByAudience', () => {
  const users = [active, expired, limited];

  it('returns everyone for "all"', () => {
    expect(filterUsersByAudience(users, 'all', nobodyPaid)).toEqual(users);
  });

  it('does not mutate the input array', () => {
    const input = [...users];
    filterUsersByAudience(input, 'expired', nobodyPaid);
    expect(input).toEqual(users);
  });

  it('returns an empty list when no user matches', () => {
    expect(filterUsersByAudience([active, limited], 'expired', nobodyPaid)).toEqual([]);
  });

  describe('"expired"', () => {
    const paidUserIds = new Set([paying.id, lapsedPayer.id]);

    it('keeps expired users who have paid before', () => {
      expect(filterUsersByAudience([lapsedPayer], 'expired', { paidUserIds })).toEqual([
        lapsedPayer,
      ]);
    });

    it('leaves out expired users who have never paid', () => {
      expect(filterUsersByAudience([lapsedPayer, lapsedTrial], 'expired', { paidUserIds })).toEqual(
        [lapsedPayer],
      );
    });

    it('leaves out paying users whose subscription is still active', () => {
      expect(filterUsersByAudience([paying, lapsedPayer], 'expired', { paidUserIds })).toEqual([
        lapsedPayer,
      ]);
    });

    it('reaches nobody when nobody has paid', () => {
      expect(filterUsersByAudience([expired, lapsedTrial], 'expired', nobodyPaid)).toEqual([]);
    });
  });

  describe('"trial"', () => {
    const paidUserIds = new Set([paying.id]);

    it('keeps active users who have never paid', () => {
      expect(filterUsersByAudience([trialing, paying], 'trial', { paidUserIds })).toEqual([
        trialing,
      ]);
    });

    it('leaves out users whose trial has already run out', () => {
      expect(filterUsersByAudience([trialing, lapsedTrial], 'trial', { paidUserIds })).toEqual([
        trialing,
      ]);
    });

    it('keeps a trial user whether or not they have connected yet', () => {
      const connected = user({
        id: 13,
        telegramId: 7,
        status: 'ACTIVE',
        userTraffic: { firstConnectedAt: new Date() } as UserDto['userTraffic'],
      });
      const notConnected = user({
        id: 14,
        telegramId: 8,
        status: 'ACTIVE',
        userTraffic: { firstConnectedAt: null } as UserDto['userTraffic'],
      });

      expect(filterUsersByAudience([connected, notConnected], 'trial', { paidUserIds })).toEqual([
        connected,
        notConnected,
      ]);
    });

    it('treats everyone as on trial when nobody has paid', () => {
      expect(filterUsersByAudience([trialing, paying], 'trial', nobodyPaid)).toEqual([
        trialing,
        paying,
      ]);
    });
  });
});

describe('filterUsersByAudience "payfirst"', () => {
  const paidUserIds = new Set([paying.id, lapsedPayer.id]);

  it('keeps expired users who have never paid', () => {
    expect(filterUsersByAudience([lapsedTrial, lapsedPayer], 'payfirst', { paidUserIds })).toEqual([
      lapsedTrial,
    ]);
  });

  it('leaves out users who have not paid but are not expired', () => {
    expect(
      filterUsersByAudience([trialing, limited, lapsedTrial], 'payfirst', { paidUserIds }),
    ).toEqual([lapsedTrial]);
  });
});

describe('audienceNeedsPaymentHistory', () => {
  it('is needed for audiences that tell payers from non-payers', () => {
    expect(audienceNeedsPaymentHistory('trial')).toBe(true);
    expect(audienceNeedsPaymentHistory('expired')).toBe(true);
    expect(audienceNeedsPaymentHistory('payfirst')).toBe(true);
  });

  it('is not needed for everyone', () => {
    expect(audienceNeedsPaymentHistory('all')).toBe(false);
  });
});

describe('audienceLabel', () => {
  it('tells the admin that "expired" means expired paying users', () => {
    expect(audienceLabel('expired')).toBe('expired paying');
  });

  it('tells the admin who "payfirst" reaches', () => {
    expect(audienceLabel('payfirst')).toBe('expired never-paid');
  });

  it('names the other audiences as typed', () => {
    expect(audienceLabel('all')).toBe('all');
    expect(audienceLabel('trial')).toBe('trial');
  });
});
