import 'reflect-metadata';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserExpireListener } from './user-expire.listener';

const mockSendMessage = vi.fn().mockResolvedValue(undefined);

vi.mock('@bot/utils/utils', async (importActual) => ({
  ...(await importActual<typeof import('@bot/utils/utils')>()),
  safeSendMessage: (...args: unknown[]) => mockSendMessage(...args),
}));

const PROMO = { code: 'HELLO_15', kind: 'percentage', value: 15, endsAt: null } as const;
const PROMO_LINE = 'welcome-promo-line:HELLO_15:percentage:15';

const buildListener = (welcomePromoService: unknown) => {
  const localService = {
    i18n: {
      t: vi.fn((_locale: string, key: string, vars?: Record<string, unknown>) =>
        vars?.code ? `${key}:${vars.code}:${vars.kind}:${vars.value}` : key,
      ),
    },
  };
  return new UserExpireListener(
    { bot: { api: {} } } as any,
    localService as any,
    { getUserLang: vi.fn().mockResolvedValue('en') } as any,
    { track: vi.fn() } as any,
    welcomePromoService as any,
  );
};

const promoService = (promo: unknown = PROMO) => ({ promoFor: vi.fn().mockResolvedValue(promo) });

const payload = (event: string, hours: number | null, id: number | null = 1) =>
  ({
    event,
    meta: { expiration: hours },
    data: { id, telegramId: 555, expireAt: '2026-07-07T09:56:19.948Z' },
    timestamp: '2026-07-07T09:56:19.948Z',
  }) as any;

const sentText = () => mockSendMessage.mock.calls[0][2] as string;

describe('UserExpireListener welcome promo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    [-48, 'expires-in-48-hours-subscription-text'],
    [-24, 'expires-in-24-hours-subscription-text'],
    [24, 'expired-24-hours-ago-subscription-text'],
    [48, 'expired-48-hours-ago-subscription-text'],
  ])('appends the welcome promo to the message sent at %s hours', async (hours, key) => {
    const welcomePromoService = promoService();
    const listener = buildListener(welcomePromoService);

    await listener.listenToUserExpirationEvent(payload('user.expiration', hours));

    expect(welcomePromoService.promoFor).toHaveBeenCalledWith({ userId: 1 });
    expect(sentText()).toBe(`${key}\n\n${PROMO_LINE}`);
  });

  it('adds a button that copies the promo code under the Pay button', async () => {
    const listener = buildListener(promoService());

    await listener.listenToUserExpirationEvent(payload('user.expiration', -24));

    const keyboard = mockSendMessage.mock.calls[0][3].reply_markup.inline_keyboard;
    expect(keyboard).toHaveLength(2);
    expect(keyboard[1]).toEqual([
      { text: 'copy-promo-button-label', copy_text: { text: 'HELLO_15' } },
    ]);
  });

  it('offers no copy button when there is no promo', async () => {
    const listener = buildListener(promoService(null));

    await listener.listenToUserExpirationEvent(payload('user.expiration', -24));

    expect(mockSendMessage.mock.calls[0][3].reply_markup.inline_keyboard).toHaveLength(1);
  });

  it('sends the plain text when the user is not offered a promo, as after a payment', async () => {
    const listener = buildListener(promoService(null));

    await listener.listenToUserExpirationEvent(payload('user.expiration', -24));

    expect(sentText()).toBe('expires-in-24-hours-subscription-text');
  });

  it('adds no promo to the generic expired message', async () => {
    const welcomePromoService = promoService();
    const listener = buildListener(welcomePromoService);

    await listener.listenToUserExpiredEvent(payload('user.expired', null));

    expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
    expect(sentText()).toBe('expired-subscription-text');
  });

  it('does not look up a promo for a user without an id', async () => {
    const welcomePromoService = promoService();
    const listener = buildListener(welcomePromoService);

    await listener.listenToUserExpirationEvent(payload('user.expiration', -24, null));

    expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
    expect(sentText()).toBe('expires-in-24-hours-subscription-text');
  });

  it('still notifies the user when the promo lookup fails', async () => {
    const listener = buildListener(
      new WelcomePromoService({
        getWelcomePromo: vi.fn().mockRejectedValue(new Error('payments down')),
      } as any),
    );

    await listener.listenToUserExpirationEvent(payload('user.expiration', -48));

    expect(sentText()).toBe('expires-in-48-hours-subscription-text');
  });
});
