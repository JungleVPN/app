import { ACTIVE_SUBSCRIPTION_CODE, PROMO_CODE_INVALID_CODE } from '@workspace/types';
import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../../../../api';
import { checkoutErrorKey, isActiveSubscriptionError, isThrottledError } from '../checkoutErrors';

describe('isThrottledError', () => {
  it('recognises a 429 from the backend as throttling', () => {
    const error = new ApiClientError({ status: 429, message: 'Too many requests', data: null });

    expect(isThrottledError(error)).toBe(true);
  });

  it('does not mistake an unrelated error for throttling', () => {
    expect(isThrottledError(new Error('network down'))).toBe(false);
  });

  it('does not mistake a different status code for throttling', () => {
    expect(isThrottledError(new ApiClientError({ status: 400, message: 'nope', data: null }))).toBe(
      false,
    );
  });
});

describe('isActiveSubscriptionError', () => {
  it('recognises the 409 carrying the active-subscription code', () => {
    const error = new ApiClientError({
      status: 409,
      message: 'conflict',
      data: { code: ACTIVE_SUBSCRIPTION_CODE },
    });

    expect(isActiveSubscriptionError(error)).toBe(true);
  });

  it('treats an unparsed 409 body as the active-subscription case too', () => {
    // This endpoint only answers 409 for one reason today.
    const error = new ApiClientError({ status: 409, message: 'conflict', data: null });

    expect(isActiveSubscriptionError(error)).toBe(true);
  });

  it('does not mistake a 409 carrying a different code', () => {
    const error = new ApiClientError({
      status: 409,
      message: 'conflict',
      data: { code: 'something_else' },
    });

    expect(isActiveSubscriptionError(error)).toBe(false);
  });

  it('does not mistake an unrelated status code', () => {
    const error = new ApiClientError({
      status: 400,
      message: 'bad request',
      data: { code: ACTIVE_SUBSCRIPTION_CODE },
    });

    expect(isActiveSubscriptionError(error)).toBe(false);
  });

  it('does not mistake a plain error for it', () => {
    expect(isActiveSubscriptionError(new Error('boom'))).toBe(false);
  });
});

describe('checkoutErrorKey', () => {
  it('asks a throttled visitor to wait rather than retry', () => {
    const error = new ApiClientError({ status: 429, message: 'Too many requests', data: null });

    expect(checkoutErrorKey(error)).toBe('getSubscription.throttled_error');
  });

  it('points an already-subscribed payer at their existing subscription', () => {
    const error = new ApiClientError({
      status: 409,
      message: 'conflict',
      data: { code: ACTIVE_SUBSCRIPTION_CODE },
    });

    expect(checkoutErrorKey(error)).toBe('getSubscription.active_subscription_error');
  });

  it('says a promo code does not apply to the plan when no reason is given', () => {
    const error = new ApiClientError({
      status: 400,
      message: 'bad request',
      data: { code: PROMO_CODE_INVALID_CODE },
    });

    expect(checkoutErrorKey(error)).toBe('whopCheckout.errors.promo_invalid');
  });

  it.each([
    ['new_users_only', 'payment.promo.alert.notNewUser'],
    ['one_per_customer', 'payment.promo.alert.alreadyUsed'],
    ['not_eligible', 'payment.promo.alert.notEligible'],
  ])('explains a promo code refused as %s with %s', (reason, key) => {
    const error = new ApiClientError({
      status: 400,
      message: 'bad request',
      data: { code: PROMO_CODE_INVALID_CODE, reason },
    });

    expect(checkoutErrorKey(error)).toBe(key);
  });

  it('says a promo code does not apply to the plan for a reason it does not know', () => {
    const error = new ApiClientError({
      status: 400,
      message: 'bad request',
      data: { code: PROMO_CODE_INVALID_CODE, reason: 'something_new' },
    });

    expect(checkoutErrorKey(error)).toBe('whopCheckout.errors.promo_invalid');
  });

  it('falls back to the generic checkout failure for anything else', () => {
    expect(checkoutErrorKey(new Error('network down'))).toBe('getSubscription.checkout_error');
  });
});

describe('checkoutErrorKey for a promo code refused by our own checkout', () => {
  const refusal = (promoError: unknown) =>
    new ApiClientError({
      status: 400,
      message: 'no',
      data: { code: PROMO_CODE_INVALID_CODE, promoError },
    });

  it.each([
    ['not_new_user', 'payment.promo.alert.notNewUser'],
    ['not_for_plan', 'payment.promo.alert.notForPlan'],
    ['expired', 'payment.promo.alert.expired'],
  ])('says why for %s', (promoError, key) => {
    expect(checkoutErrorKey(refusal(promoError))).toBe(key);
  });

  it.each(['something_new', 'toString', 7])('falls back for the unknown reason %s', (reason) => {
    expect(checkoutErrorKey(refusal(reason))).toBe('whopCheckout.errors.promo_invalid');
  });
});
