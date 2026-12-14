import type { SubscriptionPlanDto } from '@workspace/types';
import { create } from 'zustand';

/** `idle` → nothing requested yet; the first `usePlans()` consumer starts the fetch. */
export type PlansStatus = 'idle' | 'loading' | 'loaded' | 'error';

export interface IPlansState {
  plans: SubscriptionPlanDto[];
  status: PlansStatus;
  /** Telegram Stars plans, priced in Stars; only Telegram buyers load them. */
  starsPlans: SubscriptionPlanDto[];
  starsStatus: PlansStatus;
}

export interface IPlansActions {
  actions: {
    setPlans: (plans: SubscriptionPlanDto[]) => void;
    setStatus: (status: PlansStatus) => void;
    setStarsPlans: (plans: SubscriptionPlanDto[]) => void;
    setStarsStatus: (status: PlansStatus) => void;
    getInitialState: () => IPlansState;
    resetState: () => void;
  };
}

const initialState: IPlansState = {
  plans: [],
  status: 'idle',
  starsPlans: [],
  starsStatus: 'idle',
};

/**
 * Plans are fetched once per session (on landing load) and shared from here, so
 * checkout can render pricing without a second round trip.
 */
export const usePlansStore = create<IPlansActions & IPlansState>()((set) => ({
  ...initialState,
  actions: {
    setPlans: (plans) => set({ plans, status: 'loaded' }),
    setStatus: (status) => set({ status }),
    setStarsPlans: (starsPlans) => set({ starsPlans, starsStatus: 'loaded' }),
    setStarsStatus: (starsStatus) => set({ starsStatus }),
    getInitialState: () => initialState,
    resetState: () => set({ ...initialState }),
  },
}));

export const usePlansStoreActions = () => usePlansStore((store) => store.actions);

/** Returns the array directly so the selector stays referentially stable. */
export const usePlansStoreInfo = () => usePlansStore((state) => state.plans);

export const usePlansStatus = () => usePlansStore((state) => state.status);

export const useStarsPlansStoreInfo = () => usePlansStore((state) => state.starsPlans);

export const useStarsPlansStatus = () => usePlansStore((state) => state.starsStatus);

/**
 * Looks up a plan by its `planId`, among the regular and the Stars plans;
 * `undefined` until plans load or for an unknown id.
 */
export const usePlanById = (planId: string | undefined) =>
  usePlansStore((state) =>
    planId === undefined
      ? undefined
      : (state.plans.find((plan) => plan.planId === planId) ??
        state.starsPlans.find((plan) => plan.planId === planId)),
  );

/** Whether `planId` names a Stars plan, which is what makes its checkout a Stars one. */
export const useIsStarsPlan = (planId: string | undefined) =>
  usePlansStore(
    (state) => planId !== undefined && state.starsPlans.some((plan) => plan.planId === planId),
  );
