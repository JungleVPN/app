import { BotContext, SessionData } from '@bot/bot.types';
import { MainMenu } from '@bot/navigation/features/main/main.menu';
import { MainMenuService } from '@bot/navigation/features/main/main.service';
import type { WelcomePromoService } from '@bot/promo/welcome-promo.service';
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
    reply: vi.fn().mockResolvedValue(undefined),
    t: vi.fn().mockReturnValue('text'),
    api: {
      setChatMenuButton,
    },
  } as unknown as BotContext;
}

const WELCOME_PROMO = { code: 'WELCOME_15', kind: 'percentage', value: 15, endsAt: null } as const;

function buildCommand({
  getUserByTgIdResult = null as object | null,
  promo = null as typeof WELCOME_PROMO | null,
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
    textOf: vi.fn((_ctx: BotContext, offered: typeof WELCOME_PROMO | null) =>
      offered ? 'PROMO' : '',
    ),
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

    expect(telegramCalls).toContain('sendMessage');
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

    expect(ctx.reply).toHaveBeenCalledWith('text', expect.objectContaining({ parse_mode: 'HTML' }));
    expect(ctx.reply).toHaveBeenCalledWith(
      'text',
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

    expect(ctx.reply).toHaveBeenCalledWith('text', expect.objectContaining({ parse_mode: 'HTML' }));
    expect(ctx.reply).toHaveBeenCalledWith(
      'text',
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

    expect(ctx.reply).toHaveBeenCalled();
  });

  it('still records the start when the reaction fails', async () => {
    const { command, analyticsService } = buildCommand();

    await command.handle(buildCtx('', undefined, refusedReaction));

    expect(analyticsService.trackBotStarted).toHaveBeenCalled();
  });
});

