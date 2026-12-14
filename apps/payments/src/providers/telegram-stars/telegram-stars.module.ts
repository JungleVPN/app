import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsClientModule } from '@payments/analytics/analytics-client.module';
import { PaymentsUtils } from '@payments/utils/utils';
import { TelegramStarsPayment } from '@workspace/database';
import { PlanModule } from '../../catalog/plan.module';
import { PaymentStatusModule } from '../../payment-status/payment-status.module';
import { PromoModule } from '../../promo/promo.module';
import { TelegramStarsController } from './telegram-stars.controller';
import { TelegramStarsService } from './telegram-stars.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TelegramStarsPayment]),
    PaymentStatusModule,
    PromoModule,
    AnalyticsClientModule,
    PlanModule,
  ],
  controllers: [TelegramStarsController],
  providers: [TelegramStarsService, PaymentsUtils],
  exports: [TelegramStarsService],
})
export class TelegramStarsModule {}
