import 'reflect-metadata';
import * as process from 'node:process';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserNotConnectedListener } from './user-not-connected.listener';

const mockSendMessage = vi.fn().mockResolvedValue(undefined);
const analyticsClient = { track: vi.fn().mockResolvedValue(undefined) };

vi.mock('@bot/utils/utils', () => ({
  safeSendMessage: (...args: unknown[]) => mockSendMessage(...args),
}));

function buildBotService() {
  return { bot: { api: { sendMessage: vi.fn() } } };
}

function buildLocalService() {
  return { i18n: { t: vi.fn((_locale: string, key: string) => key) } };
}

function buildRemnaService(
  lang: string | null = 'en',
  user: unknown = { id: 1, activeInternalSquads: [] },
  scope: 'ru' | 'global' | null = 'global',
) {
  return {
    getUserLang: vi.fn().mockResolvedValue(lang),
    getUserById: vi.fn().mockResolvedValue(user),
    getUserScope: vi.fn().mockResolvedValue(scope),
  };
}

function buildZohoEmailService() {
  return {
    hasCredentials: true,
    sendEmail: vi.fn().mockResolvedValue(undefined),
    describeError: vi.fn((err: unknown) => String(err)),
  };
}

const WELCOME_PROMO = { code: 'WELCOME_15', kind: 'percentage', value: 15 } as const;

function buildWelcomePromoService(promo: unknown = null) {
  return { promoFor: vi.fn().mockResolvedValue(promo) };
}

const basePayload = (overrides: Record<string, unknown> = {}, expirationHours = 24) => ({
  event: 'user.not_connected',
  meta: { expiration: expirationHours },
  data: {
    id: 1,
    telegramId: 555,
    email: 'user@example.com',
    ...overrides,
  },
  timestamp: '2026-01-01T00:00:00.000Z',
});

describe('UserNotConnectedListener for a user who has never paid', () => {
  it.each([
    1, 24,
  ])('gets the %sh setup help by bot and email, in place of the trial deadline pitch', async (hours) => {
    vi.clearAllMocks();
    mockSendMessage.mockResolvedValueOnce({ message_id: 1 });
    const zohoEmailService = buildZohoEmailService();
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      zohoEmailService as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({}, hours) as any);

    expect(mockSendMessage).toHaveBeenCalledWith(
      listener.bot,
      555,
      `user-not-connected-${hours}h`,
      expect.anything(),
    );
    expect(zohoEmailService.sendEmail).toHaveBeenCalledWith(
      'user@example.com',
      expect.any(String),
      expect.any(String),
    );
    expect(analyticsClient.track.mock.calls.map(([event]) => event)).toEqual([
      {
        event: 'lifecycle_message_sent',
        userId: 1,
        message_key: `not_connected_${hours}h`,
        channel: 'bot',
      },
      {
        event: 'lifecycle_message_sent',
        userId: 1,
        message_key: `not_connected_${hours}h`,
        channel: 'email',
      },
    ]);
  });
});

