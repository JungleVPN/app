import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import ReferralsPage from '../ReferralsPage';

const { getMyReferralCode } = vi.hoisted(() => ({
  getMyReferralCode: vi.fn<() => Promise<string | null>>(),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@heroui/react', () => ({
  Button: ({ children, isDisabled }: { children: ReactNode; isDisabled?: boolean }) => (
    <button type='button' disabled={isDisabled}>
      {children}
    </button>
  ),
}));
vi.mock('../../../../../api', () => ({ useRemnawaveApi: () => ({ getMyReferralCode }) }));
vi.mock('../../../../../components', () => ({
  Step: ({ children, title }: { children?: ReactNode; title: string }) => (
    <section aria-label={title}>{children}</section>
  ),
}));
vi.mock('../../../../../env', () => ({
  coreEnv: { ruUrl: 'https://ru.test', globalUrl: 'https://global.test' },
  getTelegramStickerUrl: () => null,
}));
vi.mock('../../../../../hooks', () => ({
  useBackButton: () => undefined,
  useClipboard: () => ({ copy: vi.fn(), copied: false }),
  useNavigation: () => vi.fn(),
}));
vi.mock('../../../../../stores', () => ({
  useAuthStoreInfo: () => ({ rmnUser: { id: 1337 } }),
  useNavbarStore: () => ({ setNavbarVisible: vi.fn() }),
  usePlatformStore: () => ({ platformType: 'web' }),
}));
vi.mock('../../../../../ui', () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  TgsSticker: () => null,
}));
vi.mock('../../../../../ui/Paragraph', () => ({
  Paragraph: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('../../../../../utils', () => ({ currentScope: () => 'global' }));

describe('ReferralsPage', () => {
  it('shares a link carrying the signed referral code', async () => {
    getMyReferralCode.mockResolvedValue('MTMzNw.sig');

    render(<ReferralsPage />);

    expect(await screen.findByText('https://global.test/?ref=MTMzNw.sig')).toBeTruthy();
  });

  it('never shares a link with the bare user id', async () => {
    getMyReferralCode.mockResolvedValue(null);

    render(<ReferralsPage />);

    await vi.waitFor(() => expect(getMyReferralCode).toHaveBeenCalled());
    expect(screen.queryByText(/\?ref=/)).toBeNull();
    expect(screen.getByRole('button', { name: /referrals\.step1\.copy/ })).toHaveProperty(
      'disabled',
      true,
    );
  });
});
