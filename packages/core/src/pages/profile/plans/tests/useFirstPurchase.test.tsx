import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlansPageStore } from '../../../../stores';
import { useFirstPurchase } from '../hooks/useFirstPurchase';

const { paymentsApi } = vi.hoisted(() => ({ paymentsApi: { getMyTransactions: vi.fn() } }));

vi.mock('../../../../runtime', () => ({ usePaymentsApi: () => paymentsApi }));
vi.mock('../../../../stores', () => import('../../../../stores/plans-page'));

const readOnce = async () => {
  const view = renderHook(() => useFirstPurchase());
  await waitFor(() => expect(view.result.current).not.toBeUndefined());
  view.unmount();
};

describe('useFirstPurchase', () => {
  beforeEach(() => {
    usePlansPageStore.getState().actions.resetState();
    paymentsApi.getMyTransactions.mockResolvedValue([]);
  });

  it('answers straight away, without asking again, once the history has been read', async () => {
    await readOnce();

    const { result } = renderHook(() => useFirstPurchase());

    expect(result.current).toBe(true);
    expect(paymentsApi.getMyTransactions).toHaveBeenCalledTimes(1);
  });

  it('asks again after a history that could not be read', async () => {
    paymentsApi.getMyTransactions.mockRejectedValueOnce(new Error('offline'));
    await readOnce();

    const { result } = renderHook(() => useFirstPurchase());

    await waitFor(() => expect(result.current).toBe(true));
    expect(paymentsApi.getMyTransactions).toHaveBeenCalledTimes(2);
  });

  it('keeps its answer on screen when the history is forgotten, and re-reads on the next visit', async () => {
    const first = renderHook(() => useFirstPurchase());
    await waitFor(() => expect(first.result.current).toBe(true));

    usePlansPageStore.getState().actions.forgetPaymentHistory();
    first.rerender();

    expect(first.result.current).toBe(true);
    await readOnce();
    expect(paymentsApi.getMyTransactions).toHaveBeenCalledTimes(2);
  });
});
