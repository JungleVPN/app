import { Injectable } from '@nestjs/common';
import { BotErrorEvent, BotStartedEvent, LifecycleMessageSentEvent } from '@workspace/types';
import { AnalyticsClientService } from './analytics-client.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly analyticsClient: AnalyticsClientService) {}

  trackBotStarted(event: Omit<BotStartedEvent, 'event'>): void {
    void this.analyticsClient.track({
      ...event,
      event: 'bot_started',
    });
  }

  trackBotError(event: Omit<BotErrorEvent, 'event'>): void {
    void this.analyticsClient.track({
      ...event,
      event: 'bot_error',
    });
  }

  trackLifecycleMessageSent(event: LifecycleMessageSentEvent): void {
    void this.analyticsClient.track(event);
  }
}
