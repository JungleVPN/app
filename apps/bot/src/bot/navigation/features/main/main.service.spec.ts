import type { BotContext } from '@bot/bot.types';
import type { WelcomePromo, WelcomePromoService } from '@bot/promo/welcome-promo.service';
import type { PaymentsService } from '@payments/payments.service';
import type { RemnaService } from '@remna/remna.service';
import type { UserDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import type { MainMenu } from './main.menu';
import { MainMenuService } from './main.service';

const HOUR = 60 * 60 * 1000;
const CREATED_AT = '2026-12-01T10:00:00.000Z';
const at = (ms: number) => new Date(new Date(CREATED_AT).getTime() + ms).toISOString();

const account = (expireAt: string): UserDto =>
  ({ id: 1000, createdAt: CREATED_AT, expireAt }) as unknown as UserDto;

const PAY_FIRST = account(CREATED_AT);
const ACTIVE_TRIAL = account('2099-01-01T00:00:00.000Z');
const LAPSED_TRIAL = account(at(3 * 24 * HOUR));

const WELCOME_PROMO: WelcomePromo = {
  code: 'WELCOME_10',
  kind: 'percentage',
  value: 10,
  endsAt: null,
};

const MENU = { keyboard: [[{ text: 'menu' }]] };

const translate = (key: string, vars?: Record<string, unknown>) =>
  vars ? `${key} ${JSON.stringify(vars)}` : key;

function setup({
  hasEverPaid = async () => false,
  promo = WELCOME_PROMO,
  username = 'ann_smith',
}: {
  hasEverPaid?: () => Promise<boolean>;
  promo?: WelcomePromo | null;
  username?: string;
} = {}) {
  const welcomePromoService = {
    promoFor: vi.fn().mockResolvedValue(promo),
  } as unknown as WelcomePromoService;
  const paymentsService = { hasEverPaid: vi.fn(hasEverPaid) } as unknown as PaymentsService;
  const service = new MainMenuService({} as RemnaService, welcomePromoService, paymentsService);
  const replyWithRichMessage = vi.fn().mockResolvedValue(undefined);
  const deleteMessage = vi.fn().mockResolvedValue(true);
  const ctx = {
    from: { id: 777_000, username },
    session: {},
    t: vi.fn(translate),
    replyWithRichMessage,
    deleteMessage,
  } as unknown as BotContext;
  const mainMenu = { build: vi.fn().mockReturnValue(MENU) } as unknown as MainMenu;
  const sent = (html: string) =>
    expect(replyWithRichMessage).toHaveBeenCalledWith({ html }, { reply_markup: MENU });
  return {
    service,
    ctx,
    mainMenu,
    replyWithRichMessage,
    deleteMessage,
    sent,
    welcomePromoService,
    paymentsService,
  };
}

const START_TEXT = `start-text ${JSON.stringify({ username: 'ann_smith' })}`;
const PROMO_TEXT = `start-promo-text ${JSON.stringify({ kind: 'percentage', value: 10, code: 'WELCOME_10' })}`;

describe('MainMenuService.init — the /start text', () => {
  it.each([
    ['an active trial', ACTIVE_TRIAL, async () => false],
    ['a trial that lapsed unpaid', LAPSED_TRIAL, async () => false],
    ['an active subscriber', ACTIVE_TRIAL, async () => true],
    ['a payer whose subscription ended', LAPSED_TRIAL, async () => true],
    ['a pay-first account that has paid', PAY_FIRST, async () => true],
  ])('greets %s with the start text alone, without the promo', async (_who, user, hasEverPaid) => {
    const { service, ctx, mainMenu, sent, welcomePromoService } = setup({ hasEverPaid });

    await service.init(ctx, mainMenu, undefined, user);

    sent(START_TEXT);
    expect(welcomePromoService.promoFor).not.toHaveBeenCalled();
  });

  it('adds the promo, with its code, for a pay-first account that has not paid', async () => {
    const { service, ctx, mainMenu, sent, welcomePromoService } = setup();

    await service.init(ctx, mainMenu, undefined, PAY_FIRST);

    expect(welcomePromoService.promoFor).toHaveBeenCalledWith({ userId: 1000 });
    sent(`${START_TEXT}${PROMO_TEXT}`);
  });

  it('tells a pay-first account when the promo stops working, if it has an end', async () => {
    const { service, ctx, mainMenu, replyWithRichMessage } = setup({
      promo: { ...WELCOME_PROMO, endsAt: new Date('2026-12-31T09:00:00.000Z') },
    });

    await service.init(ctx, mainMenu, undefined, PAY_FIRST);

    const [{ html }] = replyWithRichMessage.mock.calls[0];
    expect(html).toMatch(/<p>promo-ends-line \{"endsAt":"31\.12\.2026[^"]*"\}<\/p>$/);
    expect(html.startsWith(`${START_TEXT}${PROMO_TEXT}<p>`)).toBe(true);
  });

  it('sends the start text alone when there is no promo for the pay-first account', async () => {
    const { service, ctx, mainMenu, sent } = setup({ promo: null });

    await service.init(ctx, mainMenu, undefined, PAY_FIRST);

    sent(START_TEXT);
  });

  it('reads no payment history for an account that had a trial', async () => {
    const { service, ctx, mainMenu, paymentsService } = setup();

    await service.init(ctx, mainMenu, undefined, LAPSED_TRIAL);

    expect(paymentsService.hasEverPaid).not.toHaveBeenCalled();
  });

  it('offers no promo when the payment history cannot be read', async () => {
    const { service, ctx, mainMenu, sent } = setup({
      hasEverPaid: async () => {
        throw new Error('payments down');
      },
    });

    await service.init(ctx, mainMenu, undefined, PAY_FIRST);

    sent(START_TEXT);
  });

  it('greets a user with no usable Telegram username as a dear friend', async () => {
    const { service, ctx, mainMenu, sent } = setup({ username: '' });

    await service.init(ctx, mainMenu, undefined, ACTIVE_TRIAL);

    sent(`start-text ${JSON.stringify({ username: 'dear-friend' })}`);
  });

  it('deletes the old message first when asked, then sends a fresh one', async () => {
    const { service, ctx, mainMenu, deleteMessage, replyWithRichMessage } = setup();

    await service.init(ctx, mainMenu, true, ACTIVE_TRIAL);

    expect(deleteMessage).toHaveBeenCalled();
    expect(deleteMessage.mock.invocationCallOrder[0]).toBeLessThan(
      replyWithRichMessage.mock.invocationCallOrder[0],
    );
  });

  it('keeps the old message when not asked to delete it', async () => {
    const { service, ctx, mainMenu, deleteMessage } = setup();

    await service.init(ctx, mainMenu, undefined, ACTIVE_TRIAL);

    expect(deleteMessage).not.toHaveBeenCalled();
  });

  it('still sends the fresh message when the old one cannot be deleted', async () => {
    const { service, ctx, mainMenu, deleteMessage, sent } = setup();
    deleteMessage.mockRejectedValue(new Error('message to delete not found'));

    await service.init(ctx, mainMenu, true, ACTIVE_TRIAL);

    sent(START_TEXT);
  });

  it('sends the rich HTML without the line breaks of its translation', async () => {
    const { service, ctx, mainMenu, sent } = setup();
    (ctx.t as ReturnType<typeof vi.fn>).mockImplementation((key: string) =>
      key === 'start-text' ? '<h1>Hi</h1>\n\n<p>one<br>\ntwo</p>\n' : key,
    );

    await service.init(ctx, mainMenu, undefined, ACTIVE_TRIAL);

    sent('<h1>Hi</h1><p>one<br>two</p>');
  });
});
