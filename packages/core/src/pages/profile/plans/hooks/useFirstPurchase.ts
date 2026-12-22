import type { AdminPaymentDto } from '@workspace/types';
import { useEffect, useState } from 'react';
import { usePaymentsApi } from '../../../../runtime';
import { usePlansPageStore } from '../../../../stores';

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
 * `hasEverPaid` uses: a subscription payment with a `paidAt`. An answer is kept
 * for the session; a history that could not be read is asked for again.
 */
export function useFirstPurchase(): FirstPurchase {
  const paymentsApi = usePaymentsApi();
  // Read once, not subscribed: forgetting the history mid-checkout must not
  // blank the page that is paying.
  const [firstPurchase, setFirstPurchase] = useState<FirstPurchase>(
    () => usePlansPageStore.getState().firstPurchase,
  );

  useEffect(() => {
    if (usePlansPageStore.getState().firstPurchase !== undefined) return;
    paymentsApi
      .getMyTransactions()
      .then((payments) => {
        const answer = !payments.some(isSettledSubscription);
        usePlansPageStore.getState().actions.setFirstPurchase(answer);
        setFirstPurchase(answer);
      })
      .catch(() => setFirstPurchase(null));
  }, [paymentsApi]);

  return firstPurchase;
}
