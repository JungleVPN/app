import { beforeEach, describe, expect, it } from 'vitest';
import { usePlansPageStore } from '../plans-page';

const store = () => usePlansPageStore.getState();

describe('plans page store', () => {
  beforeEach(() => {
    store().actions.resetState();
  });

  it('drops the spent promo and counts the payer as returning once a payment is recorded', () => {
    store().actions.setAppliedPromo({ code: 'SAVE15' });
    store().actions.setFirstPurchase(true);

    store().actions.recordSubscriptionPayment();

    expect(store().appliedPromo).toBeUndefined();
    expect(store().firstPurchase).toBe(false);
  });
});
