import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BroadcastBase } from './broadcast.base';

class TestBroadcast extends BroadcastBase {
  constructor() {
    super({} as never, {} as never);
  }

  send<T>(items: T[], processItem: (item: T) => Promise<void>) {
    return this.processBatch(items, processItem);
  }
}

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
