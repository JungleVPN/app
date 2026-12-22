import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PromoCodeField } from '../PromoCodeField';

const { hapticSuccess } = vi.hoisted(() => ({ hapticSuccess: vi.fn() }));

vi.mock('../../../../../utils/browser/haptics', () => ({ hapticSuccess }));
vi.mock('../../../../../ui', () => ({
  Paragraph: ({ children, ...props }: { children: ReactNode; role?: string }) => (
    <p {...props}>{children}</p>
  ),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const applyCode = (check: (code: string) => Promise<{ code: string }>) => {
  const onApplyChange = vi.fn();
  render(
    <PromoCodeField
      check={check}
      applied={null}
      promoRejected={false}
      onApplyChange={onApplyChange}
    />,
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'PROMO' } });
  fireEvent.click(screen.getByRole('button', { name: 'whopCheckout.promo_apply' }));
  return { onApplyChange };
};

describe('PromoCodeField haptics', () => {
  afterEach(cleanup);

  it('gives a success haptic when the code is applied', async () => {
    const { onApplyChange } = applyCode(async (code) => ({ code }));

    await vi.waitFor(() => expect(onApplyChange).toHaveBeenCalledWith({ code: 'PROMO' }));
    expect(hapticSuccess).toHaveBeenCalledOnce();
  });

  it('stays still when the code is refused', async () => {
    applyCode(() => Promise.reject(new Error('refused')));

    await screen.findByRole('alert');
    expect(hapticSuccess).not.toHaveBeenCalled();
  });
});
