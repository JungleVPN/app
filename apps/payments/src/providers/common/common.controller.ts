import { Controller, Get, Headers, Ip, Query } from '@nestjs/common';
import { type SubscriptionPlanDto } from '@workspace/types';
import { CommonService } from './common.service';

@Controller('')
export class CommonController {
  constructor(private readonly commonService: CommonService) {}

  /**
   * Plans priced for this caller. `Origin` picks the storefront (RU vs.
   * global) and the IP lets the global provider quote a local currency —
   * both read from the request, so the client sends nothing and learns
   * nothing about which provider will take the payment. `?method=stars`
   * lists the Telegram Stars plans instead, priced in Stars.
   */
  @Get('plans')
  async getPlans(
    @Ip() ip: string,
    @Headers('origin') origin?: string,
    @Query('method') method?: string,
  ): Promise<SubscriptionPlanDto[]> {
    return this.commonService.getPlans({
      origin: origin ?? null,
      clientIp: ip || null,
      ...(method === 'stars' ? { method } : {}),
    });
  }
}
