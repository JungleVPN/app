import { BotContext } from '@bot/bot.types';
import { toDateString } from '@bot/utils/utils';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentsService } from '@payments/payments.service';
import type { PromoEffect } from '@workspace/types';

export type WelcomePromo = {
  code: string;
  kind: 'percentage' | 'bonus_months';
  value: number;
  endsAt: Date | null;
};

@Injectable()
export class WelcomePromoService {
  private readonly logger = new Logger(WelcomePromoService.name);

  constructor(private readonly paymentsService: PaymentsService) {}

  async promoFor({ userId }: { userId?: number } = {}): Promise<WelcomePromo | null> {
    try {
      const promo = await this.paymentsService.getWelcomePromo(
        userId === undefined ? {} : { userId },
      );
      if (!promo) return null;
      const reward = rewardOf(promo.effect);
      if (!reward) return null;

      return { ...reward, code: promo.code, endsAt: promo.endsAt ? new Date(promo.endsAt) : null };
    } catch (error) {
      this.logger.warn(
        `Welcome promo unavailable: ${error instanceof Error ? error.message : error}`,
      );
      return null;
    }
  }

  async textFor(ctx: BotContext, userId?: number): Promise<string> {
    return this.textOf(ctx, await this.promoFor(userId === undefined ? {} : { userId }));
  }

  textOf(ctx: BotContext, promo: WelcomePromo | null): string {
    if (!promo) return '';

    return ctx.t('welcome-promo-text', {
      kind: promo.kind,
      value: promo.value,
      code: promo.code,
      hasEnd: promo.endsAt ? 'true' : 'false',
      endsAt: promo.endsAt ? toDateString(promo.endsAt) : '',
    });
  }
}

const rewardOf = (effect: PromoEffect): { kind: WelcomePromo['kind']; value: number } | null => {
  if (effect.type === 'percentage') return { kind: 'percentage', value: effect.percent };
  if (effect.type === 'bonus_months') return { kind: 'bonus_months', value: effect.days };
  return null;
};
