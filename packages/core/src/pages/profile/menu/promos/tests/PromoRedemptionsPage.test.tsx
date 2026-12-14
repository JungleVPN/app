import { render, screen } from '@testing-library/react';
import type { AdminPromoDto } from '@workspace/types';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import PromoRedemptionsPage from '../PromoRedemptionsPage';

const { promos } = vi.hoisted(() => ({ promos: [] as AdminPromoDto[] }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../../hooks', () => ({ useBackButton: () => undefined, useNavigation: () => vi.fn() }));
vi.mock('../../../../../stores', () => ({
  useAuthStoreInfo: () => ({ tgUser: null, authUser: null }),
  useNavbarStore: () => ({ setNavbarVisible: vi.fn() }),
}));
vi.mock('../../../../../utils', () => ({ isAdminUser: () => true }));
vi.mock('../../../../../ui', () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  Block: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Paragraph: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('../usePromosAdmin', () => ({
  usePromosAdmin: () => ({ promos, isLoading: false, loadError: null }),
}));

const makePromo = (code: string, userCount: number, redemptionCount = userCount * 2) =>
  ({ code, userCount, redemptionCount }) as AdminPromoDto;

describe('PromoRedemptionsPage', () => {
  it('lists every promo with the number of users who used it, most used first', () => {
    promos.splice(0, promos.length, makePromo('SMALL', 1), makePromo('BIG', 12));
    render(<PromoRedemptionsPage />);

    const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toEqual(['BIG12', 'SMALL1']);
  });
});
