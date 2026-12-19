import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BroadcastBase } from './broadcast.base';

class TestBroadcast extends BroadcastBase {
  constructor(paymentsService: { getPaidUserIds: () => Promise<number[]> } = unreachablePayments) {
    super({} as never, {} as never, paymentsService as never);
  }

  users(audience?: Parameters<BroadcastBase['getValidUsers']>[0]) {
    return this.getValidUsers(audience);
  }

  send<T>(items: T[], processItem: (item: T) => Promise<void>) {
    return this.processBatch(items, processItem);
  }

  parse(message: string, entities?: Parameters<BroadcastBase['parseMessageWithButtons']>[1]) {
    return this.parseMessageWithButtons(message, entities, '/message');
  }
}

const unreachablePayments = {
  getPaidUserIds: async (): Promise<number[]> => {
    throw new Error('payments should not be asked');
  },
};

const MAX_SENDS_PER_SECOND = 15;

const busiestSecond = (timestamps: number[]) =>
  Math.max(
    ...timestamps.map((start) => timestamps.filter((t) => t >= start && t < start + 1000).length),
  );

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BroadcastBase.processBatch', () => {
  it('sends every item', async () => {
    const processed: number[] = [];
    const items = Array.from({ length: 40 }, (_, i) => i);

    const done = new TestBroadcast().send(items, async (item) => {
      processed.push(item);
    });
    await vi.runAllTimersAsync();
    await done;

    expect(processed).toEqual(items);
  });

  it('keeps well under Telegram’s global send limit so users can still be served meanwhile', async () => {
    const startedAt: number[] = [];

    const done = new TestBroadcast().send(
      Array.from({ length: 200 }, (_, i) => i),
      async () => {
        startedAt.push(Date.now());
      },
    );
    await vi.runAllTimersAsync();
    await done;

    expect(busiestSecond(startedAt)).toBeLessThanOrEqual(MAX_SENDS_PER_SECOND);
  });
});

describe('BroadcastBase.parseMessageWithButtons', () => {
  it('keeps the message text and returns the buttons separately', () => {
    const result = new TestBroadcast().parse(
      '/message\nHello\n[button] Deal | https://a.com/?x=1&y=2',
    );

    expect(result).toEqual({
      ok: true,
      html: 'Hello',
      buttons: {
        mode: 'set',
        buttons: [{ kind: 'url', label: 'Deal', url: 'https://a.com/?x=1&y=2' }],
      },
    });
  });

  it('drops formatting that belonged to the button lines', () => {
    const message = '/message\nHello\n[button] Deal | https://a.com';
    const result = new TestBroadcast().parse(message, [
      { type: 'url', offset: message.indexOf('https'), length: 13 },
    ]);

    expect(result).toMatchObject({ ok: true, html: 'Hello' });
  });

  it('reports a malformed button instead of sending', () => {
    const result = new TestBroadcast().parse('/message\nHello\n[button] Deal | nope');

    expect(result).toMatchObject({ ok: false });
  });

  it('has nothing to send when only buttons are given', () => {
    expect(new TestBroadcast().parse('/message\n[button] Deal | https://a.com')).toBeNull();
  });
});

describe('BroadcastBase.getValidUsers', () => {
  const idsOf = (users: Array<{ id: number }>) => users.map((u) => u.id);

  it('does not ask payments for an audience that ignores payment history', async () => {
    const users = await new TestBroadcast().users('all');

    expect(idsOf(users)).toEqual([2, 3, 4]);
  });

  it('limits the trial audience to active users who have not paid', async () => {
    const payments = { getPaidUserIds: vi.fn().mockResolvedValue([3]) };

    const users = await new TestBroadcast(payments).users('trial');

    expect(idsOf(users)).toEqual([2]);
  });

  it('limits the expired audience to expired users who have paid', async () => {
    const payments = { getPaidUserIds: vi.fn().mockResolvedValue([2, 3]) };

    const users = await new TestBroadcast(payments).users('expired');

    expect(idsOf(users)).toEqual([3]);
  });

  it('sends nothing rather than everything when payment history is unavailable', async () => {
    const payments = { getPaidUserIds: vi.fn().mockRejectedValue(new Error('payments down')) };

    await expect(new TestBroadcast(payments).users('trial')).rejects.toThrow('payments down');
  });
});
