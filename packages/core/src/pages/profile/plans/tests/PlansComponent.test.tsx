import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { SubscriptionPlanDto } from '@workspace/types';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePlansStore } from '../../../../stores';
import { PlansComponent } from '../PlansComponent';

const { loadPlans, hapticImpact } = vi.hoisted(() => ({
  loadPlans: vi.fn(),
  hapticImpact: vi.fn(),
}));

vi.mock('../../../../assets/icons/telegram-star-icon.svg?react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? [key, ...Object.values(options)].join(' ') : key,
  }),
}));
vi.mock('../../../../utils/browser/haptics', () => ({ hapticImpact }));
vi.mock('../../../../hooks', () => ({ loadPlans }));
vi.mock('../../../../components', () => ({
  FeaturesCard: () => null,
  LoadError: ({ reason, onRetry }: { reason: string; onRetry: () => void }) => (
    <button type='button' data-reason={reason} onClick={onRetry}>
      retry
    </button>
  ),
}));
vi.mock('../../../checkout/getSubscription/components/CheckoutPromoCode', () => ({
  CheckoutPromoCode: () => <aside data-testid='promo-badge' />,
}));
vi.mock('../../../../ui', () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  Block: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  Paragraph: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));

const plan = (days: number, total: string, currencyCode = 'RUB'): SubscriptionPlanDto => ({
  planId: `plan-${days}`,
  days,
  countryCode: null,
  isTrial: false,
  planPricing: { total, monthly: '0', fullTotal: null, discountPercent: 0, currencyCode },
});

const roublePlans = () => [plan(365, '1440'), plan(180, '882'), plan(90, '501'), plan(30, '200')];

const renderPlanList = ({
  data = roublePlans(),
  activePeriod = 365,
  showPriceOnButton = false,
  lang = 'ru',
}: {
  data?: SubscriptionPlanDto[];
  activePeriod?: number;
  showPriceOnButton?: boolean;
  lang?: string;
} = {}) => {
  document.documentElement.lang = lang;
  usePlansStore.setState({ status: 'loaded' });
  const props = { data, onSubmit: () => {}, handleSelectionChange: () => {} };
  const view = render(
    <PlansComponent {...props} activePeriod={activePeriod} showPriceOnButton={showPriceOnButton} />,
  );
  return {
    selectPeriod: (period: number) =>
      view.rerender(
        <PlansComponent {...props} activePeriod={period} showPriceOnButton={showPriceOnButton} />,
      ),
  };
};

const planTab = (name: RegExp) => within(screen.getByRole('tab', { name }));

const renderPlans = () =>
  render(
    <PlansComponent
      data={[]}
      activePeriod={365}
      onSubmit={() => {}}
      handleSelectionChange={() => {}}
    />,
  );

describe('PlansComponent applied promo', () => {
  afterEach(cleanup);

  const renderWith = (appliedPromo?: string) => {
    const onPromoRemove = vi.fn();
    usePlansStore.setState({ status: 'loaded' });
    render(
      <PlansComponent
        data={roublePlans()}
        activePeriod={30}
        showPromoBadge
        appliedPromo={appliedPromo}
        onPromoPress={() => {}}
        onPromoRemove={onPromoRemove}
        onSubmit={() => {}}
        handleSelectionChange={() => {}}
      />,
    );
    return { onPromoRemove };
  };

  it('offers to add a promo, and shows the featured one, while none is applied', () => {
    renderWith();

    expect(screen.getByRole('button', { name: 'plans.havePromo' })).toBeTruthy();
    expect(screen.getByTestId('promo-badge')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'whopCheckout.promo_remove' })).toBeNull();
  });

  it('swaps both promo offers for the applied code, which can be discarded', () => {
    const { onPromoRemove } = renderWith('SAVE15');

    expect(screen.getByText('SAVE15')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'plans.havePromo' })).toBeNull();
    expect(screen.queryByTestId('promo-badge')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'whopCheckout.promo_remove' }));

    expect(onPromoRemove).toHaveBeenCalledTimes(1);
  });
});

