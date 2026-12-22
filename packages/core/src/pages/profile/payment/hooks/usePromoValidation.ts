import type { PromoEffect } from '@workspace/types';
import { useCallback } from 'react';
import { usePaymentsApi } from '../../../../runtime';
import { useAlertStore, useAuthStoreInfo } from '../../../../stores';
import { PROMO_ERROR_KEYS } from '../../../checkout/getSubscription/utils/promoErrorKeys';

const FALLBACK_KEY = 'payment.promo.alert.invalid';

/** The outcome of checking a promo code: whether it can be used, and what it does when it can. */
export type PromoCheck = { valid: false } | { valid: true; effect?: PromoEffect };

const INVALID: PromoCheck = { valid: false };

/**
 * Validates a promo code against the backend and drives the promo alert store.
 *
 * Keeps the alert connected to the single server-side validation flow (reused
 * via /promo/validate) without duplicating the messages: the server returns a
 * stable `code`, the client maps it to a localized key.
 */
export function usePromoValidation() {
  const { rmnUser } = useAuthStoreInfo();
  const paymentsApi = usePaymentsApi();
  const { show: showAlert, clear: clearAlert } = useAlertStore();

  /** Valid (with the code's effect) when the code is empty or usable; invalid (and shows an alert) otherwise. */
  const checkPromo = useCallback(
    async (promoCode: string): Promise<PromoCheck> => {
      const code = promoCode.trim();
      if (!code) {
        clearAlert();
        return { valid: true };
      }
      if (!rmnUser) return INVALID;

      try {
        const result = await paymentsApi.validatePromo({
          code,
          userId: rmnUser.id,
          userStatus: rmnUser.status,
        });

        if (result.valid) {
          clearAlert();
          return { valid: true, effect: result.effect };
        }

        console.debug('[promo] validate response:', result);
        showAlert(result.code ? PROMO_ERROR_KEYS[result.code] : FALLBACK_KEY);
        return INVALID;
      } catch (err) {
        console.debug('[promo] validate threw:', err);
        showAlert(FALLBACK_KEY);
        return INVALID;
      }
    },
    [rmnUser, paymentsApi, showAlert, clearAlert],
  );

  /** Returns true when the code is empty or valid; false (and shows an alert) otherwise. */
  const validatePromo = useCallback(
    async (promoCode: string): Promise<boolean> => (await checkPromo(promoCode)).valid,
    [checkPromo],
  );

  return { validatePromo, checkPromo };
}
