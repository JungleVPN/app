import { BotContext, SessionData } from '@bot/bot.types';
import { MainMenu } from '@bot/navigation/features/main/main.menu';
import { MainMenuService } from '@bot/navigation/features/main/main.service';
import type { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import {
  buildOfflineBot,
  type NonChannelChat,
  privateChat,
  supergroupChat,
  textMessageUpdate,
} from '@bot/testing/telegram-fixtures';
import { RemnaService } from '@remna/remna.service';
import { generateReferralCode } from '@workspace/types/referral-code';
import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '../../analytics/analytics.service';
import { StartCommand } from './start.command';

function buildSession(): SessionData {
  return {
    userId: undefined,
    lang: undefined,
    paymentUrl: undefined,
    paymentId: undefined,
    clientApp: [],
    startPayload: undefined,
    user: {},
  } as SessionData;
}

function buildCtx(
  match = '',
  setChatMenuButton: () => Promise<unknown> = () => Promise.resolve(undefined),
  react: () => Promise<unknown> = () => Promise.resolve(undefined),
): BotContext {
  return {
    from: { id: 777_000, language_code: 'en' },
    match,
    session: buildSession(),
    react,
    replyWithRichMessage: vi.fn().mockResolvedValue(undefined),
    t: vi.fn().mockReturnValue('text'),
    api: {
      setChatMenuButton,
    },
  } as unknown as BotContext;
}

const WELCOME_PROMO: WelcomePromo = {
  code: 'WELCOME_15',
  kind: 'percentage',
  value: 15,
  endsAt: null,
};

function buildCommand({
  getUserByTgIdResult = null as object | null,
  promo = null as WelcomePromo | null,
} = {}) {
  const remnaService = {
    getUserByTgId: vi.fn().mockResolvedValue(getUserByTgIdResult ? [getUserByTgIdResult] : null),
    getUserLang: vi.fn().mockResolvedValue(null),
    upsertUserLang: vi.fn().mockResolvedValue(undefined),
  } as unknown as RemnaService;

  const mainMenu = {
    build: vi.fn().mockReturnValue({}),
  } as unknown as MainMenu;

  const mainMenuService = {
    init: vi.fn().mockResolvedValue(undefined),
  } as unknown as MainMenuService;

  const analyticsService = {
    trackBotStarted: vi.fn().mockResolvedValue(undefined),
    trackBotError: vi.fn().mockResolvedValue(undefined),
    trackLifecycleMessageSent: vi.fn(),
  } as unknown as AnalyticsService;

  const welcomePromoService = {
    promoFor: vi.fn().mockResolvedValue(promo),
  } as unknown as WelcomePromoService;

  const command = new StartCommand(
    mainMenu,
    mainMenuService,
    remnaService,
    analyticsService,
    welcomePromoService,
  );

  return { command, analyticsService, remnaService, mainMenu, welcomePromoService };
}

describe('StartCommand.handle — bot_started tracking', () => {
  it('records a new user with isReturningUser false', async () => {
    const { command, analyticsService } = buildCommand({ getUserByTgIdResult: null });

    await command.handle(buildCtx());

    expect(analyticsService.trackBotStarted).toHaveBeenCalledWith(
      expect.objectContaining({ telegramId: 777_000, isReturningUser: false }),
    );
  });

  it('records a returning user with isReturningUser true', async () => {
    const { command, analyticsService } = buildCommand({
      getUserByTgIdResult: { id: 1000 },
    });

    await command.handle(buildCtx());

    expect(analyticsService.trackBotStarted).toHaveBeenCalledWith(
      expect.objectContaining({ telegramId: 777_000, isReturningUser: true }),
    );
  });

  it('passes the decoded adCode for an ad deep-link', async () => {
    const { command, analyticsService } = buildCommand();

    await command.handle(buildCtx('adCode_channel_42'));

    expect(analyticsService.trackBotStarted).toHaveBeenCalledWith(
      expect.objectContaining({ adCode: 'channel_42' }),
    );
  });

  it('passes adCode as undefined for an organic user with no deep-link', async () => {
    const { command, analyticsService } = buildCommand();

    await command.handle(buildCtx(''));

    expect(analyticsService.trackBotStarted).toHaveBeenCalledWith(
      expect.objectContaining({ adCode: undefined }),
    );
  });

  it('passes adCode as undefined for a referral deep-link', async () => {
    const { command, analyticsService } = buildCommand();

    await command.handle(buildCtx('ref_dXNlci11dWlkLTEyMw'));

    expect(analyticsService.trackBotStarted).toHaveBeenCalledWith(
      expect.objectContaining({ adCode: undefined }),
    );
  });
});

describe('StartCommand.handle — error tracking', () => {
  it('reports a menu button failure with the ad code so the ad flow shows where it broke', async () => {
    const { command, analyticsService } = buildCommand();
    const ctx = buildCtx('adCode_love_chat_bot', () => Promise.reject(new Error('chat not found')));

    await command.handle(ctx);
    await vi.waitFor(() => expect(analyticsService.trackBotError).toHaveBeenCalled());

    expect(analyticsService.trackBotError).toHaveBeenCalledWith({
      kind: 'menu_button_failed',
      telegramId: 777_000,
      adCode: 'love_chat_bot',
      reason: 'chat not found',
    });
  });

  it('does not report an error when the menu button is set', async () => {
    const { command, analyticsService } = buildCommand();

    await command.handle(buildCtx());

    expect(analyticsService.trackBotError).not.toHaveBeenCalled();
  });
});

describe('StartCommand.handle — Mini App referral link', () => {
  const SECRET = 'bot-referral-secret';
  const TMA_URL = 'https://tma.test';

  const menuButtonUrlFor = async (match: string): Promise<string> => {
    vi.stubEnv('REFERRAL_CODE_SECRET', SECRET);
    vi.stubEnv('TMA_APP_URL', TMA_URL);
    const urls: string[] = [];
    const setChatMenuButton = async (args: { menu_button: { web_app: { url: string } } }) => {
      urls.push(args.menu_button.web_app.url);
    };
    const { command } = buildCommand();

    await command.handle(buildCtx(match, setChatMenuButton as () => Promise<unknown>));
    vi.unstubAllEnvs();

    return urls[0] ?? '';
  };

  it('carries the signed referral code, not the inviter id, into the Mini App link', async () => {
    const code = generateReferralCode(1337, SECRET);

    const url = await menuButtonUrlFor(`ref_${code}`);

    expect(url).toBe(`${TMA_URL}?ref=${encodeURIComponent(code)}`);
  });

  it('leaves the Mini App link bare when the referral code is not validly signed', async () => {
    const code = generateReferralCode(1337, 'other-secret');

    const url = await menuButtonUrlFor(`ref_${code}`);

    expect(url).toBe(TMA_URL);
  });
});

const startMessageFrom = (chat: NonChannelChat) =>
  textMessageUpdate({
    chat,
    text: '/start',
    entities: [{ type: 'bot_command', offset: 0, length: 6 }],
  });

async function dispatchStart(chat: NonChannelChat) {
  const { command, analyticsService } = buildCommand();
  const telegramCalls: string[] = [];
  const bot = buildOfflineBot();
  bot.api.config.use((_prev, method) => {
    telegramCalls.push(method);
    return Promise.resolve({ ok: true, result: true } as never);
  });
  bot.use((ctx, next) => {
    Object.assign(ctx, { session: buildSession(), t: () => 'text' });
    return next();
  });
  command.register(bot);

  await bot.handleUpdate(startMessageFrom(chat));

  return { telegramCalls, analyticsService };
}

describe('StartCommand — chat type', () => {
  it('greets a user who sends /start in a private chat', async () => {
    const { telegramCalls } = await dispatchStart(privateChat);

    expect(telegramCalls).toContain('sendRichMessage');
  });

  it('does not touch Telegram or analytics when /start arrives from a supergroup', async () => {
    const { telegramCalls, analyticsService } = await dispatchStart(supergroupChat);

    expect(telegramCalls).toEqual([]);
    expect(analyticsService.trackBotStarted).not.toHaveBeenCalled();
  });
});

describe('StartCommand.handle — menu button failure', () => {
  it('does not leak an unhandled rejection when Telegram refuses the menu button', async () => {
    const { command } = buildCommand();
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', record);

    await command.handle(buildCtx('', () => Promise.reject(new Error('403: bot was blocked'))));
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', record);

    expect(unhandled).toEqual([]);
  });

  it('still answers the user when Telegram refuses the menu button', async () => {
    const { command } = buildCommand();
    const ctx = buildCtx('', () => Promise.reject(new Error('403: bot was blocked')));

    await command.handle(ctx);

    expect(ctx.replyWithRichMessage).toHaveBeenCalledWith(
      { html: 'text' },
      expect.objectContaining({
        reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
      }),
    );
  });
});

describe('StartCommand.handle — reaction failure', () => {
  const refusedReaction = () => Promise.reject(new Error('429: Too Many Requests'));

  it('still greets the user when Telegram refuses the reaction', async () => {
    const { command } = buildCommand();
    const ctx = buildCtx('', undefined, refusedReaction);

    await command.handle(ctx);

    expect(ctx.replyWithRichMessage).toHaveBeenCalledWith(
      { html: 'text' },
      expect.objectContaining({
        reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
      }),
    );
  });

  it('does not leak an unhandled rejection when Telegram refuses the reaction', async () => {
    const { command } = buildCommand();
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', record);

    await command.handle(buildCtx('', undefined, refusedReaction));
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', record);

    expect(unhandled).toEqual([]);
  });

  it('does not wait for the reaction before answering', async () => {
    const { command } = buildCommand();
    const ctx = buildCtx('', undefined, () => new Promise(() => undefined));

    await command.handle(ctx);

    expect(ctx.replyWithRichMessage).toHaveBeenCalled();
  });

  it('still records the start when the reaction fails', async () => {
    const { command, analyticsService } = buildCommand();

    await command.handle(buildCtx('', undefined, refusedReaction));

    expect(analyticsService.trackBotStarted).toHaveBeenCalled();
  });
});

describe('StartCommand.handle — Connect button', () => {
  it('offers a Connect button that opens the Mini App, carrying the referral code', async () => {
    vi.stubEnv('TMA_APP_URL', 'https://tma.test');
    vi.stubEnv('REFERRAL_CODE_SECRET', 'bot-referral-secret');
    const code = generateReferralCode(1337, 'bot-referral-secret');
    const { command } = buildCommand();
    const ctx = buildCtx(`ref_${code}`);

    await command.handle(ctx);
    vi.unstubAllEnvs();

    const [, options] = (ctx.replyWithRichMessage as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    expect(options.reply_markup.inline_keyboard).toEqual([
      [
        {
          text: 'text',
          web_app: {
            url: `https://tma.test/?ref=${encodeURIComponent(code)}&lifecycle=welcome&lifecycle_channel=bot`,
          },
        },
      ],
    ]);
  });
});

describe('StartCommand.handle — welcome message tracking', () => {
  it('tracks the welcome sent to a new user as lifecycle_message_sent, keyed by Telegram id', async () => {
    const { command, analyticsService } = buildCommand({ getUserByTgIdResult: null });

    await command.handle(buildCtx());

    expect(analyticsService.trackLifecycleMessageSent).toHaveBeenCalledWith({
      event: 'lifecycle_message_sent',
      telegramId: 777_000,
      message_key: 'welcome',
      channel: 'bot',
    });
  });

  it('tracks no welcome for a returning user, who gets the main menu instead', async () => {
    const { command, analyticsService } = buildCommand({ getUserByTgIdResult: { id: 1000 } });

    await command.handle(buildCtx());

    expect(analyticsService.trackLifecycleMessageSent).not.toHaveBeenCalled();
  });

  it('tracks no welcome when Telegram rejects it', async () => {
    const { command, analyticsService } = buildCommand({ getUserByTgIdResult: null });
    const ctx = {
      ...buildCtx(),
      replyWithRichMessage: vi
        .fn()
        .mockRejectedValue(new Error('Forbidden: bot was blocked by the user')),
    } as unknown as BotContext;

    await expect(command.handle(ctx)).rejects.toThrow('Forbidden');

    expect(analyticsService.trackLifecycleMessageSent).not.toHaveBeenCalled();
  });
});

describe('StartCommand.handle — the /start text for a newcomer', () => {
  const newcomerCtx = (telegramId: number, username = 'ann_smith') => {
    const ctx = buildCtx();
    Object.assign(ctx, { from: { id: telegramId, language_code: 'en', username } });
    (ctx.t as ReturnType<typeof vi.fn>).mockImplementation((key: string) => key);
    return ctx;
  };

  const welcomeFor = async ({
    telegramId,
    percent,
    hasAccount = false,
    promo = WELCOME_PROMO,
    username,
  }: {
    telegramId: number;
    percent: string | undefined;
    hasAccount?: boolean;
    promo?: WelcomePromo | null;
    username?: string;
  }) => {
    if (percent !== undefined) vi.stubEnv('PUBLIC_PAY_FIRST_PERCENT', percent);
    vi.stubEnv('TMA_APP_URL', 'https://tma.test');
    const built = buildCommand({
      getUserByTgIdResult: hasAccount ? { id: 1000 } : null,
      promo,
    });
    const ctx = newcomerCtx(telegramId, username);

    await built.command.handle(ctx);
    vi.unstubAllEnvs();

    const [message, options] =
      (ctx.replyWithRichMessage as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    return { ...built, ctx, text: message?.html, keyboard: options?.reply_markup.inline_keyboard };
  };

  const CONNECT_ROW = [
    {
      text: 'connect-button-label',
      web_app: { url: 'https://tma.test/?lifecycle=welcome&lifecycle_channel=bot' },
    },
  ];

  it('greets a pay-first newcomer by name, with the promo and its copy pill in the text', async () => {
    const { ctx, text, keyboard } = await welcomeFor({ telegramId: 777_049, percent: '50' });

    expect(ctx.t).toHaveBeenCalledWith('start-text', { username: 'ann_smith' });
    expect(ctx.t).toHaveBeenCalledWith('start-promo-text', {
      kind: 'percentage',
      value: 15,
      code: 'WELCOME_15',
    });
    expect(text).toBe('start-textstart-promo-text');
    expect(keyboard).toEqual([CONNECT_ROW]);
  });

  it('tells a pay-first newcomer when the promo stops working, if it has an end', async () => {
    const { ctx, text } = await welcomeFor({
      telegramId: 777_049,
      percent: '50',
      promo: { ...WELCOME_PROMO, endsAt: new Date('2026-12-31T09:00:00.000Z') },
    });

    expect(ctx.t).toHaveBeenCalledWith('promo-ends-line', {
      endsAt: expect.stringContaining('31.12.2026'),
    });
    expect(text).toBe('start-textstart-promo-text<p>promo-ends-line</p>');
  });

  it('greets a pay-first newcomer with the start text alone when no promo is offered', async () => {
    const { text, keyboard } = await welcomeFor({
      telegramId: 777_049,
      percent: '50',
      promo: null,
    });

    expect(text).toBe('start-text');
    expect(keyboard).toEqual([CONNECT_ROW]);
  });

  it.each([
    ['outside the pay-first group', 777_050, '50'],
    ['when the percent is unset', 777_000, undefined],
    ['when the percent is invalid', 777_000, 'half'],
    ['when the percent is above 100', 777_000, '150'],
  ])('greets a trial newcomer %s with the same text, without the promo', async (_when, telegramId, percent) => {
    const { ctx, text, keyboard, welcomePromoService } = await welcomeFor({
      telegramId,
      percent,
    });

    expect(ctx.t).toHaveBeenCalledWith('start-text', { username: 'ann_smith' });
    expect(text).toBe('start-text');
    expect(keyboard).toEqual([CONNECT_ROW]);
    expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
  });

  it('sends the rich HTML without the line breaks of its translation, which only <br> and <p> make', async () => {
    vi.stubEnv('PUBLIC_PAY_FIRST_PERCENT', '0');
    const { command } = buildCommand();
    const ctx = buildCtx();
    (ctx.t as ReturnType<typeof vi.fn>).mockImplementation((key: string) =>
      key === 'start-text' ? '<h1>Hi</h1>\n\n<p>one<br>\ntwo</p>\n' : key,
    );

    await command.handle(ctx);
    vi.unstubAllEnvs();

    expect(ctx.replyWithRichMessage).toHaveBeenCalledWith(
      { html: '<h1>Hi</h1><p>one<br>two</p>' },
      expect.anything(),
    );
  });

  it('greets a newcomer with no usable Telegram username as a dear friend', async () => {
    const { ctx } = await welcomeFor({ telegramId: 777_050, percent: '50', username: '' });

    expect(ctx.t).toHaveBeenCalledWith('start-text', { username: 'dear-friend' });
  });

  it('shows an account holder the main menu, not a welcome, even in the pay-first group', async () => {
    const { ctx, welcomePromoService } = await welcomeFor({
      telegramId: 777_049,
      percent: '100',
      hasAccount: true,
    });

    expect(ctx.replyWithRichMessage).not.toHaveBeenCalled();
    expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
  });
});
