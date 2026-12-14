import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AdminPromoDto } from '@workspace/types';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PromoForm } from '../PromoForm';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../../ui', () => ({
  Paragraph: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));

const promo: AdminPromoDto = {
  code: 'SPRING20',
  effect: { type: 'percentage', percent: 20 },
  duration: 'forever',
  durationMonths: null,
  planPeriods: null,
  startsAt: null,
  endsAt: null,
  maxRedemptions: null,
  perUserLimit: 1,
  eligibility: 'all',
  scope: 'global',
  featured: false,
  metadata: null,
  active: true,
  redemptionCount: 0,
  userCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('PromoForm', () => {
  it('locks the code of an existing promo and submits its settings', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PromoForm promo={promo} onSubmit={onSubmit} onCancel={vi.fn()} />);

    expect((screen.getByDisplayValue('SPRING20') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('promosAdmin.save'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'SPRING20', effect: { type: 'percentage', percent: 20 } }),
      ),
    );
  });

  it('blocks submit and flags missing required fields on a new promo', async () => {
    const onSubmit = vi.fn();
    render(<PromoForm promo={null} onSubmit={onSubmit} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByText('promosAdmin.create'));

    expect((await screen.findAllByText('promosAdmin.validation.required')).length).toBeGreaterThan(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the server error when saving fails', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('Promo X already exists'));
    render(<PromoForm promo={promo} onSubmit={onSubmit} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByText('promosAdmin.save'));

    expect(await screen.findByText('Promo X already exists')).toBeTruthy();
  });
});

describe('PromoForm effect lock', () => {
  it('disables the effect fields once the promo was redeemed', () => {
    render(<PromoForm promo={{ ...promo, redemptionCount: 2 }} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect((screen.getByDisplayValue('20') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('promosAdmin.effectLocked')).toBeTruthy();
  });

  it('keeps the effect editable before any redemption', () => {
    render(<PromoForm promo={promo} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect((screen.getByDisplayValue('20') as HTMLInputElement).disabled).toBe(false);
  });
});

describe('PromoForm deactivation warning', () => {
  const toggleActiveOff = () => fireEvent.click(screen.getAllByRole('switch').at(-1)!);

  it('asks for confirmation before deactivating a redeemed promo, then saves', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PromoForm promo={{ ...promo, redemptionCount: 3 }} onSubmit={onSubmit} onCancel={vi.fn()} />);

    toggleActiveOff();
    fireEvent.click(screen.getByText('promosAdmin.save'));

    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText('promosAdmin.deactivate.confirm'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ active: false })));
  });

  it('does not ask when the promo was never redeemed', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PromoForm promo={promo} onSubmit={onSubmit} onCancel={vi.fn()} />);

    toggleActiveOff();
    fireEvent.click(screen.getByText('promosAdmin.save'));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ active: false })));
  });
});