describe('UserNotConnectedListener', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['an hour after signup', 1, 'user-not-connected-1h'],
    ['just before a day has passed', 23, 'user-not-connected-1h'],
    ['a day after signup', 24, 'user-not-connected-24h'],
    ['a day after signup, under the old 48h setting', 48, 'user-not-connected-24h'],
    ['with no hours in the payload', null, 'user-not-connected-1h'],
  ])('sends the matching setup help %s', async (_when, hours, textKey) => {
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      buildZohoEmailService() as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({}, hours as any) as any);

    expect(mockSendMessage).toHaveBeenCalledWith(listener.bot, 555, textKey, expect.anything());
  });

  it('offers Connect and a link to Support under the setup help', async () => {
    process.env.SUPPORT_TG_URL = 'https://t.me/support_example_bot';
    process.env.TMA_APP_URL = 'https://app.example';
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      buildZohoEmailService() as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({}, 1) as any);

    expect(mockSendMessage.mock.calls[0][3].reply_markup.inline_keyboard).toEqual([
      [
        {
          text: 'connect-button-label',
          web_app: { url: 'https://app.example/?lifecycle=not_connected_1h&lifecycle_channel=bot' },
          style: 'success',
        },
      ],
      [{ text: 'support-button-label', url: 'https://t.me/support_example_bot' }],
    ]);
    delete process.env.SUPPORT_TG_URL;
    delete process.env.TMA_APP_URL;
  });

  it('links Support to the default support bot when none is configured', async () => {
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      buildZohoEmailService() as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({}, 1) as any);

    expect(mockSendMessage.mock.calls[0][3].reply_markup.inline_keyboard[1]).toEqual([
      { text: 'support-button-label', url: 'https://t.me/JungleVPN_support_bot' },
    ]);
  });

  it('skips bot notifications when telegramId is missing', async () => {
    const zohoEmailService = buildZohoEmailService();
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      zohoEmailService as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({ telegramId: null }, 24) as any);

    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(zohoEmailService.sendEmail).toHaveBeenCalled();
  });

  it('skips the email when the user has no email address', async () => {
    const zohoEmailService = buildZohoEmailService();
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      zohoEmailService as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({ email: null }, 24) as any);

    expect(mockSendMessage).toHaveBeenCalled();
    expect(zohoEmailService.sendEmail).not.toHaveBeenCalled();
  });

  it('skips the email when Zoho credentials are not configured', async () => {
    const zohoEmailService = { ...buildZohoEmailService(), hasCredentials: false };
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      zohoEmailService as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

    expect(zohoEmailService.sendEmail).not.toHaveBeenCalled();
  });

  it('writes the 1h and 24h emails under different subjects', async () => {
    const zohoEmailService = buildZohoEmailService();
    const listener = new UserNotConnectedListener(
      buildBotService() as any,
      buildLocalService() as any,
      buildRemnaService() as any,
      zohoEmailService as any,
      buildWelcomePromoService() as any,
      analyticsClient as any,
    );

    await listener.listenToUserNotConnectedEvent(basePayload({}, 1) as any);
    const [, subject1] = zohoEmailService.sendEmail.mock.calls[0];

    zohoEmailService.sendEmail.mockClear();
    await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);
    const [, subject24] = zohoEmailService.sendEmail.mock.calls[0];

    expect(subject1).not.toEqual(subject24);
  });

  describe("email site URL from the user's scope", () => {
    beforeEach(() => {
      process.env.PUBLIC_DOMAIN_RU = 'ru-jungle.example';
      process.env.PUBLIC_DOMAIN_GLOBAL = 'jungle-vpn.com';
    });

    afterEach(() => {
      delete process.env.PUBLIC_DOMAIN_RU;
      delete process.env.PUBLIC_DOMAIN_GLOBAL;
    });

    const emailHtmlFor = async (
      scope: 'ru' | 'global' | null,
      lang: string | null = 'en',
    ): Promise<string> => {
      const zohoEmailService = buildZohoEmailService();
      const listener = new UserNotConnectedListener(
        buildBotService() as any,
        buildLocalService() as any,
        buildRemnaService(lang, { id: 1, activeInternalSquads: [] }, scope) as any,
        zohoEmailService as any,
        buildWelcomePromoService() as any,
        analyticsClient as any,
      );

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      const [, , html] = zohoEmailService.sendEmail.mock.calls[0];
      return html as string;
    };

    it("links to the RU domain for a user whose scope is 'ru'", async () => {
      expect(await emailHtmlFor('ru')).toContain('https://ru-jungle.example');
    });

    it("links to the global domain for a user whose scope is 'global'", async () => {
      expect(await emailHtmlFor('global')).toContain('https://jungle-vpn.com');
    });

    it('tags the link with the second setup nudge and the email channel', async () => {
      expect(await emailHtmlFor('global')).toContain(
        'https://jungle-vpn.com/?lifecycle=not_connected_24h&lifecycle_channel=email',
      );
    });

    // The bug this whole change exists for: a paying RU customer whose panel squads
    // say anything other than "RU only" — an admin, an extra access squad, none at
    // all — used to be sent to the global storefront. The stored scope is the answer.
    it("links to the RU domain for an 'ru' user regardless of their squads", async () => {
      const html = await emailHtmlFor('ru');

      expect(html).toContain('https://ru-jungle.example');
      expect(html).not.toContain('jungle-vpn.com');
    });

    it('links to the global domain for a \'global\' user whose lang is "ru"', async () => {
      const html = await emailHtmlFor('global', 'ru');

      expect(html).toContain('https://jungle-vpn.com');
      expect(html).not.toContain('ru-jungle.example');
    });

    // PUBLIC_DOMAIN_RU holds every host the RU storefront answers on; pasting the raw
    // value into a URL yields https://a,b,c/… , which no mail client will open.
    it('links to the first RU host when PUBLIC_DOMAIN_RU lists several', async () => {
      process.env.PUBLIC_DOMAIN_RU = 'jungle.community,thejungle.pro,web.thejungle.pro';

      const html = await emailHtmlFor('ru');

      expect(html).toContain('https://jungle.community');
      expect(html).not.toContain('thejungle.pro');
    });

    // The scope lookup can fail; an unreachable panel must not silently reroute an
    // RU customer, but a link has to point somewhere — global is the safe default.
    it('falls back to the global domain when the scope cannot be read', async () => {
      expect(await emailHtmlFor(null)).toContain('https://jungle-vpn.com');
    });

    it('still picks the email language from the user lang', async () => {
      expect(await emailHtmlFor('global', 'ru')).toContain('lang="ru"');
      expect(await emailHtmlFor('global', 'id')).toContain('lang="id"');
      expect(await emailHtmlFor('global', 'hi')).toContain('lang="hi"');
      expect(await emailHtmlFor('global', 'pt')).toContain('lang="pt"');
      expect(await emailHtmlFor('global', 'es')).toContain('lang="es"');
    });

    // Telegram reports regional tags such as `pt-br`, and that raw value is what lands in `lang`.
    it('picks the email language from the base of a regional user lang', async () => {
      expect(await emailHtmlFor('global', 'pt-br')).toContain('lang="pt"');
      expect(await emailHtmlFor('global', 'pt-BR')).toContain('lang="pt"');
      expect(await emailHtmlFor('global', 'es-MX')).toContain('lang="es"');
      expect(await emailHtmlFor('global', 'en-US')).toContain('lang="en"');
    });

    // The panel ships `user.not_connected` with activeInternalSquads always empty
    // for performance, so nothing about the storefront can be read off the payload:
    // the scope is asked for by user id.
    it('asks the service for the scope of the user the event names', async () => {
      const zohoEmailService = buildZohoEmailService();
      const remnaService = buildRemnaService('en', { id: 1, activeInternalSquads: [] }, 'ru');
      const listener = new UserNotConnectedListener(
        buildBotService() as any,
        buildLocalService() as any,
        remnaService as any,
        zohoEmailService as any,
        buildWelcomePromoService() as any,
        analyticsClient as any,
      );

      await listener.listenToUserNotConnectedEvent(
        basePayload({ activeInternalSquads: [] }, 24) as any,
      );

      expect(remnaService.getUserScope).toHaveBeenCalledWith(1);
      const [, , html] = zohoEmailService.sendEmail.mock.calls[0];
      expect(html).toContain('https://ru-jungle.example');
    });
  });

  describe('welcome promo from the database', () => {
    const buildListener = (welcomePromoService: unknown) => {
      const localService = {
        i18n: {
          t: vi.fn((_locale: string, key: string, vars?: Record<string, unknown>) =>
            vars?.code ? `${key}:${vars.code}:${vars.kind}:${vars.value}` : key,
          ),
        },
      };
      const zohoEmailService = buildZohoEmailService();
      const listener = new UserNotConnectedListener(
        buildBotService() as any,
        localService as any,
        buildRemnaService() as any,
        zohoEmailService as any,
        welcomePromoService as any,
        analyticsClient as any,
      );
      return { listener, zohoEmailService };
    };

    it.each([
      1, 24,
    ])('appends the promo found for the user to the %sh bot message', async (hours) => {
      const welcomePromoService = buildWelcomePromoService(WELCOME_PROMO);
      const { listener } = buildListener(welcomePromoService);

      await listener.listenToUserNotConnectedEvent(basePayload({}, hours) as any);

      expect(welcomePromoService.promoFor).toHaveBeenCalledWith({ userId: 1 });
      expect(mockSendMessage).toHaveBeenCalledWith(
        listener.bot,
        555,
        `user-not-connected-${hours}h\n\nwelcome-promo-line:WELCOME_15:percentage:15`,
        expect.anything(),
      );
    });

    it.each([
      1, 24,
    ])('adds a button that copies the promo code to the %sh bot message', async (hours) => {
      const { listener } = buildListener(buildWelcomePromoService(WELCOME_PROMO));

      await listener.listenToUserNotConnectedEvent(basePayload({}, hours) as any);

      const keyboard = mockSendMessage.mock.calls[0][3].reply_markup.inline_keyboard;
      expect(keyboard).toHaveLength(3);
      expect(keyboard[2]).toEqual([
        { text: 'copy-promo-button-label', copy_text: { text: 'WELCOME_15' } },
      ]);
    });

    it('offers no copy button when no welcome promo is available', async () => {
      const { listener } = buildListener(buildWelcomePromoService(null));

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      expect(mockSendMessage.mock.calls[0][3].reply_markup.inline_keyboard).toHaveLength(2);
    });

    it('puts the promo code from the database in the email', async () => {
      const { listener, zohoEmailService } = buildListener(buildWelcomePromoService(WELCOME_PROMO));

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      const [, , html] = zohoEmailService.sendEmail.mock.calls[0];
      expect(html).toContain('<strong>WELCOME_15</strong>');
    });

    it('sends the plain texts when no welcome promo is available', async () => {
      const { listener, zohoEmailService } = buildListener(buildWelcomePromoService(null));

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      expect(mockSendMessage).toHaveBeenCalledWith(
        listener.bot,
        555,
        'user-not-connected-24h',
        expect.anything(),
      );
      const [, , html] = zohoEmailService.sendEmail.mock.calls[0];
      expect(html).not.toContain('<strong>');
    });

    it('still notifies the user when the promo lookup fails', async () => {
      const { listener, zohoEmailService } = buildListener(
        new WelcomePromoService({
          getWelcomePromo: vi.fn().mockRejectedValue(new Error('payments down')),
        } as any),
      );

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      expect(mockSendMessage).toHaveBeenCalledWith(
        listener.bot,
        555,
        'user-not-connected-24h',
        expect.anything(),
      );
      expect(zohoEmailService.sendEmail).toHaveBeenCalled();
    });
  });

  describe('recording the sends', () => {
    const DELIVERED = { message_id: 1 };

    const buildListener = (zohoEmailService = buildZohoEmailService()) => ({
      zohoEmailService,
      listener: new UserNotConnectedListener(
        buildBotService() as any,
        buildLocalService() as any,
        buildRemnaService() as any,
        zohoEmailService as any,
        buildWelcomePromoService() as any,
        analyticsClient as any,
      ),
    });

    const lifecycleSends = () => analyticsClient.track.mock.calls.map(([event]) => event);

    it.each([
      [1, 'not_connected_1h'],
      [24, 'not_connected_24h'],
    ])('tracks the %sh bot message and email once each is delivered', async (hours, messageKey) => {
      mockSendMessage.mockResolvedValueOnce(DELIVERED);
      const { listener } = buildListener();

      await listener.listenToUserNotConnectedEvent(basePayload({}, hours) as any);

      expect(lifecycleSends()).toEqual([
        { event: 'lifecycle_message_sent', userId: 1, message_key: messageKey, channel: 'bot' },
        { event: 'lifecycle_message_sent', userId: 1, message_key: messageKey, channel: 'email' },
      ]);
    });

    it('tracks no bot send when Telegram rejects the message', async () => {
      mockSendMessage.mockResolvedValueOnce('Forbidden: bot was blocked by the user');
      const { listener } = buildListener();

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      expect(lifecycleSends().map((event) => event.channel)).toEqual(['email']);
    });

    it('tracks no bot send for a user without a telegramId', async () => {
      const { listener } = buildListener();

      await listener.listenToUserNotConnectedEvent(basePayload({ telegramId: null }, 24) as any);

      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(lifecycleSends().map((event) => event.channel)).toEqual(['email']);
    });

    it('tracks no email send when Zoho rejects the email', async () => {
      mockSendMessage.mockResolvedValueOnce(DELIVERED);
      const zohoEmailService = buildZohoEmailService();
      zohoEmailService.sendEmail.mockRejectedValueOnce(new Error('smtp down'));
      const { listener } = buildListener(zohoEmailService);

      await listener.listenToUserNotConnectedEvent(basePayload({}, 24) as any);

      expect(lifecycleSends().map((event) => event.channel)).toEqual(['bot']);
    });

    it('tracks no email send for a user without an email address', async () => {
      const { listener } = buildListener();

      await listener.listenToUserNotConnectedEvent(basePayload({ email: null }, 24) as any);

      expect(lifecycleSends()).toEqual([]);
    });

    it('keys the sends by Telegram id when the user has no Remnawave id', async () => {
      process.env.DEFAULT_LOCALE = 'en';
      mockSendMessage.mockResolvedValueOnce(DELIVERED);
      const { listener } = buildListener();

      await listener.listenToUserNotConnectedEvent(basePayload({ id: null }, 24) as any);

      expect(lifecycleSends()).toEqual([
        {
          event: 'lifecycle_message_sent',
          telegramId: 555,
          message_key: 'not_connected_24h',
          channel: 'bot',
        },
        {
          event: 'lifecycle_message_sent',
          telegramId: 555,
          message_key: 'not_connected_24h',
          channel: 'email',
        },
      ]);
      delete process.env.DEFAULT_LOCALE;
    });

    it('tracks no send for a user with neither a Remnawave nor a Telegram id', async () => {
      process.env.DEFAULT_LOCALE = 'en';
      const { listener, zohoEmailService } = buildListener();

      await listener.listenToUserNotConnectedEvent(
        basePayload({ id: null, telegramId: null }, 24) as any,
      );

      expect(zohoEmailService.sendEmail).toHaveBeenCalled();
      expect(lifecycleSends()).toEqual([]);
      delete process.env.DEFAULT_LOCALE;
    });
  });
});

