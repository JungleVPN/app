import * as process from 'node:process';
import type { BotService } from '@bot/bot.service';
import { LifecycleMessenger } from '@bot/lifecycle/lifecycle-messenger';
import type { LocalisationService } from '@bot/localisation/localisation.service';
import type { ZohoEmailService } from '@bot/notifications/zoho-email.service';
import type { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { toDateString } from '@bot/utils/utils';
import type { PaymentsService } from '@payments/payments.service';
import type { RemnaService } from '@remna/remna.service';
import type { UserDto } from '@workspace/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsClientService } from '../../analytics/analytics-client.service';
import { UserFirstConnectedListener } from './user-first-connected.listener';

const PAYMENT_URL = 'https://app.example/profile/payments';
const EXPIRE_AT = '2026-09-07T09:30:00.000Z';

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
};

const USER_ID = 846;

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
  promo = null,
  sendMessage = () => Promise.resolve({ message_id: 1 }),
}: Options = {}) {
  const api = { sendMessage: vi.fn(sendMessage) };
  const analyticsClient = { track: vi.fn().mockResolvedValue(undefined) };
  const listener = new UserFirstConnectedListener(
    analyticsClient as unknown as AnalyticsClientService,
    new LifecycleMessenger(
      { bot: { api } } as unknown as BotService,
      { i18n: { t: vi.fn(translate) } } as unknown as LocalisationService,
      {
        hasEverPaid: vi.fn(forUser(hasEverPaid, true)),
      } as unknown as PaymentsService,
      {
        promoFor: vi.fn(forUser(() => Promise.resolve(promo), null)),
      } as unknown as WelcomePromoService,
      analyticsClient as unknown as AnalyticsClientService,
      { hasCredentials: false } as unknown as ZohoEmailService,
      {} as unknown as RemnaService,
    ),
  );
  return { listener, api, analyticsClient };
}

const payload = (overrides: Partial<UserDto> = {}) => ({
  event: 'user.first_connected' as const,
  data: { id: USER_ID, telegramId: 555, expireAt: EXPIRE_AT, ...overrides } as UserDto,
  timestamp: '2026-09-04T00:00:00.000Z',
});

const sentMessage = (api: { sendMessage: ReturnType<typeof vi.fn> }) => {
  expect(api.sendMessage).toHaveBeenCalledTimes(1);
  const [chatId, text, options] = api.sendMessage.mock.calls[0];
  return { chatId, text: text as string, keyboard: options.reply_markup.inline_keyboard };
};

