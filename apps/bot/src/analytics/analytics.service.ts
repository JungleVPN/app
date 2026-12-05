import { Injectable } from '@nestjs/common';
import { BotStartedEvent } from '@workspace/types';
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
}
