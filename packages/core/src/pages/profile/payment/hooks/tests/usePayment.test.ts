/**
 * usePayment — whether the payment page asks the payer for an email.
 */
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePayment } from '../usePayment';

const { auth } = vi.hoisted(() => ({
  auth: {
    rmnUser: null as { id: number; email: string | null } | null,
    tgUser: null as { id: number } | null,
  },
}));

vi.mock('../../../../../env', () => ({ coreEnv: { supportUrl: 'https://t.me/support' } }));
vi.mock('../../../../../stores', () => ({ useAuthStoreInfo: () => auth }));
vi.mock('../useYookassaPayment', () => ({ useYookassaPayment: () => ({}) }));
vi.mock('../useStripePayment', () => ({ useStripePayment: () => ({}) }));
vi.mock('../useTelegramStarsPayment', () => ({ useTelegramStarsPayment: () => ({}) }));
vi.mock('../usePromoValidation', () => ({
  usePromoValidation: () => ({ validatePromo: vi.fn() }),
}));

describe('usePayment', () => {
  it('does not ask a Telegram user for an email, even when the account has none', () => {
    auth.rmnUser = { id: 42, email: null };
    auth.tgUser = { id: 777 };

    const { result } = renderHook(() => usePayment(undefined));

    expect(result.current.needsEmailInput).toBe(false);
  });
});
