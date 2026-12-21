import * as process from 'node:process';
import { LifecycleAudience, LifecycleMessenger } from '@bot/lifecycle/lifecycle-messenger';
import { neverHadTrial } from '@bot/lifecycle/never-had-trial';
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
  /** A pitch to pay, held back from a user whose device has never connected: the not-connected nudge speaks to them that day instead. */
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
  ['expired', trialMessage('access_paused', 'access-paused')],
  [24, trialMessage('winback_1d', 'winback-1d')],
  [72, trialMessage('winback_3d', 'winback-3d')],
]);

/** Only an explicit null counts: a payload without traffic data keeps today's messages. */
const neverConnected = (user: UserDto): boolean => user.userTraffic?.firstConnectedAt === null;

const RENEWAL_TIMELINE: ReadonlyMap<ExpiryOffset, ExpiryMessage> = new Map<
  ExpiryOffset,
  ExpiryMessage
>([
  ['expired', { messageKey: 'renewal_expired', textKey: 'expired-subscription-text' }],
  [24, { messageKey: 'renewal_expired_1d', textKey: 'expired-24-hours-ago-subscription-text' }],
]);

const PAY_FIRST_TIMELINE: ReadonlyMap<ExpiryOffset, ExpiryMessage> = new Map<
  ExpiryOffset,
  ExpiryMessage
>([
  [1, { messageKey: 'pay_first_1h', textKey: 'pay-first-1h-text' }],
  [24, { messageKey: 'pay_first_24h', textKey: 'pay-first-24h-text' }],
]);

const TIMELINES: Record<LifecycleAudience, ReadonlyMap<ExpiryOffset, ExpiryMessage>> = {
  trial: TRIAL_TIMELINE,
  payer: RENEWAL_TIMELINE,
};

/**
 * Turns Remnawave's expiry webhooks into the trial, renewal and pay-first timelines, for the
 * panel's EXPIRATION_NOTIFICATIONS of [-48, -24, 1, 24, 72]. Of the hours before expiry only -48 reaches
 * the bot, and only when payments finds no saved card; -24 comes through payments as
 * `notify.payment.no_active_method` and is answered by PaymentStatusListener.
 *
 * A trial user who never paid hears two days before (only once a device has connected: until
 * then the not-connected nudge speaks to them that day), at expiry, and a day and three days
 * after. A payer hears at expiry and a day after; their two-days-before reminder is the
 * payments email. An account created already expired (pay-first) never had a trial: until it
 * pays it hears none of the trial timeline, only a reminder to pay, with the promo, an hour and
 * a day after it was created. An offset its timeline does not list sends nothing.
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
    if (payload.data.id != null && !neverHadTrial(payload.data)) {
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
    console.log(audience);
    const timeline =
      audience === 'trial' && neverHadTrial(user) ? PAY_FIRST_TIMELINE : TIMELINES[audience];
    const message = timeline.get(offset);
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
