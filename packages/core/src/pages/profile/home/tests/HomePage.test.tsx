import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomePage from '../HomePage';

const { coreEnv, navigate, hapticImpact } = vi.hoisted(() => ({
  hapticImpact: vi.fn(),
  coreEnv: { welcomeStickerFileId: '', menuStickerFileId: '' },
  navigate: vi.fn(),
}));

vi.mock('../../../../runtime', () => ({
  useAppRoutes: () => ({ profilePlansPath: '/profile/plans' }),
}));
vi.mock('../../../../hooks', () => ({ useNavigation: () => navigate }));
vi.mock('@heroui/react', () => ({
  Button: ({ children, onPress }: { children: ReactNode; onPress: () => void }) => (
    <button type='button' onClick={onPress}>
      {children}
    </button>
  ),
}));

vi.mock('../../../../utils/browser/haptics', () => ({ hapticImpact }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../env', () => ({
  coreEnv,
  getTelegramStickerUrl: (fileId: string) => `/sticker/${fileId}`,
}));
vi.mock('../../../../ui', () => ({
  Page: (props: {
    icon?: ReactElement;
    title: string;
    subtitle?: string;
    showBackButton?: boolean;
    children: ReactNode;
  }) => (
    <main data-back-button={String(props.showBackButton)}>
      {props.icon}
      <h1>{props.title}</h1>
      <p>{props.subtitle}</p>
      {props.children}
    </main>
  ),
  Block: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TgsSticker: ({ src }: { src: string }) => <img alt='sticker' src={src} />,
}));

const renderHome = (stickers: Partial<typeof coreEnv> = {}) => {
  Object.assign(coreEnv, { welcomeStickerFileId: '', menuStickerFileId: '' }, stickers);
  return render(<HomePage />);
};

const sticker = () => screen.queryByAltText('sticker')?.getAttribute('src') ?? null;

describe('HomePage, the welcome screen for a pay-first user', () => {
  afterEach(cleanup);

  it('greets the user with a title and a subtitle', () => {
    renderHome();

    expect(screen.getByRole('heading').textContent).toBe('home.title');
    expect(screen.getByText('home.subtitle')).toBeTruthy();
  });

  it('lists what the subscription includes, each with its own icon', () => {
    renderHome();

    const items = screen.getAllByRole('listitem');

    expect(items.map((item) => item.textContent)).toEqual([
      'home.features.apps',
      'home.features.devices',
      'home.features.traffic',
      'home.features.guarantee',
      'connectEmailPage.feature_support',
    ]);
    expect(items.every((item) => item.querySelector('svg'))).toBe(true);
  });

  it('has no back button, being the first screen', () => {
    renderHome();

    expect(screen.getByRole('main').dataset.backButton).toBe('false');
  });

  it('shows the welcome sticker', () => {
    renderHome({ welcomeStickerFileId: 'welcome', menuStickerFileId: 'menu' });

    expect(sticker()).toBe('/sticker/welcome');
  });

  it('borrows the menu sticker when no welcome sticker is set', () => {
    renderHome({ menuStickerFileId: 'menu' });

    expect(sticker()).toBe('/sticker/menu');
  });

  it('shows no sticker when neither is set', () => {
    renderHome();

    expect(sticker()).toBeNull();
  });
});

describe('HomePage, connecting', () => {
  afterEach(cleanup);

  it('opens plans from a button on the page, in Telegram as on the web', () => {
    renderHome();

    fireEvent.click(screen.getByRole('button', { name: 'home.connect' }));

    expect(navigate).toHaveBeenCalledWith('/profile/plans');
    expect(hapticImpact).toHaveBeenCalledWith('medium');
  });
});
