import { apiRoutes, SubscriptionPlanDto } from '@workspace/types';
import { useEffect } from 'react';
import { coreEnv } from '../../env';
import { usePlansStore } from '../../stores';

/**
 * Fetches the plans into the shared store, unless they are loaded or already
 * on their way. Also what a "Retry" after a failed load calls.
 */
export function loadPlans(): void {
  const { status, actions } = usePlansStore.getState();
  if (status === 'loading' || status === 'loaded') return;

  actions.setStatus('loading');
  fetchPlans(`${coreEnv.paymentsUrl}${apiRoutes.payments.plans}`)
    .then(actions.setPlans)
    .catch(() => actions.setStatus('error'));
}

/** Like `loadPlans`, for the plans bought with Telegram Stars. */
export function loadStarsPlans(): void {
  const { starsStatus, actions } = usePlansStore.getState();
  if (starsStatus === 'loading' || starsStatus === 'loaded') return;

  actions.setStarsStatus('loading');
  fetchPlans(`${coreEnv.paymentsUrl}${apiRoutes.payments.plans}?method=stars`)
    .then(actions.setStarsPlans)
    .catch(() => actions.setStarsStatus('error'));
}

async function fetchPlans(url: string): Promise<SubscriptionPlanDto[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Plans request failed (${response.status})`);
  return response.json();
}

/**
 * Reads the shared plans from the global store, starting the fetch on first use.
 * Safe to call from several components: concurrent callers share one request,
 * and the result is reused for the rest of the session.
 */
export const usePlans = () => {
  const plans = usePlansStore((state) => state.plans);

  useEffect(() => {
    loadPlans();
  }, []);

  return plans;
};

/** The Stars plans from the shared store, fetched on first use like `usePlans`. */
export const useStarsPlans = () => {
  const plans = usePlansStore((state) => state.starsPlans);

  useEffect(() => {
    loadStarsPlans();
  }, []);

  return plans;
};
