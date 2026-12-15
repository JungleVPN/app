import type { AdminPaymentDto } from '@workspace/types';
import { useEffect, useState } from 'react';
import { usePaymentsApi } from '../../../../runtime';

/**
 * Whether the signed-in user is about to buy their first subscription:
 * `undefined` while their payment history loads, `null` when it could not be
 * read.
 */
export type FirstPurchase = boolean | null | undefined;

const isSettledSubscription = (payment: AdminPaymentDto) =>
  payment.purpose === 'subscription' && payment.paidAt !== null;

/**
 * Reads the user's own payment history and answers whether they have never
 * paid for a subscription, by the same rule the payments service's
 * `hasEverPaid` uses: a subscription payment with a `paidAt`.
 */
export function useFirstPurchase(): FirstPurchase {
  const paymentsApi = usePaymentsApi();
  const [firstPurchase, setFirstPurchase] = useState<FirstPurchase>(undefined);

  useEffect(() => {
    paymentsApi
      .getMyTransactions()
      .then((payments) => setFirstPurchase(!payments.some(isSettledSubscription)))
      .catch(() => setFirstPurchase(null));
  }, [paymentsApi]);

  return firstPurchase;
}
