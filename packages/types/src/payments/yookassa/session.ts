import type { AdClickAttribution } from '../../attribution';
import type { RemnaUserId } from '../../remnawave';
import { PaymentPurpose } from '../common';
import type { PromoEffect } from '../promo';
import type { Payments } from './payment';

/**
 * Response from GET /payments/yookassa/public-payment-status/:id. The payer
 * returns from YooKassa whether they paid or cancelled, so the checkout reads
 * the outcome here, and whether a succeeded payment is the payer's first
 * subscription — only a first is reported to Google Ads.
 */
export interface YookassaPublicPaymentStatusDto {
  id: string;
  status: Payments.PaymentStatus;
  firstPayment: boolean;
}

/** Response from create-session endpoints (both providers) */
export interface PaymentSession {
  id: string;
  url: string;
}

/**
 * Body for POST /payments/yookassa/create-session.
 * Extends the native YooKassa request with our own fields stored server-side;
 * metadata is intentionally omitted — context is persisted in the DB record.
 * `amount` is optional because the server prices the payment from
 * `planId` and ignores anything the caller sends.
 */
export interface CreateYookassaSessionDto
  extends Omit<Payments.CreatePaymentRequest, 'capture' | 'amount'>,
    AdClickAttribution {
  amount?: Payments.CreatePaymentRequest['amount'];
  userId: RemnaUserId | null;
  /**
   * Payer's email, when the account has one. A Telegram user may never have
   * given one: their payment is tied to the account by `userId` alone.
   */
  email?: string;
  /** Referring user id captured from a `?ref=` link, when present. */
  inviterId?: number;
  /** Telegram user id of the payer — stored on the DB record for admin lookups. */
  telegramId?: number | null;
  /** What this payment is for. Defaults to 'subscription'. */
  purpose?: PaymentPurpose;
  /** Optional promo code entered by the user; validated server-side. */
  promoCode?: string | null;
  /** Subscription status from remnawave, when known — used to validate the promo. */
  userStatus?: string;
  /** The `planId` from `/plans`. Required for a subscription; ignored for 'extra_device'. */
  planId?: string;
}

/**
 * Body for POST /payments/yookassa/public-create-session — the anonymous RU
 * checkout. The payer has no credential, so the account is resolved from the
 * email server-side and everything else the authenticated route accepts
 * (userId, telegramId, saved-method opt-out) is deliberately absent.
 */
export interface CreatePublicYookassaSessionDto extends AdClickAttribution {
  /** Payer's email. The account is found-or-created from it server-side. */
  email: string;
  /** The `planId` from `/plans`. */
  planId: string;
  /** Where YooKassa returns the payer once they are done paying. */
  returnUrl: string;
  /** Tolt affiliate referral id (`window.tolt_referral`), when present. */
  toltReferralId?: string | null;
  /** Referring user id captured from a `?ref=` link, when present. */
  inviterId?: number;
  /** Promo code the payer applied; validated server-side. */
  promoCode?: string;
}

/**
 * Body for POST /payments/yookassa/public-promo-code: whether `promoCode` works
 * for this payer and plan, before they pay.
 */
export interface CheckYookassaPromoCodeDto {
  email: string;
  planId: string;
  promoCode: string;
}

/** A promo code that works on the plan being bought, and what it does. */
export interface YookassaPromoCodeDto {
  code: string;
  effect: PromoEffect;
}
