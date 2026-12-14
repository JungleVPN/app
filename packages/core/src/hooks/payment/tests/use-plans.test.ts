import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlansStore } from '../../../stores';
import { loadPlans, loadStarsPlans, usePlans, useStarsPlans } from '../use-plans';

vi.mock('../../../env', () => ({ coreEnv: { paymentsUrl: 'https://payments.test' } }));

const plan = { months: 12 } as never;

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  usePlansStore.setState(usePlansStore.getState().actions.getInitialState());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const resolvesWith = (data: unknown) =>
  fetchMock.mockResolvedValue({ ok: true, json: async () => data });

describe('usePlans', () => {
  it('fetches the plans once and shares them through the store', async () => {
    resolvesWith([plan]);

    const { result } = renderHook(() => usePlans());

    await waitFor(() => expect(result.current).toEqual([plan]));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(usePlansStore.getState().status).toBe('loaded');
  });

  it('reuses the loaded plans instead of asking again for every consumer', async () => {
    resolvesWith([plan]);

    const { result } = renderHook(() => usePlans());
    await waitFor(() => expect(result.current).toEqual([plan]));

    renderHook(() => usePlans());

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops after a failed request instead of retrying it for as long as the page is open', async () => {
    fetchMock.mockRejectedValue(new Error('payments unreachable'));

    renderHook(() => usePlans());

    await waitFor(() => expect(usePlansStore.getState().status).toBe('error'));
    // The failure must not feed itself back into the effect: without this the
    // hook re-requests as fast as the network can fail, for every open page.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries when a later page mounts a fresh consumer after a failure', async () => {
    fetchMock.mockRejectedValue(new Error('payments unreachable'));
    const first = renderHook(() => usePlans());
    await waitFor(() => expect(usePlansStore.getState().status).toBe('error'));
    first.unmount();

    resolvesWith([plan]);
    const { result } = renderHook(() => usePlans());

    await waitFor(() => expect(result.current).toEqual([plan]));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  // A server error still has a JSON body; storing it as the plan list used to
  // mark the plans loaded and crash every page that sorts them.
  it('treats an error response as a failed request, not as plans', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ statusCode: 500, message: 'Internal server error' }),
    });

    const { result } = renderHook(() => usePlans());

    await waitFor(() => expect(usePlansStore.getState().status).toBe('error'));
    expect(result.current).toEqual([]);
  });

  it('loads the plans again when retried after a failure', async () => {
    fetchMock.mockRejectedValue(new Error('payments unreachable'));
    const { result } = renderHook(() => usePlans());
    await waitFor(() => expect(usePlansStore.getState().status).toBe('error'));

    resolvesWith([plan]);
    loadPlans();

    await waitFor(() => expect(result.current).toEqual([plan]));
    expect(usePlansStore.getState().status).toBe('loaded');
  });

  it('does not ask again while a request is already in flight', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderHook(() => usePlans());

    loadPlans();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('useStarsPlans', () => {
  it('fetches the Stars plans, kept apart from the regular ones', async () => {
    resolvesWith([plan]);

    const { result } = renderHook(() => useStarsPlans());

    await waitFor(() => expect(result.current).toEqual([plan]));
    expect(fetchMock).toHaveBeenCalledWith('https://payments.test/plans?method=stars');
    expect(usePlansStore.getState().plans).toEqual([]);
    expect(usePlansStore.getState().starsStatus).toBe('loaded');
  });

  it('does not ask again once loaded', async () => {
    resolvesWith([plan]);
    const { result } = renderHook(() => useStarsPlans());
    await waitFor(() => expect(result.current).toEqual([plan]));

    loadStarsPlans();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
