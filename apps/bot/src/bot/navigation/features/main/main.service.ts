import { BotContext } from '@bot/bot.types';
import { neverHadTrial } from '@bot/lifecycle/never-had-trial';
import { MainMenu } from '@bot/navigation/features/main/main.menu';
import { Base } from '@bot/navigation/menu.base';
import { WelcomePromoService } from '@bot/promo/welcome-promo.service';
import { startPromoText, toRichHtml } from '@bot/promo/welcome-promo-line';
import { isValidUsername } from '@bot/utils/utils';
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

    const username =
      (isValidUsername(ctx.from?.username) ? ctx.from?.username : undefined) ??
      ctx.t('dear-friend');

    const html = toRichHtml([
      ctx.t('start-text', { username }),
      await this.promoTextFor(ctx, rmnUser),
    ]);

    // Reply keyboards can't be attached via editMessageText (Telegram only
    // supports inline keyboards there), so this always sends a fresh message.
    if (deleteOldMsg) {
      try {
        await ctx.deleteMessage();
      } catch {}
    }

    await ctx.replyWithRichMessage({ html }, { reply_markup: mainMenu.build(ctx) });
  }

  /**
   * Only a pay-first account that has not paid yet is offered the welcome promo here. A payment
   * history that cannot be read counts as paid, as the lifecycle messages do.
   */
  private async promoTextFor(ctx: BotContext, user: UserDto): Promise<string> {
    if (!neverHadTrial(user) || !(await this.hasNeverPaid(user.id))) return '';
    const promo = await this.welcomePromoService.promoFor({ userId: user.id });
    return promo ? startPromoText({ promo, translate: (key, vars) => ctx.t(key, vars) }) : '';
  }

  private async hasNeverPaid(userId: number): Promise<boolean> {
    try {
      return !(await this.paymentsService.hasEverPaid(userId));
    } catch {
      return false;
    }
  }
}