describe('StartCommand.handle — welcome promo', () => {
  const ctxWithWelcomeText = () => {
    const ctx = buildCtx();
    (ctx.t as ReturnType<typeof vi.fn>).mockReturnValue('WELCOME');
    return ctx;
  };

  it('adds the promo below the welcome message for a new user', async () => {
    const { command } = buildCommand({ promo: WELCOME_PROMO });
    const ctx = ctxWithWelcomeText();

    await command.handle(ctx);

    expect(ctx.reply).toHaveBeenCalledWith('WELCOME\n\nPROMO', expect.anything());
  });

  it('sends the plain welcome message when there is no promo', async () => {
    const { command } = buildCommand({ promo: null });
    const ctx = ctxWithWelcomeText();

    await command.handle(ctx);

    expect(ctx.reply).toHaveBeenCalledWith('WELCOME', expect.anything());
  });

  it('offers a Connect button that opens the Mini App, carrying the referral code', async () => {
    vi.stubEnv('TMA_APP_URL', 'https://tma.test');
    vi.stubEnv('REFERRAL_CODE_SECRET', 'bot-referral-secret');
    const code = generateReferralCode(1337, 'bot-referral-secret');
    const { command } = buildCommand();
    const ctx = buildCtx(`ref_${code}`);

    await command.handle(ctx);
    vi.unstubAllEnvs();

    const [, options] = (ctx.reply as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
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

  it('leaves the promo to the main screen for an existing user', async () => {
    const { command, welcomePromoService } = buildCommand({
      getUserByTgIdResult: { id: 1000 },
      promo: WELCOME_PROMO,
    });

    await command.handle(buildCtx());

    expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
  });

  it('adds a button that copies the promo code under the Connect button', async () => {
    vi.stubEnv('TMA_APP_URL', 'https://tma.test');
    const { command } = buildCommand({ promo: WELCOME_PROMO });
    const ctx = buildCtx();

    await command.handle(ctx);
    vi.unstubAllEnvs();

    const [, options] = (ctx.reply as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    expect(options.reply_markup.inline_keyboard).toEqual([
      [
        {
          text: 'text',
          web_app: { url: 'https://tma.test/?lifecycle=welcome&lifecycle_channel=bot' },
        },
      ],
      [{ text: 'text', copy_text: { text: 'WELCOME_15' } }],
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
      reply: vi.fn().mockRejectedValue(new Error('Forbidden: bot was blocked by the user')),
    } as unknown as BotContext;

    await expect(command.handle(ctx)).rejects.toThrow('Forbidden');

    expect(analyticsService.trackLifecycleMessageSent).not.toHaveBeenCalled();
  });
});

describe('StartCommand.handle — pay-first welcome', () => {
  const newcomerCtx = (telegramId: number) => {
    const ctx = buildCtx();
    Object.assign(ctx, { from: { id: telegramId, language_code: 'en', username: 'ann_smith' } });
    (ctx.t as ReturnType<typeof vi.fn>).mockImplementation((key: string) => key);
    return ctx;
  };

  const welcomeFor = async ({
    telegramId,
    percent,
    hasAccount = false,
  }: {
    telegramId: number;
    percent: string | undefined;
    hasAccount?: boolean;
  }) => {
    if (percent !== undefined) vi.stubEnv('PUBLIC_PAY_FIRST_PERCENT', percent);
    vi.stubEnv('TMA_APP_URL', 'https://tma.test');
    const built = buildCommand({
      getUserByTgIdResult: hasAccount ? { id: 1000 } : null,
      promo: WELCOME_PROMO,
    });
    const ctx = newcomerCtx(telegramId);

    await built.command.handle(ctx);
    vi.unstubAllEnvs();

    return { ...built, ctx };
  };

  it('offers a pay-first newcomer a plan instead of free days, keeping the promo', async () => {
    const { ctx } = await welcomeFor({ telegramId: 777_049, percent: '50' });

    expect(ctx.t).toHaveBeenCalledWith('setup-prompt-pay-first-text', { username: 'ann_smith' });
    expect(ctx.t).not.toHaveBeenCalledWith('setup-prompt-text', expect.anything());
    expect(ctx.reply).toHaveBeenCalledWith(
      'setup-prompt-pay-first-text\n\nPROMO',
      expect.objectContaining({ parse_mode: 'HTML' }),
    );
  });

  it('keeps the Connect and copy-promo buttons for a pay-first newcomer', async () => {
    const { ctx } = await welcomeFor({ telegramId: 777_049, percent: '50' });

    const [, options] = (ctx.reply as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    expect(options.reply_markup.inline_keyboard).toEqual([
      [
        {
          text: 'connect-button-label',
          web_app: { url: 'https://tma.test/?lifecycle=welcome&lifecycle_channel=bot' },
        },
      ],
      [{ text: 'copy-promo-button-label', copy_text: { text: 'WELCOME_15' } }],
    ]);
  });

  it('sends today’s trial welcome to a newcomer outside the pay-first group', async () => {
    const { ctx } = await welcomeFor({ telegramId: 777_050, percent: '50' });

    expect(ctx.t).toHaveBeenCalledWith('setup-prompt-text', { username: 'ann_smith' });
    expect(ctx.t).not.toHaveBeenCalledWith('setup-prompt-pay-first-text', expect.anything());
    expect(ctx.reply).toHaveBeenCalledWith('setup-prompt-text\n\nPROMO', expect.anything());
  });

  it.each([
    ['unset', undefined],
    ['invalid', 'half'],
    ['above 100', '150'],
  ])('sends today’s trial welcome when the percent is %s', async (_label, percent) => {
    const { ctx } = await welcomeFor({ telegramId: 777_000, percent });

    expect(ctx.reply).toHaveBeenCalledWith('setup-prompt-text\n\nPROMO', expect.anything());
  });

  it('shows an account holder the main menu, not a welcome, even in the pay-first group', async () => {
    const { ctx } = await welcomeFor({ telegramId: 777_049, percent: '100', hasAccount: true });

    expect(ctx.t).not.toHaveBeenCalledWith('setup-prompt-pay-first-text', expect.anything());
    expect(ctx.reply).not.toHaveBeenCalled();
  });
});