describe('UserNotConnectedListener for an account created already expired, which never had a trial', () => {
  const CREATED_AT = '2026-01-01T00:00:00.000Z';
  type ListenerDeps = ConstructorParameters<typeof UserNotConnectedListener>;
  type Payload = Parameters<UserNotConnectedListener['listenToUserNotConnectedEvent']>[0];
  const payload = (dates: Record<string, unknown>, hours: number) =>
    basePayload(dates, hours) as unknown as Payload;

  const buildListener = (zohoEmailService = buildZohoEmailService()) =>
    new UserNotConnectedListener(
      ...([
        buildBotService(),
        buildLocalService(),
        buildRemnaService(),
        zohoEmailService,
        buildWelcomePromoService(),
        analyticsClient,
      ] as unknown as ListenerDeps),
    );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([1, 24])('gets no %sh setup help, by bot or email', async (hours) => {
    const zohoEmailService = buildZohoEmailService();
    const listener = buildListener(zohoEmailService);

    await listener.listenToUserNotConnectedEvent(
      payload({ createdAt: CREATED_AT, expireAt: CREATED_AT }, hours),
    );

    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(zohoEmailService.sendEmail).not.toHaveBeenCalled();
    expect(analyticsClient.track).not.toHaveBeenCalled();
  });

  it('is not mistaken for a trial account, which still gets its setup help', async () => {
    const zohoEmailService = buildZohoEmailService();
    const listener = buildListener(zohoEmailService);

    await listener.listenToUserNotConnectedEvent(
      payload({ createdAt: CREATED_AT, expireAt: '2026-01-04T00:00:00.000Z' }, 24),
    );

    expect(mockSendMessage).toHaveBeenCalledWith(
      listener.bot,
      555,
      'user-not-connected-24h',
      expect.anything(),
    );
    expect(zohoEmailService.sendEmail).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['its expiry date is null', { createdAt: CREATED_AT, expireAt: null }],
    ['its creation date is null', { createdAt: null, expireAt: CREATED_AT }],
    ['it has no dates', {}],
  ])('still gets its setup help when %s', async (_when, dates) => {
    const listener = buildListener();

    await listener.listenToUserNotConnectedEvent(payload(dates, 1));

    expect(mockSendMessage).toHaveBeenCalledWith(
      listener.bot,
      555,
      'user-not-connected-1h',
      expect.anything(),
    );
  });
});
