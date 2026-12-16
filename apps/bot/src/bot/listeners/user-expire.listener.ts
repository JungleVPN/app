import * as process from 'node:process';
import { LifecycleAudience, LifecycleMessenger } from '@bot/lifecycle/lifecycle-messenger';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { WebHookEvent } from '@remna/remna.model';
import { RemnaService } from '@remna/remna.service';
import type { LifecycleMessageKey, UserDto } from '@workspace/types';
import { AnalyticsClientService } from '../../analytics/analytics-client.service';

type ExpirationPayload = {
  event: WebHookEvent;
  data: UserDto;
  timestamp: string;
  meta?: { expiration?: number | null } | null;
};

type ExpiryMessage = {
  messageKey: LifecycleMessageKey;
  textKey: string;
  emailSubjectKey?: string;
  showPromoEnd?: boolean;
  /** A pitch to pay before expiry, held back from a user whose device has never connected: the not-connected nudge speaks to them instead. */
  needsConnection?: boolean;
};

/** Hours before (negative) or after (positive) expiry, as Remnawave's `meta.expiration` gives them; `expired` is the `user.expired` event itself. */
type ExpiryOffset = number | 'expired';

/** Every trial message goes out by email too, under its own subject. */
const trialMessage = (messageKey: LifecycleMessageKey, key: string): ExpiryMessage => ({
  messageKey,
  textKey: `${key}-text`,
  emailSubjectKey: `${key}-email-subject`,
});

const TRIAL_TIMELINE: ReadonlyMap<ExpiryOffset, ExpiryMessage> = new Map<
  ExpiryOffset,
  ExpiryMessage
>([
  [-48, { ...trialMessage('trial_ends_48h', 'trial-ends-48h'), needsConnection: true }],
  [-24, { ...trialMessage('trial_ends_24h', 'trial-ends-24h'), needsConnection: true }],
  ['expired', trialMessage('access_paused', 'access-paused')],
  [24, trialMessage('winback_1d', 'winback-1d')],
  [72, { ...trialMessage('winback_3d', 'winback-3d'), showPromoEnd: true }],
  [168, trialMessage('winback_7d', 'winback-7d')],
]);

/** Only an explicit null counts: a payload without traffic data keeps today's messages. */
const neverConnected = (user: UserDto): boolean => user.userTraffic?.firstConnectedAt === null;

const RENEWAL_TIMELINE: ReadonlyMap<ExpiryOffset, ExpiryMessage> = new Map<
  ExpiryOffset,
  ExpiryMessage
>([
  [-48, { messageKey: 'renewal_48h', textKey: 'expires-in-48-hours-subscription-text' }],
  [-24, { messageKey: 'renewal_24h', textKey: 'expires-in-24-hours-subscription-text' }],
  ['expired', { messageKey: 'renewal_expired', textKey: 'expired-subscription-text' }],
  [24, { messageKey: 'renewal_expired_1d', textKey: 'expired-24-hours-ago-subscription-text' }],
  [48, { messageKey: 'renewal_expired_2d', textKey: 'expired-48-hours-ago-subscription-text' }],
]);

const TIMELINES: Record<LifecycleAudience, ReadonlyMap<ExpiryOffset, ExpiryMessage>> = {
  trial: TRIAL_TIMELINE,
  payer: RENEWAL_TIMELINE,
};

/**
 * Turns Remnawave's expiry webhooks into the trial and renewal timelines. Trial users who
 * never paid hear about the deadline two days and one day before (once a device has connected;
 * until then the not-connected nudges help them set up), at expiry and in three win-backs;
 * payers keep their renewal reminders. An offset neither timeline lists sends nothing.
 */
@Injectable()
export class UserExpireListener {
  constructor(
    private readonly remnaService: RemnaService,
    private readonly analyticsClient: AnalyticsClientService,
    private readonly messenger: LifecycleMessenger,
  ) {}

  @OnEvent('user.expired')
  async listenToUserExpiredEvent(payload: ExpirationPayload) {
    if (payload.data.id != null) {
      await this.analyticsClient.track({
        event: 'subscription_expired',
        userId: payload.data.id,
      });
    }
    await this.notify(payload.data, 'expired');
  }

  @OnEvent('user.expiration')
  async listenToUserExpirationEvent(payload: ExpirationPayload) {
    const hours = payload.meta?.expiration ?? null;
    if (hours === null) return;
    await this.notify(payload.data, hours);
  }

  private async notify(user: UserDto, offset: ExpiryOffset): Promise<void> {
    const audience = await this.messenger.audienceOf(user.id ?? null);
    const message = TIMELINES[audience].get(offset);
    if (!message) return;
    if (message.needsConnection && neverConnected(user)) return;

    await this.messenger.send({
      ...message,
      userId: user.id ?? null,
      telegramId: user.telegramId || null,
      email: user.email ?? null,
      locale: await this.localeOf(user),
      deadline: user.expireAt,
      offerPromo: audience === 'trial',
    });
  }

  private async localeOf(user: UserDto): Promise<string> {
    const stored = user.id != null ? await this.remnaService.getUserLang(user.id) : null;
    return stored || process.env.DEFAULT_LOCALE || 'ru';
  }
}
