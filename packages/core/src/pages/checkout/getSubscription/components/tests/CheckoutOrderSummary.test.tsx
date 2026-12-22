import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SubscriptionPlanDto } from '@workspace/types';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckoutOrderSummary } from '../CheckoutOrderSummary';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: () => null,
}));
vi.mock('../../../../../assets/Logo.svg?react', () => ({ default: () => null }));
vi.mock('../../../../../components', () => ({
  FeaturesCard: () => null,
  Link: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));

vi.mock('../../../../../ui', () => ({
  Block: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Heading: ({ children }: { children?: ReactNode }) => <h3>{children}</h3>,
  Paragraph: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => (
    <button type='button' onClick={onClick}>
      {children}
    </button>
  ),
}));

const plan: SubscriptionPlanDto = {
  planId: 'ru-30',
  days: 30,
  countryCode: null,
  isTrial: false,
  planPricing: {
    total: '599',
    monthly: '599',
    fullTotal: null,
    discountPercent: 0,
    currencyCode: 'RUB',
  },
};

describe('CheckoutOrderSummary: promo code', () => {
  afterEach(cleanup);

  it('opens the promo entry in place of the link', () => {
    render(
      <CheckoutOrderSummary
        selectedPeriod={30}
        plan={plan}
        promoCodeSlot={<input name='code' />}
      />,
    );

    fireEvent.click(screen.getByText('getSubscription.have_promo'));

    expect(screen.getByRole('textbox')).toBeTruthy();
    expect(screen.queryByText('getSubscription.have_promo')).toBeNull();
  });

  // A link with nothing behind it just disappears when pressed.
  it('offers no promo link where there is no promo entry', () => {
    render(<CheckoutOrderSummary selectedPeriod={30} plan={plan} />);

    expect(screen.queryByText('getSubscription.have_promo')).toBeNull();
  });
});
