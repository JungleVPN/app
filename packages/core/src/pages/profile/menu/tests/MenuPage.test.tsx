import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import MenuPage from '../MenuPage';

const { navigate, isAdminUser } = vi.hoisted(() => ({
  navigate: vi.fn(),
  isAdminUser: vi.fn<() => boolean>(),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../env', () => ({ coreEnv: { menuStickerFileId: null }, getTelegramStickerUrl: () => null }));
vi.mock('../../../../hooks', () => ({ useNavigation: () => navigate }));
vi.mock('../../../../runtime', () => ({
  useAppRoutes: () => ({
    profileTransactionsPath: '/t',
    profileReferralsPath: '/r',
    profilePromosPath: '/profile/promos',
    affiliatesPath: '/a',
  }),
}));
vi.mock('../../../../stores', () => ({ useAuthStoreInfo: () => ({ tgUser: null, authUser: null }) }));
vi.mock('../../../../ui', () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  Block: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TgsSticker: () => null,
}));
vi.mock('../../../../utils', () => ({ isAdminUser }));

describe('MenuPage promo codes entry', () => {
  it('is hidden from regular users', () => {
    isAdminUser.mockReturnValue(false);
    render(<MenuPage />);
    expect(screen.queryByText('menu.promos')).toBeNull();
  });

  it('opens the promo admin for admins', () => {
    isAdminUser.mockReturnValue(true);
    render(<MenuPage />);
    fireEvent.click(screen.getByText('menu.promos'));
    expect(navigate).toHaveBeenCalledWith('/profile/promos');
  });
});
