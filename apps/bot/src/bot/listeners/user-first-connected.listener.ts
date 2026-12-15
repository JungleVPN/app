import { LifecycleMessenger } from '@bot/lifecycle/lifecycle-messenger';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WebHookEvent } from '@remna/remna.model';
import { UserDto } from '@workspace/types';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

type UserFirstConnectedPayload = {
  event: WebHookEvent;
  data: UserDto;
  timestamp: string;
};

/** Telegram users all belong to the RU storefront, so they are written to in Russian. */
const LOCALE = 'ru';

@Injectable()
export class UserFirstConnectedListener {
  constructor(
    private readonly analyticsClient: AnalyticsClientService,
    private readonly messenger: LifecycleMessenger,
  ) {}

  /**
   * The message is a nudge to buy, so only trial users get it: anyone with a settled
   * subscription payment, or whose payment history cannot be read, is left alone.
   */
  @OnEvent('user.first_connected')
  async listenToUserFirstConnectedEvent(payload: UserFirstConnectedPayload) {
    const user = payload.data;
    if (user.id == null) return;

    await this.analyticsClient.track({ event: 'user_first_connected', userId: user.id });

    if (!user.telegramId) return;
    if ((await this.messenger.audienceOf(user.id)) !== 'trial') return;

    await this.messenger.send({
      userId: user.id,
      telegramId: user.telegramId,
      locale: LOCALE,
      messageKey: 'first_connect',
      textKey: 'first-connect-text',
      deadline: user.expireAt,
      offerPromo: true,
    });
  }
}
