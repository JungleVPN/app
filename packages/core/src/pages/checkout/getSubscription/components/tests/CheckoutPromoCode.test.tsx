import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PublicPromoDto } from '@workspace/types';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckoutPromoCode } from '../CheckoutPromoCode';

const { paymentsApi, copy } = vi.hoisted(() => ({
  paymentsApi: { getPromos: vi.fn() },
  copy: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? [key, ...Object.values(options)].join(' ') : key,
    i18n: { language: 'en' },
  }),
}));
vi.mock('../../../../../runtime', () => ({ usePaymentsApi: () => paymentsApi }));
vi.mock('../../../../../ui', () => ({
  Block: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  Paragraph: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('../../../../../hooks', async () => {
  const { useAsync } = await import('../../../../../hooks/ui/use-async');
  return { useAsync, useClipboard: () => ({ copy, copied: false }) };
});

const promo = (): PublicPromoDto => ({
  code: 'WELCOME',
  effect: { type: 'percentage', percent: 20 },
  duration: 'first_payment',
  durationMonths: null,
  eligibility: 'all',
  endsAt: null,
  perUserLimit: 1,
  planPeriods: null,
});

const renderBadge = (props: Parameters<typeof CheckoutPromoCode>[0] = {}) => {
  paymentsApi.getPromos.mockResolvedValue({ promos: [promo()] });
  render(<CheckoutPromoCode {...props} />);
  return screen.findByText('WELCOME');
};

describe('CheckoutPromoCode', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('offers to copy the code when nothing can apply it', async () => {
    await renderBadge();
    expect(screen.getByRole('button', { name: 'getSubscription.promo.copy' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'getSubscription.promo.apply' })).toBeNull();
  });

  it('applies the code in one press when the page can apply it', async () => {
    const onApply = vi.fn().mockResolvedValue(undefined);
    await renderBadge({ onApply });
    fireEvent.click(screen.getByRole('button', { name: 'getSubscription.promo.apply' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith('WELCOME'));
    expect(screen.queryByRole('button', { name: 'getSubscription.promo.copy' })).toBeNull();
  });

  it('shows the code as applied once it is', async () => {
    await renderBadge({ onApply: vi.fn(), appliedCode: 'WELCOME' });
    const applied = screen.getByRole('button', { name: 'getSubscription.promo.applied' });
    expect(applied.hasAttribute('disabled')).toBe(true);
  });
});
