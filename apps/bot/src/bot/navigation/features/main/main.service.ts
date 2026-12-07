import { BotContext } from '@bot/bot.types';
import { MainMenu } from '@bot/navigation/features/main/main.menu';
import { Base } from '@bot/navigation/menu.base';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { isValidUsername, toDateString } from '@bot/utils/utils';
import { Injectable } from '@nestjs/common';
import { RemnaService } from '@remna/remna.service';
import { UserDto } from '@workspace/types';

@Injectable()
export class MainMenuService extends Base {
  constructor(
    readonly remnaService: RemnaService,
    private readonly welcomePromoService: WelcomePromoService,
  ) {
    super();
  }

  async init(ctx: BotContext, mainMenu: MainMenu, deleteOldMsg?: boolean, user?: UserDto | null) {
    const rmnUser = user ?? (await this.remnaService.getUserByTgId(ctx.from?.id || 0))?.[0];

    if (!rmnUser) {
      return;
    }
    ctx.session.userId = rmnUser.id;

    const isExpired = Date.now() > new Date(rmnUser.expireAt).getTime();

    const username = isValidUsername(ctx.from?.username)
      ? ctx.from?.username
      : ctx.t('dear-friend');

    const mainText = ctx.t('main-text', {
      username: username!,
      expireAt: toDateString(rmnUser.expireAt),
      isExpired: isExpired ? 'true' : 'false',
      devicesLimit: process.env.HWID_LIMIT ? parseInt(process.env.HWID_LIMIT, 10) : 5,
    });
    const promoText = await this.welcomePromoService.textFor(ctx, rmnUser.id);
    const content = [mainText, promoText].filter(Boolean).join('\n\n');

    // Reply keyboards can't be attached via editMessageText (Telegram only
    // supports inline keyboards there), so this always sends a fresh message.
    if (deleteOldMsg) {
      try {
        await ctx.deleteMessage();
      } catch {}
    }

    await this.render(ctx, content, mainMenu.build(ctx));
  }
}
