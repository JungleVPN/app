import type { BotContext } from '@bot/bot.types';
import type { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import type { PaymentsService } from '@payments/payments.service';
import type { RemnaService } from '@remna/remna.service';
import type { UserDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import type { MainMenu } from './main.menu';
import { MainMenuService } from './main.service';

const USER = { id: 1000, expireAt: '2099-01-01T00:00:00.000Z' } as unknown as UserDto;

const EXPIRED_USER = { id: 1000, expireAt: '2020-01-01T00:00:00.000Z' } as unknown as UserDto;

function setup(promoText: string, hasEverPaid: () => Promise<boolean> = async () => true) {
  const welcomePromoService = {
    textFor: vi.fn().mockResolvedValue(promoText),
  } as unknown as WelcomePromoService;
  const paymentsService = { hasEverPaid: vi.fn(hasEverPaid) } as unknown as PaymentsService;
  const service = new MainMenuService({} as RemnaService, welcomePromoService, paymentsService);
  const render = vi.fn().mockResolvedValue(undefined);
  Object.assign(service, { render });
  const ctx = {
    from: { id: 777_000 },
    session: {},
    t: vi.fn().mockReturnValue('MAIN'),
  } as unknown as BotContext;
  const mainMenu = { build: vi.fn().mockReturnValue({}) } as unknown as MainMenu;
  return { service, ctx, mainMenu, render, welcomePromoService, paymentsService };
}

const keysOf = (ctx: BotContext) =>
  (ctx.t as ReturnType<typeof vi.fn>).mock.calls.map(([key]) => key);

describe('MainMenuService.init — welcome promo', () => {
  it('shows the promo under the main text for a user who has not paid', async () => {
    const { service, ctx, mainMenu, render, welcomePromoService } = setup('PROMO');

    await service.init(ctx, mainMenu, undefined, USER);

    expect(welcomePromoService.textFor).toHaveBeenCalledWith(ctx, 1000);
    expect(render).toHaveBeenCalledWith(ctx, 'MAIN\n\nPROMO', expect.anything());
  });

  it('shows the default main text when there is no promo for the user', async () => {
    const { service, ctx, mainMenu, render } = setup('');

    await service.init(ctx, mainMenu, undefined, USER);

    expect(render).toHaveBeenCalledWith(ctx, 'MAIN', expect.anything());
  });
});

/**
 * An expired account that has never paid (a pay-first newcomer, or a trial that
 * lapsed unpaid) never had a subscription, so it is not told one has ended: it
 * is pointed at the Pay button instead.
 */
describe('MainMenuService.init — an expired account', () => {
  it('that has never paid gets the never-paid text, by name', async () => {
    const { service, ctx, mainMenu, paymentsService } = setup('', async () => false);

    await service.init(ctx, mainMenu, undefined, EXPIRED_USER);

    expect(paymentsService.hasEverPaid).toHaveBeenCalledWith(1000);
    expect(ctx.t).toHaveBeenCalledWith('main-never-paid-text', { username: expect.any(String) });
    expect(keysOf(ctx)).not.toContain('main-text');
  });

  it('that has paid before is told its subscription has expired, as today', async () => {
    const { service, ctx, mainMenu } = setup('', async () => true);

    await service.init(ctx, mainMenu, undefined, EXPIRED_USER);

    expect(ctx.t).toHaveBeenCalledWith('main-text', expect.objectContaining({ isExpired: 'true' }));
    expect(keysOf(ctx)).not.toContain('main-never-paid-text');
  });

  it("whose payment history cannot be read is treated as a payer, keeping today's text", async () => {
    const { service, ctx, mainMenu } = setup('', async () => {
      throw new Error('payments down');
    });

    await service.init(ctx, mainMenu, undefined, EXPIRED_USER);

    expect(ctx.t).toHaveBeenCalledWith('main-text', expect.objectContaining({ isExpired: 'true' }));
  });

  it('keeps the welcome promo under the never-paid text', async () => {
    const { service, ctx, mainMenu, render } = setup('PROMO', async () => false);

    await service.init(ctx, mainMenu, undefined, EXPIRED_USER);

    expect(render).toHaveBeenCalledWith(ctx, 'MAIN\n\nPROMO', expect.anything());
  });
});

describe('MainMenuService.init — an active account', () => {
  it("gets today's text without its payment history being read", async () => {
    const { service, ctx, mainMenu, paymentsService } = setup('', async () => false);

    await service.init(ctx, mainMenu, undefined, USER);

    expect(ctx.t).toHaveBeenCalledWith(
      'main-text',
      expect.objectContaining({ isExpired: 'false' }),
    );
    expect(paymentsService.hasEverPaid).not.toHaveBeenCalled();
  });
});

describe('MainMenuService.init — greeting', () => {
  it('greets a user with no usable Telegram username as a dear friend', async () => {
    const { service, ctx, mainMenu } = setup('', async () => false);
    (ctx.t as ReturnType<typeof vi.fn>).mockImplementation((key: string) =>
      key === 'dear-friend' ? 'FRIEND' : 'MAIN',
    );

    await service.init(ctx, mainMenu, undefined, EXPIRED_USER);

    expect(ctx.t).toHaveBeenCalledWith('main-never-paid-text', { username: 'FRIEND' });
  });
});
