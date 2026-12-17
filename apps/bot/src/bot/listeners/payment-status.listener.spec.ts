import 'reflect-metadata';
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
import { PaymentStatusListener } from './payment-status.listener';

const PAYMENT_URL = 'https://app.example/profile/payments';
const EXPIRE_AT = '2026-09-07T09:30:00.000Z';
const USER_ID = 846;

const WELCOME_PROMO: WelcomePromo = {
  code: 'WELCOME_15',
  kind: 'percentage',
  value: 15,
  endsAt: null,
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
  promo = WELCOME_PROMO as WelcomePromo | null,
  sendMessage = (): Promise<unknown> => Promise.resolve({ message_id: 1 }),
} = {}) {
  const zohoEmailService = {
    hasCredentials: true,
    sendEmail: vi.fn().mockResolvedValue(undefined),
    describeError: String,
  };
  const api = { sendMessage: vi.fn(sendMessage) };
  const analyticsClient = { track: vi.fn().mockResolvedValue(undefined) };
  const botService = { bot: { api } } as unknown as BotService;
  const localService = { i18n: { t: vi.fn(translate) } } as unknown as LocalisationService;
  const remnaService = {
    getUserLang: vi.fn(forUser(() => Promise.resolve('en'), null)),
    getUserScope: vi.fn().mockResolvedValue('global'),
  } as unknown as RemnaService;
  const messenger = new LifecycleMessenger(
    botService,
    localService,
    { hasEverPaid: vi.fn(forUser(hasEverPaid, true)) } as unknown as PaymentsService,
    {
      promoFor: vi.fn(forUser(() => Promise.resolve(promo), null)),
    } as unknown as WelcomePromoService,
    analyticsClient as unknown as AnalyticsClientService,
    zohoEmailService as unknown as ZohoEmailService,
    remnaService,
  );
  const listener = new PaymentStatusListener(botService, localService, remnaService, messenger);
  return { listener, api, analyticsClient, zohoEmailService };
}

const noActiveMethod = (user: Partial<UserDto> = {}) => ({
  payload: { telegramId: 555, provider: 'yookassa' as const, reason: 'no_active_method' },
  user: { id: USER_ID, telegramId: 555, expireAt: EXPIRE_AT, ...user } as UserDto,
});

const sentMessage = (api: { sendMessage: ReturnType<typeof vi.fn> }) => {
  expect(api.sendMessage).toHaveBeenCalledTimes(1);
  const [chatId, text, options] = api.sendMessage.mock.calls[0];
  return { chatId, text: text as string, keyboard: options.reply_markup.inline_keyboard };
};

const deadline = JSON.stringify({ formattedDate: toDateString(EXPIRE_AT) });
const payRow = (messageKey: string) => [
  {
    text: 'en:pay-button-label',
    web_app: { url: `${PAYMENT_URL}?lifecycle=${messageKey}&lifecycle_channel=bot` },
    style: 'success',
  },
];
const APP_URL = 'https://app.example';
const CONNECT_ROW = [
  {
    text: 'en:connect-button-label',
    web_app: { url: `${APP_URL}/?lifecycle=trial_ends_24h_not_connected&lifecycle_channel=bot` },
    style: 'success',
  },
];
const neverConnected = { userTraffic: { firstConnectedAt: null } } as Partial<UserDto>;
const connected = {
  userTraffic: { firstConnectedAt: '2026-09-04T10:00:00.000Z' },
} as unknown as Partial<UserDto>;

