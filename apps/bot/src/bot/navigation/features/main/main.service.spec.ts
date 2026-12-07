import type { BotContext } from '@bot/bot.types';
import type { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import type { RemnaService } from '@remna/remna.service';
import type { UserDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import type { MainMenu } from './main.menu';
import { MainMenuService } from './main.service';

const USER = { id: 1000, expireAt: '2099-01-01T00:00:00.000Z' } as unknown as UserDto;

function setup(promoText: string) {
  const welcomePromoService = {
    textFor: vi.fn().mockResolvedValue(promoText),
  } as unknown as WelcomePromoService;
  const service = new MainMenuService({} as RemnaService, welcomePromoService);
  const render = vi.fn().mockResolvedValue(undefined);
  Object.assign(service, { render });
  const ctx = {
    from: { id: 777_000 },
    session: {},
    t: vi.fn().mockReturnValue('MAIN'),
  } as unknown as BotContext;
  const mainMenu = { build: vi.fn().mockReturnValue({}) } as unknown as MainMenu;
  return { service, ctx, mainMenu, render, welcomePromoService };
}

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
