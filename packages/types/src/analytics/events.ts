import { PaymentMethod, PaymentPurpose, PromoErrorCode } from '../payments';
import type { RemnaUserId } from '../remnawave';

export type BotStartedEvent = {
  event: 'bot_started';
  email: string | null;
  telegramId: number;
  adCode: string | null | undefined;
  isReturningUser: boolean;
};

export type BotErrorKind = 'handler_failed' | 'menu_button_failed';

/** A failure inside the Telegram bot, keyed to the user it hit so it shows up in their PostHog flow. */
export type BotErrorEvent = {
  event: 'bot_error';
  kind: BotErrorKind;
  telegramId: number | null;
  adCode?: string | null;
  reason: string;
};

export type TmaOpenedEvent = {
  event: 'tma_opened';
  telegramId: number;
  userId: RemnaUserId | null;
  email: string | null;
};

export type UserCreatedEvent = {
  event: 'user_created';
  userId: RemnaUserId;
  telegramId: number | null;
  email: string | null;
  /** Telegram signups only: true when the account was created with no trial (the pay-first experiment). */
  pay_first?: boolean;
};

export type PaymentSucceededEvent = {
  event: 'payment_succeeded';
  userId: RemnaUserId;
  provider: PaymentMethod;
  /** Omitted when the settling row could not be matched back to a session (should not normally happen). */
  purpose?: PaymentPurpose;
  selectedPeriod: number;
  isFirstPayment?: boolean;
  isAutoPayment: boolean;
  /** How the payer paid: `card`, `apple_pay`, `google_pay`, …; omitted when the provider does not say. */
  paymentMethodType?: string;
  /** Omitted when the provider settlement carries no reliable amount (e.g. a Stripe invoice with no resolvable total). */
  amount?: string;
  currency?: string;
};

/** Fired when a charge (subscription or extra device) is refunded, in full or in part. */
export type PaymentRefundedEvent = {
  event: 'payment_refunded';
  userId: RemnaUserId;
  provider: PaymentMethod;
  isPartial: boolean;
  amount?: string;
  currency?: string;
};

export type PaymentFailedEvent = {
  event: 'payment_failed';
  userId: RemnaUserId;
  provider: 'yookassa' | 'stripe' | 'paddle' | 'whop';
  paymentId: string;
  reason: string;
};

export type PaymentErrorKind =
  | 'subscription_not_extended'
  | 'subscription_extension_failed'
  | 'duplicate_payment'
  | 'double_charge'
  | 'webhook_failed'
  | 'payment_stuck_processing'
  | 'payment_method_save_failed'
  | 'refund_unattributed'
  | 'ad_conversion_failed';

/**
 * An operational failure in a provider's payment pipeline, reported so it can
 * be alerted on in PostHog. `userId` is null when the failure happened before
 * the payer could be resolved — `paymentId` then keys the report.
 */
export type PaymentErrorEvent = {
  event: 'payment_error';
  kind: PaymentErrorKind;
  provider: 'yookassa' | 'whop';
  userId: RemnaUserId | null;
  paymentId: string | null;
  webhookEvent?: string;
  reason: string;
};

export type PaymentMethodSavedEvent = {
  event: 'payment_method_saved';
  userId: RemnaUserId;
  provider: 'yookassa' | 'stripe' | 'paddle' | 'whop';
  paymentId: string;
  methodType: string;
};

export type AutopaymentInitiatedEvent = {
  event: 'autopayment_initiated';
  userId: RemnaUserId;
  provider: 'yookassa' | 'stripe';
};

export type AutopaymentFailedEvent = {
  event: 'autopayment_failed';
  userId: RemnaUserId;
  provider: 'yookassa' | 'stripe';
  reason: string;
};

export type PromoCodeAppliedEvent = {
  event: 'promo_code_applied';
  userId: RemnaUserId;
  code: string;
  provider: PaymentMethod;
};

export type ReferralRewardGrantedEvent = {
  event: 'referral_reward_granted';
  invitedUserId: RemnaUserId;
  inviterUserId: RemnaUserId;
};

/** Fired once a new user's inviterId is recorded — before any reward is granted. */
export type ReferralLinkedEvent = {
  event: 'referral_linked';
  invitedUserId: RemnaUserId;
  inviterUserId: RemnaUserId;
};

/** Fired when a promo code fails checkout-time validation (not a fulfillment-time rejection). */
export type PromoCodeRejectedEvent = {
  event: 'promo_code_rejected';
  userId: RemnaUserId;
  code: string;
  reason: PromoErrorCode;
};

export type ExpiryReminderSentEvent = {
  event: 'expiry_reminder_sent';
  userId: RemnaUserId;
  hoursRemaining: 48 | 24;
};

export type SubscriptionExpiredEvent = {
  event: 'subscription_expired';
  userId: RemnaUserId;
};

/** Fired the first time a user's device actually connects to a node (Remnawave `user.first_connected`). */
export type UserFirstConnectedEvent = {
  event: 'user_first_connected';
  userId: RemnaUserId;
};

/**
 * Which lifecycle message was delivered. Trial users whose device has not connected get the
 * `not_connected_*` setup help and `trial_ends_24h_not_connected`; once connected, the
 * `trial_ends_*` pitches. Both then get `access_paused` and the `winback_*` messages. Users who
 * have paid before get the `renewal_*` reminders instead. A pay-first account, created already
 * expired, gets `pay_first_1h` and `pay_first_24h` until it pays. Data sent before 2026-12 also holds
 * the retired `not_connected_48h`, `winback_7d`, `renewal_48h` and `renewal_expired_2d`.
 */
export const LIFECYCLE_MESSAGE_KEYS = [
  'welcome',
  'first_connect',
  'not_connected_1h',
  'not_connected_24h',
  'trial_ends_48h',
  'trial_ends_24h',
  'trial_ends_24h_not_connected',
  'access_paused',
  'winback_1d',
  'winback_3d',
  'renewal_24h',
  'renewal_expired',
  'renewal_expired_1d',
  'pay_first_1h',
  'pay_first_24h',
] as const;

export type LifecycleMessageKey = (typeof LIFECYCLE_MESSAGE_KEYS)[number];

export const LIFECYCLE_MESSAGE_CHANNELS = ['bot', 'email'] as const;

export type LifecycleMessageChannel = (typeof LIFECYCLE_MESSAGE_CHANNELS)[number];

/**
 * A lifecycle message (onboarding, conversion nudge) the bot or email delivered to a user.
 * Keyed by Telegram id only when no Remnawave account exists yet, as for the welcome message.
 */
export type LifecycleMessageSentEvent = {
  event: 'lifecycle_message_sent';
  message_key: LifecycleMessageKey;
  channel: LifecycleMessageChannel;
} & ({ userId: RemnaUserId } | { telegramId: number });

export type AnalyticsEvent =
  | BotStartedEvent
  | BotErrorEvent
  | TmaOpenedEvent
  | UserCreatedEvent
  | PaymentSucceededEvent
  | PaymentFailedEvent
  | PaymentRefundedEvent
  | PaymentErrorEvent
  | PaymentMethodSavedEvent
  | AutopaymentInitiatedEvent
  | AutopaymentFailedEvent
  | PromoCodeAppliedEvent
  | PromoCodeRejectedEvent
  | ReferralLinkedEvent
  | ReferralRewardGrantedEvent
  | ExpiryReminderSentEvent
  | SubscriptionExpiredEvent
  | UserFirstConnectedEvent
  | LifecycleMessageSentEvent;
