import type { PromoEffect, PublicPromoDto } from '@workspace/types';
import { create } from 'zustand';

export interface AppliedPromo {
  code: string;
  effect?: PromoEffect;
}

export interface IPlansPageState {
  appliedPromo: AppliedPromo | undefined;
  /** The storefront's featured promos; `undefined` until they have been fetched. */
  featuredPromos: PublicPromoDto[] | undefined;
  /** Whether the payer has yet to buy a first subscription; `undefined` until read. */
  firstPurchase: boolean | undefined;
}

export interface IPlansPageActions {
  actions: {
    setAppliedPromo: (appliedPromo: AppliedPromo | undefined) => void;
    setFeaturedPromos: (featuredPromos: PublicPromoDto[]) => void;
    setFirstPurchase: (firstPurchase: boolean) => void;
    /** For a payment that has gone through: its promo is spent and the payer is no longer new. */
    recordSubscriptionPayment: () => void;
    /** For a payment whose outcome is not known here, so the history has to be read again. */
    forgetPaymentHistory: () => void;
    resetState: () => void;
  };
}

const initialState: IPlansPageState = {
  appliedPromo: undefined,
  featuredPromos: undefined,
  firstPurchase: undefined,
};

/**
 * What the plans page has fetched and been told, kept for the session: switching
 * tabs unmounts the page, which must not ask again or drop the applied promo.
 */
export const usePlansPageStore = create<IPlansPageActions & IPlansPageState>()((set) => ({
  ...initialState,
  actions: {
    setAppliedPromo: (appliedPromo) => set({ appliedPromo }),
    setFeaturedPromos: (featuredPromos) => set({ featuredPromos }),
    setFirstPurchase: (firstPurchase) => set({ firstPurchase }),
    recordSubscriptionPayment: () => set({ appliedPromo: undefined, firstPurchase: false }),
    forgetPaymentHistory: () => set({ firstPurchase: undefined }),
    resetState: () => set({ ...initialState }),
  },
}));
