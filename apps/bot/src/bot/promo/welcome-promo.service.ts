import { BotContext } from '@bot/bot.types';
import { toDateString } from '@bot/utils/utils';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentsService } from '@payments/payments.service';
import type { PromoEffect } from '@workspace/types';

@Injectable()
export class WelcomePromoService {
  private readonly logger = new Logger(WelcomePromoService.name);

  constructor(private readonly paymentsService: PaymentsService) {}

  async textFor(ctx: BotContext, userId?: number): Promise<string> {
    try {
      const promo = await this.paymentsService.getWelcomePromo(
        userId === undefined ? {} : { userId },
      );
      if (!promo) return '';
      const reward = rewardOf(promo.effect);
      if (!reward) return '';

      return ctx.t('welcome-promo-text', {
        ...reward,
        code: promo.code,
        hasEnd: promo.endsAt ? 'true' : 'false',
        endsAt: promo.endsAt ? toDateString(promo.endsAt) : '',
      });
    } catch (error) {
      this.logger.warn(
        `Welcome promo unavailable: ${error instanceof Error ? error.message : error}`,
      );
      return '';
    }
  }
}

const rewardOf = (effect: PromoEffect) => {
  if (effect.type === 'percentage') return { kind: 'percentage', value: effect.percent };
  if (effect.type === 'bonus_months') return { kind: 'bonus_months', value: effect.days };
  return null;
};
