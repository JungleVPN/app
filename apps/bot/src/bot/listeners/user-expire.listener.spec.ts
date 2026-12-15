import 'reflect-metadata';
import * as process from 'node:process';
import type { BotService } from '@bot/bot.service';
import { LifecycleMessenger } from '@bot/lifecycle/lifecycle-messenger';
import type { LocalisationService } from '@bot/localisation/localisation.service';
import type { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { toDateString } from '@bot/utils/utils';
import type { PaymentsService } from '@payments/payments.service';
import type { RemnaService } from '@remna/remna.service';
import type { UserDto } from '@workspace/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsClientService } from '../../analytics/analytics-client.service';
import { UserExpireListener } from './user-expire.listener';

const PAYMENT_URL = 'https://app.example/profile/payments';
const EXPIRE_AT = '2026-09-07T09:30:00.000Z';
const USER_ID = 846;
const TELEGRAM_ID = 555;

const WELCOME_PROMO: WelcomePromo = {
  code: 'WELCOME_15',
  kind: 'percentage',
  value: 15,
  endsAt: null,
};

type Options = {
  hasEverPaid?: () => Promise<boolean>;
  promo?: WelcomePromo | null;
  sendMessage?: () => Promise<unknown>;
  lang?: string | null;
};

const forUser =
  <T>(answer: () => Promise<T>, otherwise: T) =>
  (userId: unknown): Promise<T> =>
    userId === USER_ID ||
    (typeof userId === 'object' &&
      userId !== null &&
      'userId' in userId &&
      userId.userId === USER_ID)
      ? answer()
      : Promise.resolve(otherwise);

const translate = (locale: string, key: string, vars?: Record<string, unknown>): string =>
  vars ? `${locale}:${key} ${JSON.stringify(vars)}` : `${locale}:${key}`;

function buildListener({
  hasEverPaid = () => Promise.resolve(false),
  promo = WELCOME_PROMO,
  sendMessage = () => Promise.resolve({ message_id: 1 }),
  lang = 'en',
}: Options = {}) {
  const api = { sendMessage: vi.fn(sendMessage) };
  const analyticsClient = { track: vi.fn().mockResolvedValue(undefined) };
  const paymentsService = { hasEverPaid: vi.fn(forUser(hasEverPaid, true)) };
  const welcomePromoService = {
    promoFor: vi.fn(forUser(() => Promise.resolve(promo), null)),
  };
  const botService = { bot: { api } } as unknown as BotService;
  const localService = { i18n: { t: vi.fn(translate) } } as unknown as LocalisationService;
  const remnaService = {
    getUserLang: vi.fn(forUser(() => Promise.resolve(lang), null)),
  } as unknown as RemnaService;

  const messenger = new LifecycleMessenger(
    botService,
    localService,
    paymentsService as unknown as PaymentsService,
    welcomePromoService as unknown as WelcomePromoService,
    analyticsClient as unknown as AnalyticsClientService,
  );
  const listener = new UserExpireListener(
    remnaService,
    analyticsClient as unknown as AnalyticsClientService,
    messenger,
  );
  return { listener, api, analyticsClient, welcomePromoService };
}

type Payload = Parameters<UserExpireListener['listenToUserExpirationEvent']>[0];

const expiration = (hours: number | null, data: Partial<UserDto> = {}): Payload => ({
  event: 'user.expiration',
  meta: { expiration: hours },
  data: { id: USER_ID, telegramId: TELEGRAM_ID, expireAt: EXPIRE_AT, ...data } as UserDto,
  timestamp: '2026-09-07T09:30:00.000Z',
});

const expired = (data: Partial<UserDto> = {}): Payload => ({
  event: 'user.expired',
  data: { id: USER_ID, telegramId: TELEGRAM_ID, expireAt: EXPIRE_AT, ...data } as UserDto,
  timestamp: '2026-09-07T09:30:00.000Z',
});

const deadline = JSON.stringify({ formattedDate: toDateString(EXPIRE_AT) });
const promoLine = `en:welcome-promo-line ${JSON.stringify({ kind: 'percentage', value: 15, code: 'WELCOME_15' })}`;

const sentMessage = (api: { sendMessage: ReturnType<typeof vi.fn> }) => {
  expect(api.sendMessage).toHaveBeenCalledTimes(1);
  const [chatId, text, options] = api.sendMessage.mock.calls[0];
  return { chatId, text: text as string, keyboard: options.reply_markup.inline_keyboard };
};

const lifecycleSends = (analyticsClient: { track: ReturnType<typeof vi.fn> }) =>
  analyticsClient.track.mock.calls
    .map(([event]) => event)
    .filter((event) => event.event === 'lifecycle_message_sent');

const PAY_ROW = [{ text: 'en:pay-button-label', web_app: { url: PAYMENT_URL }, style: 'success' }];
const COPY_ROW = [{ text: 'en:copy-promo-button-label', copy_text: { text: 'WELCOME_15' } }];

describe('UserExpireListener', () => {
  beforeEach(() => {
    process.env.TMA_APP_PAYMENT_URL = PAYMENT_URL;
  });

  afterEach(() => {
    delete process.env.TMA_APP_PAYMENT_URL;
    delete process.env.DEFAULT_LOCALE;
  });

  describe('a trial user who has never paid', () => {
    it.each([
      ['two days before the trial ends', expiration(-48), 'trial-ends-48h-text', 'trial_ends_48h'],
      ['the day before the trial ends', expiration(-24), 'trial-ends-24h-text', 'trial_ends_24h'],
      ['when the trial ends', expired(), 'access-paused-text', 'access_paused'],
      ['a day after it ended', expiration(24), 'winback-1d-text', 'winback_1d'],
      ['three days after it ended', expiration(72), 'winback-3d-text', 'winback_3d'],
      ['a week after it ended', expiration(168), 'winback-7d-text', 'winback_7d'],
    ])('is told the deadline %s, with the welcome promo and one tap to pay', async (_when, event, textKey, messageKey) => {
      const { listener, api, analyticsClient } = buildListener();

      await (event.event === 'user.expired'
        ? listener.listenToUserExpiredEvent(event)
        : listener.listenToUserExpirationEvent(event));

      const { chatId, text, keyboard } = sentMessage(api);
      expect(chatId).toBe(TELEGRAM_ID);
      expect(text).toBe(`en:${textKey} ${deadline}\n\n${promoLine}`);
      expect(keyboard).toEqual([PAY_ROW, COPY_ROW]);
      expect(lifecycleSends(analyticsClient)).toEqual([
        {
          event: 'lifecycle_message_sent',
          userId: USER_ID,
          message_key: messageKey,
          channel: 'bot',
        },
      ]);
    });

    it.each([
      ['two days after it ended', 48],
      ['at an offset outside the timeline', 120],
    ])('is not messaged %s', async (_when, hours) => {
      const { listener, api, analyticsClient } = buildListener();

      await listener.listenToUserExpirationEvent(expiration(hours));

      expect(api.sendMessage).not.toHaveBeenCalled();
      expect(lifecycleSends(analyticsClient)).toEqual([]);
    });

    it('is not messaged when the expiration offset is missing', async () => {
      const { listener, api } = buildListener();

      await listener.listenToUserExpirationEvent(expiration(null));

      expect(api.sendMessage).not.toHaveBeenCalled();
    });

    it('gets neither the promo line nor the copy button when no promo is offered', async () => {
      const { listener, api } = buildListener({ promo: null });

      await listener.listenToUserExpiredEvent(expired());

      const { text, keyboard } = sentMessage(api);
      expect(text).toBe(`en:access-paused-text ${deadline}`);
      expect(keyboard).toEqual([PAY_ROW]);
    });

    it('is told when the promo stops working in the three-day win-back, if it has an end', async () => {
      const endsAt = new Date('2026-09-14T00:00:00.000Z');
      const { listener, api } = buildListener({ promo: { ...WELCOME_PROMO, endsAt } });

      await listener.listenToUserExpirationEvent(expiration(72));

      expect(sentMessage(api).text).toBe(
        `en:winback-3d-text ${deadline}\n\n${promoLine}\n\nen:promo-ends-line ${JSON.stringify({ endsAt: toDateString(endsAt) })}`,
      );
    });

    it.each([
      ['when the trial ends', expired(), 'access-paused-text'],
      ['a day after it ended', expiration(24), 'winback-1d-text'],
    ])('is not given a promo end date outside the three-day win-back, %s', async (_when, event, textKey) => {
      const endsAt = new Date('2026-09-14T00:00:00.000Z');
      const { listener, api } = buildListener({ promo: { ...WELCOME_PROMO, endsAt } });

      await (event.event === 'user.expired'
        ? listener.listenToUserExpiredEvent(event)
        : listener.listenToUserExpirationEvent(event));

      expect(sentMessage(api).text).toBe(`en:${textKey} ${deadline}\n\n${promoLine}`);
    });
  });

  describe('a user who has paid before', () => {
    it.each([
      [
        'two days before renewal',
        expiration(-48),
        'expires-in-48-hours-subscription-text',
        'renewal_48h',
      ],
      [
        'the day before renewal',
        expiration(-24),
        'expires-in-24-hours-subscription-text',
        'renewal_24h',
      ],
      ['when the subscription ends', expired(), 'expired-subscription-text', 'renewal_expired'],
      [
        'a day after it ended',
        expiration(24),
        'expired-24-hours-ago-subscription-text',
        'renewal_expired_1d',
      ],
      [
        'two days after it ended',
        expiration(48),
        'expired-48-hours-ago-subscription-text',
        'renewal_expired_2d',
      ],
    ])('gets the renewal reminder %s, without a promo', async (_when, event, textKey, messageKey) => {
      const { listener, api, analyticsClient, welcomePromoService } = buildListener({
        hasEverPaid: () => Promise.resolve(true),
      });

      await (event.event === 'user.expired'
        ? listener.listenToUserExpiredEvent(event)
        : listener.listenToUserExpirationEvent(event));

      const { text, keyboard } = sentMessage(api);
      expect(text).toBe(`en:${textKey} ${deadline}`);
      expect(keyboard).toEqual([PAY_ROW]);
      expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
      expect(lifecycleSends(analyticsClient)).toEqual([
        {
          event: 'lifecycle_message_sent',
          userId: USER_ID,
          message_key: messageKey,
          channel: 'bot',
        },
      ]);
    });

    it.each([72, 168])('is not sent the trial win-back %s hours after expiry', async (hours) => {
      const { listener, api } = buildListener({ hasEverPaid: () => Promise.resolve(true) });

      await listener.listenToUserExpirationEvent(expiration(hours));

      expect(api.sendMessage).not.toHaveBeenCalled();
    });

    it('is assumed when the payment history cannot be read', async () => {
      const { listener, api } = buildListener({
        hasEverPaid: () => Promise.reject(new Error('payments down')),
      });

      await listener.listenToUserExpirationEvent(expiration(24));

      expect(sentMessage(api).text).toBe(`en:expired-24-hours-ago-subscription-text ${deadline}`);
    });

    it('is assumed for a user without a Remnawave id, whose expiry goes unrecorded and whose message is tracked by Telegram id', async () => {
      const { listener, api, analyticsClient } = buildListener();

      await listener.listenToUserExpiredEvent(expired({ id: null as unknown as number }));

      expect(sentMessage(api).text).toBe(`ru:expired-subscription-text ${deadline}`);
      expect(analyticsClient.track.mock.calls).toEqual([
        [
          {
            event: 'lifecycle_message_sent',
            telegramId: TELEGRAM_ID,
            message_key: 'renewal_expired',
            channel: 'bot',
          },
        ],
      ]);
    });
  });

  describe('delivery', () => {
    it('writes in the language stored for the user, falling back to DEFAULT_LOCALE', async () => {
      process.env.DEFAULT_LOCALE = 'en';
      const { listener, api } = buildListener({ lang: null, promo: null });

      await listener.listenToUserExpiredEvent(expired());

      expect(sentMessage(api).text).toBe(`en:access-paused-text ${deadline}`);
    });

    it('falls back to Russian when no language is stored or configured', async () => {
      const { listener, api } = buildListener({ lang: null, promo: null });

      await listener.listenToUserExpiredEvent(expired());

      expect(sentMessage(api).text).toBe(`ru:access-paused-text ${deadline}`);
    });

    it('sends nothing to a user without a telegramId, but still records the expiry', async () => {
      const { listener, api, analyticsClient } = buildListener();

      await listener.listenToUserExpiredEvent(expired({ telegramId: null }));

      expect(api.sendMessage).not.toHaveBeenCalled();
      expect(analyticsClient.track.mock.calls).toEqual([
        [{ event: 'subscription_expired', userId: USER_ID }],
      ]);
    });

    it('records the expiry before the access-paused message', async () => {
      const { listener, analyticsClient } = buildListener();

      await listener.listenToUserExpiredEvent(expired());

      expect(analyticsClient.track.mock.calls[0]).toEqual([
        { event: 'subscription_expired', userId: USER_ID },
      ]);
    });

    it.each([
      [
        'Telegram rejects the message',
        () => Promise.reject({ description: 'Forbidden: bot was blocked by the user' }),
      ],
      [
        'sending fails without a Telegram description',
        () => Promise.reject(new Error('socket hang up')),
      ],
    ])('tracks no send when %s', async (_when, sendMessage) => {
      const { listener, analyticsClient } = buildListener({ sendMessage });

      await listener.listenToUserExpirationEvent(expiration(24));

      expect(lifecycleSends(analyticsClient)).toEqual([]);
    });
  });
});