describe('UserFirstConnectedListener', () => {
  beforeEach(() => {
    process.env.TMA_APP_PAYMENT_URL = PAYMENT_URL;
  });

  afterEach(() => {
    delete process.env.TMA_APP_PAYMENT_URL;
  });

  it('tracks user_first_connected with the Remnawave user id', async () => {
    const { listener, analyticsClient } = buildListener();

    await listener.listenToUserFirstConnectedEvent(payload());

    expect(analyticsClient.track).toHaveBeenCalledWith({
      event: 'user_first_connected',
      userId: 846,
    });
  });

  it('neither tracks nor messages when the payload carries no user id', async () => {
    const { listener, api, analyticsClient } = buildListener();

    const withoutId = { ...payload(), data: { ...payload().data, id: null } };

    await listener.listenToUserFirstConnectedEvent(
      withoutId as unknown as Parameters<typeof listener.listenToUserFirstConnectedEvent>[0],
    );

    expect(analyticsClient.track).not.toHaveBeenCalled();
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('tells a trial user it works, when access ends and what keeping it costs a month', async () => {
    const { listener, api } = buildListener();

    await listener.listenToUserFirstConnectedEvent(payload());

    const { chatId, text } = sentMessage(api);
    expect(chatId).toBe(555);
    expect(text).toBe(
      `ru:first-connect-text ${JSON.stringify({ formattedDate: toDateString(EXPIRE_AT) })}`,
    );
  });

  it('adds a Pay button that opens the mini app payments page', async () => {
    const { listener, api } = buildListener();

    await listener.listenToUserFirstConnectedEvent(payload());

    expect(sentMessage(api).keyboard).toEqual([
      [
        {
          text: 'ru:pay-button-label',
          web_app: { url: `${PAYMENT_URL}?lifecycle=first_connect&lifecycle_channel=bot` },
          style: 'success',
        },
      ],
    ]);
  });

  describe('welcome promo', () => {
    it('appends the promo line and a copy button when a promo is offered', async () => {
      const { listener, api } = buildListener({ promo: WELCOME_PROMO });

      await listener.listenToUserFirstConnectedEvent(payload());

      const { text, keyboard } = sentMessage(api);
      expect(
        text.endsWith(
          `\n\nru:welcome-promo-line ${JSON.stringify({ kind: 'percentage', value: 15, code: 'WELCOME_15' })}`,
        ),
      ).toBe(true);
      expect(keyboard).toHaveLength(2);
      expect(keyboard[1]).toEqual([
        { text: 'ru:copy-promo-button-label', copy_text: { text: 'WELCOME_15' } },
      ]);
    });

    it('names when the promo stops working, if it has an end', async () => {
      const endsAt = new Date('2026-09-14T00:00:00.000Z');
      const { listener, api } = buildListener({ promo: { ...WELCOME_PROMO, endsAt } });

      await listener.listenToUserFirstConnectedEvent(payload());

      expect(sentMessage(api).text).toMatch(
        new RegExp(`\\n\\nru:promo-ends-line \\{"endsAt":"${toDateString(endsAt)}"\\}$`),
      );
    });

    it('adds neither the promo line nor the copy button when no promo is offered', async () => {
      const { listener, api } = buildListener({ promo: null });

      await listener.listenToUserFirstConnectedEvent(payload());

      const { text, keyboard } = sentMessage(api);
      expect(text).not.toContain('welcome-promo-line');
      expect(keyboard).toHaveLength(1);
    });
  });

  describe('who gets the message', () => {
    it('does not message a user without a telegramId, but still tracks the connection', async () => {
      const { listener, api, analyticsClient } = buildListener();

      await listener.listenToUserFirstConnectedEvent(payload({ telegramId: null }));

      expect(api.sendMessage).not.toHaveBeenCalled();
      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'user_first_connected',
        userId: 846,
      });
    });

    it('does not message a user who has already paid for a subscription', async () => {
      const { listener, api } = buildListener({ hasEverPaid: () => Promise.resolve(true) });

      await listener.listenToUserFirstConnectedEvent(payload());

      expect(api.sendMessage).not.toHaveBeenCalled();
    });

    it('does not message a user whose payment history cannot be read', async () => {
      const { listener, api, analyticsClient } = buildListener({
        hasEverPaid: () => Promise.reject(new Error('payments down')),
      });

      await listener.listenToUserFirstConnectedEvent(payload());

      expect(api.sendMessage).not.toHaveBeenCalled();
      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'user_first_connected',
        userId: 846,
      });
    });
  });

  describe('recording the send', () => {
    it('tracks lifecycle_message_sent once the message is delivered', async () => {
      const { listener, analyticsClient } = buildListener();

      await listener.listenToUserFirstConnectedEvent(payload());

      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'lifecycle_message_sent',
        userId: 846,
        message_key: 'first_connect',
        channel: 'bot',
      });
    });

    it('still tracks the connection, but not a send, when Telegram rejects the message', async () => {
      const { listener, analyticsClient } = buildListener({
        sendMessage: () =>
          Promise.reject({ description: 'Forbidden: bot was blocked by the user' }),
      });

      await listener.listenToUserFirstConnectedEvent(payload());

      expect(analyticsClient.track).toHaveBeenCalledTimes(1);
      expect(analyticsClient.track).toHaveBeenCalledWith({
        event: 'user_first_connected',
        userId: 846,
      });
    });

    it('tracks no send for a user who was not messaged', async () => {
      const { listener, analyticsClient } = buildListener({
        hasEverPaid: () => Promise.resolve(true),
      });

      await listener.listenToUserFirstConnectedEvent(payload());

      expect(analyticsClient.track).toHaveBeenCalledTimes(1);
    });
  });
});