describe('PlansComponent promo badge', () => {
  afterEach(cleanup);

  const renderWith = (showPromoBadge?: boolean) => {
    usePlansStore.setState({ status: 'loaded' });
    render(
      <PlansComponent
        data={roublePlans()}
        activePeriod={30}
        showPromoBadge={showPromoBadge}
        onSubmit={() => {}}
        handleSelectionChange={() => {}}
      />,
    );
  };

  it('shows the featured promo badge below the plans for a pay-first user', () => {
    renderWith(true);
    const badge = screen.getByTestId('promo-badge');
    const plans = screen.getByRole('tablist');
    expect(plans.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no promo badge for anyone else', () => {
    renderWith(false);
    expect(screen.queryByTestId('promo-badge')).toBeNull();
  });
});

describe('PlansComponent', () => {
  afterEach(() => {
    cleanup();
    usePlansStore.setState(usePlansStore.getState().actions.getInitialState());
  });

  it('shows no retry while the plans are still loading', () => {
    usePlansStore.setState({ status: 'loading' });

    renderPlans();

    expect(screen.queryByRole('button', { name: 'retry' })).toBeNull();
  });

  // Plans that failed to load used to leave an empty list on a spinner for good.
  it('offers a retry once the plans have failed to load', () => {
    usePlansStore.setState({ status: 'error' });
    renderPlans();
    expect(screen.getByRole('button', { name: 'retry' }).getAttribute('data-reason')).toBe(
      'failed_to_load_plans',
    );

    fireEvent.click(screen.getByRole('button', { name: 'retry' }));

    expect(loadPlans).toHaveBeenCalledTimes(1);
  });
});

describe('PlansComponent prices', () => {
  afterEach(() => {
    usePlansStore.setState(usePlansStore.getState().actions.getInitialState());
  });

  it('shows what each plan costs a month, in whole roubles, next to its total', () => {
    renderPlanList();

    expect(planTab(/yearlyPeriod/).getByText('120 ₽')).toBeTruthy();
    expect(planTab(/yearlyPeriod/).getByText('1 440 ₽')).toBeTruthy();
    expect(planTab(/monthsPeriod 6/).getByText('147 ₽')).toBeTruthy();
    expect(planTab(/monthsPeriod 6/).getByText('882 ₽')).toBeTruthy();
    expect(planTab(/monthsPeriod 3/).getByText('167 ₽')).toBeTruthy();
    expect(planTab(/monthsPeriod 3/).getByText('501 ₽')).toBeTruthy();
    expect(planTab(/pricing\.period/).getAllByText('200 ₽')).toHaveLength(2);
  });

  it('rounds a monthly rouble price to the nearest rouble', () => {
    renderPlanList({ data: [plan(90, '500'), plan(30, '200')] });

    expect(planTab(/monthsPeriod 3/).getByText('167 ₽')).toBeTruthy();
  });

  it('shows how much a longer plan saves against paying monthly', () => {
    renderPlanList();

    expect(planTab(/yearlyPeriod/).getByText('plans.save 960 ₽')).toBeTruthy();
    expect(planTab(/monthsPeriod 6/).getByText('plans.save 318 ₽')).toBeTruthy();
    expect(planTab(/monthsPeriod 3/).getByText('plans.save 99 ₽')).toBeTruthy();
    expect(planTab(/pricing\.period/).queryByText(/plans\.save/)).toBeNull();
  });

  it('claims no saving for a plan that is not cheaper than paying monthly', () => {
    renderPlanList({ data: [plan(90, '600'), plan(30, '200')] });

    expect(screen.queryByText(/plans\.save/)).toBeNull();
  });

  it('claims no saving when there is no monthly plan to compare with', () => {
    renderPlanList({ data: [plan(365, '1440'), plan(180, '882')] });

    expect(screen.queryByText(/plans\.save/)).toBeNull();
  });

  it('keeps the cents of a price quoted with them', () => {
    renderPlanList({ data: [plan(365, '39.99', 'EUR'), plan(30, '4.99', 'EUR')], lang: 'en-US' });

    expect(planTab(/yearlyPeriod/).getByText('€3.33')).toBeTruthy();
    expect(planTab(/yearlyPeriod/).getByText('plans.save €19.89')).toBeTruthy();
  });

  it('shows a saving smaller than one unit of the currency', () => {
    renderPlanList({ data: [plan(90, '14.50', 'EUR'), plan(30, '5.00', 'EUR')], lang: 'en-US' });

    expect(planTab(/monthsPeriod 3/).getByText('plans.save €0.50')).toBeTruthy();
  });

  it('prices Stars plans in whole Stars', () => {
    renderPlanList({ data: [plan(90, '250', 'XTR'), plan(30, '100', 'XTR')] });

    expect(planTab(/monthsPeriod 3/).getByText('83 ★')).toBeTruthy();
    expect(planTab(/monthsPeriod 3/).getByText('plans.save 50 ★')).toBeTruthy();
  });

  it('marks the 6-month plan as the popular one', () => {
    renderPlanList();

    expect(planTab(/monthsPeriod 6/).getByText('plans.popular')).toBeTruthy();
    expect(screen.getAllByText('plans.popular')).toHaveLength(1);
  });
});

describe('PlansComponent pay button', () => {
  afterEach(() => {
    usePlansStore.setState(usePlansStore.getState().actions.getInitialState());
  });

  it('names the price of the selected plan for a first purchase', () => {
    renderPlanList({ activePeriod: 30, showPriceOnButton: true });

    expect(screen.getByRole('button', { name: /^plans\.payAmount 200\s₽$/ })).toBeTruthy();
  });

  it('follows the selection to the price of the newly selected plan', () => {
    const { selectPeriod } = renderPlanList({ activePeriod: 30, showPriceOnButton: true });

    selectPeriod(180);

    expect(screen.getByRole('button', { name: /^plans\.payAmount 882\s₽$/ })).toBeTruthy();
  });

  it('keeps the plain label while a first purchase has no plans to price yet', () => {
    renderPlanList({ data: [], activePeriod: 30, showPriceOnButton: true });

    expect(screen.getByRole('button', { name: 'plans.continueButton' })).toBeTruthy();
  });

  it('keeps the plain label for a returning payer', () => {
    renderPlanList({ activePeriod: 30 });

    expect(screen.getByRole('button', { name: 'plans.continueButton' })).toBeTruthy();
  });
});

describe('PlansComponent haptics', () => {
  afterEach(cleanup);

  it.each([
    { period: '6 month', total: /882/, days: '180', style: 'medium' },
    { period: '3 month', total: /501/, days: '90', style: 'soft' },
    { period: '1 month', total: /200/, days: '30', style: 'soft' },
  ])('gives a $style haptic when the $period price is picked', ({ total, days, style }) => {
    const handleSelectionChange = vi.fn();
    usePlansStore.setState({ status: 'loaded' });
    render(
      <PlansComponent
        data={roublePlans()}
        activePeriod={365}
        onSubmit={() => {}}
        handleSelectionChange={handleSelectionChange}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: total }));

    expect(hapticImpact).toHaveBeenCalledExactlyOnceWith(style);
    expect(handleSelectionChange).toHaveBeenCalledWith(days);
  });

  it('gives a haptic when the payment method is switched', () => {
    const onPaymentMethodChange = vi.fn();
    usePlansStore.setState({ status: 'loaded' });
    render(
      <PlansComponent
        data={roublePlans()}
        activePeriod={365}
        paymentMethod='yookassa'
        onPaymentMethodChange={onPaymentMethodChange}
        onSubmit={() => {}}
        handleSelectionChange={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /methodStars/ }));

    expect(hapticImpact).toHaveBeenCalledExactlyOnceWith('medium');
    expect(onPaymentMethodChange).toHaveBeenCalledWith('stars');
  });
});

describe('PlansComponent terms consent', () => {
  afterEach(cleanup);

  const comesBefore = (first: Node, second: Node) =>
    Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('sits under the promo button and above the pay button', () => {
    usePlansStore.setState({ status: 'loaded' });
    render(
      <PlansComponent
        data={roublePlans()}
        activePeriod={30}
        showTerms
        onPromoPress={() => {}}
        onSubmit={() => {}}
        handleSelectionChange={() => {}}
      />,
    );

    const promo = screen.getByRole('button', { name: 'plans.havePromo' });
    const terms = screen.getByText(/terms.paymentConsentLead/);
    const pay = screen.getByRole('button', { name: 'plans.continueButton' });

    expect(comesBefore(promo, terms)).toBe(true);
    expect(comesBefore(terms, pay)).toBe(true);
  });

  it('gives a haptic tap on paying', () => {
    usePlansStore.setState({ status: 'loaded' });
    const onSubmit = vi.fn();
    render(
      <PlansComponent
        data={roublePlans()}
        activePeriod={30}
        onSubmit={onSubmit}
        handleSelectionChange={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'plans.continueButton' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(hapticImpact).toHaveBeenCalledWith('medium');
  });
});
