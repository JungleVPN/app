import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hapticImpact, hapticSuccess } from '../haptics';

const { impactOccurred, notificationOccurred, vibrate } = vi.hoisted(() => ({
  impactOccurred: Object.assign(vi.fn(), { isAvailable: vi.fn() }),
  notificationOccurred: Object.assign(vi.fn(), { isAvailable: vi.fn() }),
  vibrate: vi.fn(),
}));

vi.mock('@tma.js/sdk-react', () => ({
  hapticFeedback: { impactOccurred, notificationOccurred },
}));
vi.mock('../vibrate', () => ({ vibrate }));

const inTelegram = (available: boolean) => {
  impactOccurred.isAvailable.mockReturnValue(available);
  notificationOccurred.isAvailable.mockReturnValue(available);
};

describe('hapticImpact', () => {
  beforeEach(() => inTelegram(false));

  it.each(['soft', 'medium'] as const)("plays Telegram's %s impact", (style) => {
    inTelegram(true);

    hapticImpact(style);

    expect(impactOccurred).toHaveBeenCalledExactlyOnceWith(style);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it.each([
    { style: 'soft', pattern: 'toggle' },
    { style: 'medium', pattern: 30 },
  ] as const)('vibrates the device for a $style impact outside Telegram', ({ style, pattern }) => {
    hapticImpact(style);

    expect(vibrate).toHaveBeenCalledExactlyOnceWith(pattern);
    expect(impactOccurred).not.toHaveBeenCalled();
  });
});

describe('hapticSuccess', () => {
  beforeEach(() => inTelegram(false));

  it("plays Telegram's success notification", () => {
    inTelegram(true);

    hapticSuccess();

    expect(notificationOccurred).toHaveBeenCalledExactlyOnceWith('success');
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('vibrates the success pattern outside Telegram', () => {
    hapticSuccess();

    expect(vibrate).toHaveBeenCalledExactlyOnceWith('success');
    expect(notificationOccurred).not.toHaveBeenCalled();
  });
});