describe('PaymentStatusListener, the day before access ends without a saved payment method', () => {
  beforeEach(() => {
    process.env.TMA_APP_PAYMENT_URL = PAYMENT_URL;
    process.env.TMA_APP_URL = APP_URL;
  });

  afterEach(() => {
    delete process.env.TMA_APP_PAYMENT_URL;
    delete process.env.TMA_APP_URL;
  });

  it('asks a trial user who never connected to connect first, keeping the promo', async () => {
    const { listener, api, analyticsClient } = buildListener();

    await listener.handleNoActiveMethod(noActiveMethod(neverConnected));

    const { text, keyboard } = sentMessage(api);
    expect(text).toBe(
      `en:trial-ends-24h-connect-first-text ${deadline}\n\nen:welcome-promo-line ${JSON.stringify({ kind: 'percentage', value: 15, code: 'WELCOME_15' })}`,
    );
    expect(keyboard).toEqual([
      CONNECT_ROW,
      [{ text: 'en:copy-promo-button-label', copy_text: { text: 'WELCOME_15' } }],
    ]);
    expect(analyticsClient.track).toHaveBeenCalledWith({
      event: 'lifecycle_message_sent',
      userId: USER_ID,
      message_key: 'trial_ends_24h_not_connected',
      channel: 'bot',
    });
  });

  it('opens the app on Connect by default when no app URL is configured', async () => {
    delete process.env.TMA_APP_URL;
    const { listener, api } = buildListener({ promo: null });

    await listener.handleNoActiveMethod(noActiveMethod(neverConnected));

    expect(sentMessage(api).keyboard).toEqual([
      [
        {
          text: 'en:connect-button-label',
          web_app: {
            url: 'https://app.thejungle.pro/?lifecycle=trial_ends_24h_not_connected&lifecycle_channel=bot',
          },
          style: 'success',
        },
      ],
    ]);
  });

  it('emails a trial user who never connected a Connect link to the site', async () => {
    const { listener, zohoEmailService } = buildListener();

    await listener.handleNoActiveMethod(
      noActiveMethod({ ...neverConnected, email: 'user@example.com' }),
    );

    const [to, subject, html] = zohoEmailService.sendEmail.mock.calls[0];
    expect(to).toBe('user@example.com');
    expect(subject).toBe('en:trial-ends-24h-connect-first-email-subject');
    expect(html).toContain(`en:trial-ends-24h-connect-first-text ${deadline}`);
    expect(html).toContain(
      'href="https://thejungle.pro/?lifecycle=trial_ends_24h_not_connected&lifecycle_channel=email"',
    );
    expect(html).toContain('>en:connect-button-label</a>');
  });

  it('keeps the pay link in the email of a trial user who has connected', async () => {
    const { listener, zohoEmailService } = buildListener();

    await listener.handleNoActiveMethod(
      noActiveMethod({ ...connected, email: 'user@example.com' }),
    );

    const [, , html] = zohoEmailService.sendEmail.mock.calls[0];
    expect(html).toContain(
      'href="https://thejungle.pro/profile/subscription?lifecycle=trial_ends_24h&lifecycle_channel=email"',
    );
    expect(html).toContain('>en:pay-button-label</a>');
  });

  it('pitches payment to a trial user whose device has connected', async () => {
    const { listener, api } = buildListener({ promo: null });

    await listener.handleNoActiveMethod(noActiveMethod(connected));

    const { text, keyboard } = sentMessage(api);
    expect(text).toBe(`en:trial-ends-24h-text ${deadline}`);
    expect(keyboard).toEqual([payRow('trial_ends_24h')]);
  });

  it('asks a payer to renew even if their device never connected', async () => {
    const { listener, api } = buildListener({ hasEverPaid: () => Promise.resolve(true) });

    await listener.handleNoActiveMethod(noActiveMethod(neverConnected));

    const { text, keyboard } = sentMessage(api);
    expect(text).toBe(`en:no-active-method-text ${deadline}`);
    expect(keyboard).toEqual([payRow('renewal_24h')]);
  });

  it('tells a trial user their trial ends tomorrow, with the welcome promo and one tap to pay', async () => {
    const { listener, api, analyticsClient } = buildListener();

    await listener.handleNoActiveMethod(noActiveMethod());

    const { chatId, text, keyboard } = sentMessage(api);
    expect(chatId).toBe(555);
    expect(text).toBe(
      `en:trial-ends-24h-text ${deadline}\n\nen:welcome-promo-line ${JSON.stringify({ kind: 'percentage', value: 15, code: 'WELCOME_15' })}`,
    );
    expect(keyboard).toEqual([
      payRow('trial_ends_24h'),
      [{ text: 'en:copy-promo-button-label', copy_text: { text: 'WELCOME_15' } }],
    ]);
    expect(analyticsClient.track).toHaveBeenCalledWith({
      event: 'lifecycle_message_sent',
      userId: USER_ID,
      message_key: 'trial_ends_24h',
      channel: 'bot',
    });
  });

  it.each([
    ['who has connected', connected, 'trial-ends-24h-text'],
    ['who never connected', neverConnected, 'trial-ends-24h-connect-first-text'],
  ])('tells a trial user %s when the promo stops working, if it has an end', async (_who, traffic, textKey) => {
    const endsAt = new Date('2026-09-14T00:00:00.000Z');
    const { listener, api } = buildListener({ promo: { ...WELCOME_PROMO, endsAt } });

    await listener.handleNoActiveMethod(noActiveMethod(traffic));

    expect(sentMessage(api).text).toBe(
      `en:${textKey} ${deadline}\n\nen:welcome-promo-line ${JSON.stringify({ kind: 'percentage', value: 15, code: 'WELCOME_15' })}\n\nen:promo-ends-line ${JSON.stringify({ endsAt: toDateString(endsAt) })}`,
    );
  });

  it('gives a trial user no promo line or copy button when no promo is offered', async () => {
    const { listener, api } = buildListener({ promo: null });

    await listener.handleNoActiveMethod(noActiveMethod());

    const { text, keyboard } = sentMessage(api);
    expect(text).toBe(`en:trial-ends-24h-text ${deadline}`);
    expect(keyboard).toEqual([payRow('trial_ends_24h')]);
  });

  it('asks a payer to renew by hand, naming the deadline, without a promo', async () => {
    const { listener, api, analyticsClient } = buildListener({
      hasEverPaid: () => Promise.resolve(true),
    });

    await listener.handleNoActiveMethod(noActiveMethod());

    const { text, keyboard } = sentMessage(api);
    expect(text).toBe(`en:no-active-method-text ${deadline}`);
    expect(keyboard).toEqual([payRow('renewal_24h')]);
    expect(analyticsClient.track).toHaveBeenCalledWith({
      event: 'lifecycle_message_sent',
      userId: USER_ID,
      message_key: 'renewal_24h',
      channel: 'bot',
    });
  });

  it('emails a trial user that the trial ends tomorrow', async () => {
    const { listener, zohoEmailService } = buildListener();

    await listener.handleNoActiveMethod(noActiveMethod({ email: 'user@example.com' }));

    expect(zohoEmailService.sendEmail).toHaveBeenCalledWith(
      'user@example.com',
      'en:trial-ends-24h-email-subject',
      expect.stringContaining(`en:trial-ends-24h-text ${deadline}`),
    );
  });

  it('emails a trial user who has no Telegram', async () => {
    const { listener, api, zohoEmailService } = buildListener();

    await listener.handleNoActiveMethod(
      noActiveMethod({ email: 'user@example.com', telegramId: null }),
    );

    expect(api.sendMessage).not.toHaveBeenCalled();
    expect(zohoEmailService.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("leaves a payer's no-payment-method email to payments", async () => {
    const { listener, zohoEmailService } = buildListener({
      hasEverPaid: () => Promise.resolve(true),
    });

    await listener.handleNoActiveMethod(noActiveMethod({ email: 'user@example.com' }));

    expect(zohoEmailService.sendEmail).not.toHaveBeenCalled();
  });

  it('sends nothing to a user without a telegramId or email', async () => {
    const { listener, api, analyticsClient } = buildListener();

    await listener.handleNoActiveMethod(noActiveMethod({ telegramId: null }));

    expect(api.sendMessage).not.toHaveBeenCalled();
    expect(analyticsClient.track).not.toHaveBeenCalled();
  });

  it('tracks no send when Telegram rejects the message', async () => {
    const { listener, analyticsClient } = buildListener({
      sendMessage: () => Promise.reject({ description: 'Forbidden: bot was blocked by the user' }),
    });

    await listener.handleNoActiveMethod(noActiveMethod());

    expect(analyticsClient.track).not.toHaveBeenCalled();
  });

  it('leaves other payment failures as they were, untracked', async () => {
    const { listener, api, analyticsClient } = buildListener();

    await listener.handleInsufficientFunds({
      payload: { telegramId: 555, provider: 'yookassa', reason: 'insufficient_funds' },
      user: noActiveMethod().user,
    });

    expect(sentMessage(api).text).toBe('en:payment-failed-insufficient-funds-text');
    expect(analyticsClient.track).not.toHaveBeenCalled();
  });
});
