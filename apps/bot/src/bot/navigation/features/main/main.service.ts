import { BotContext } from '@bot/bot.types';
import { MainMenu } from '@bot/navigation/features/main/main.menu';
import { Base } from '@bot/navigation/menu.base';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { isValidUsername, toDateString } from '@bot/utils/utils';
import { Injectable } from '@nestjs/common';
import { PaymentsService } from '@payments/payments.service';
import { RemnaService } from '@remna/remna.service';
import { UserDto } from '@workspace/types';

@Injectable()
export class MainMenuService extends Base {
  constructor(
    readonly remnaService: RemnaService,
    private readonly welcomePromoService: WelcomePromoService,
    private readonly paymentsService: PaymentsService,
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

    const username =
      (isValidUsername(ctx.from?.username) ? ctx.from?.username : undefined) ??
      ctx.t('dear-friend');

    const mainText =
      isExpired && (await this.hasNeverPaid(rmnUser.id))
        ? ctx.t('main-never-paid-text', { username })
        : ctx.t('main-text', {
            username,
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

  /**
   * An expired account that never paid never had a subscription to lose, so it is not told one
   * has ended. A history that cannot be read counts as paid, keeping today's text, as the
   * lifecycle messages do rather than risk misreading a customer.
   */
  private async hasNeverPaid(userId: number): Promise<boolean> {
    try {
      return !(await this.paymentsService.hasEverPaid(userId));
    } catch {
      return false;
    }
  }
}
