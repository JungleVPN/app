import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Navbar } from '../Tabs';

const { hapticImpact, navigate } = vi.hoisted(() => ({
  hapticImpact: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('../../../../utils/browser/haptics', () => ({ hapticImpact }));
vi.mock('../../../../assets/icons/device-tab-icon.svg?react', () => ({ default: () => null }));
vi.mock('../../../../assets/icons/payment-tab-icon.svg?react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../../hooks', () => ({ useNavigation: () => navigate }));
vi.mock('../../../../runtime', () => ({
  useAppRoutes: () => ({
    profileHomePath: '/home',
    profileSubscriptionPath: '/subscription',
    profilePaymentPath: '/payment',
    profilePlansPath: '/plans',
    profileDevicesPath: '/devices',
    profileMenuPath: '/menu',
  }),
}));
vi.mock('../../../../stores', () => ({
  useNavbarStore: () => ({ isVisible: true }),
  useHasActiveBilling: () => false,
}));
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>();
  type PanProps = ComponentProps<'div'> & {
    onPanStart?: () => void;
    onPan?: () => void;
    onPanEnd?: () => void;
    initial?: unknown;
    animate?: unknown;
    transition?: unknown;
  };
  const PanDiv = ({
    onPanStart,
    onPan,
    onPanEnd,
    initial,
    animate,
    transition,
    style,
    ...props
  }: PanProps) => (
    // biome-ignore lint/a11y/noStaticElementInteractions: stands in for the pan gesture
    <div {...props} onDragEnd={onPanEnd} />
  );
  return { ...actual, motion: { div: PanDiv, button: actual.motion.button } };
});

const renderNavbarAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Navbar />
    </MemoryRouter>,
  );

const tab = (name: string) => screen.getByRole('tab', { name: `profileTabs.${name}` });

describe('Navbar haptics', () => {
  afterEach(cleanup);

  it('gives a haptic when another tab is tapped', () => {
    renderNavbarAt('/subscription');

    fireEvent.click(tab('devices'));

    expect(hapticImpact).toHaveBeenCalledExactlyOnceWith('medium');
    expect(navigate).toHaveBeenCalledWith('/devices');
  });

  it('stays still when the current tab is tapped again', () => {
    renderNavbarAt('/devices');

    fireEvent.click(tab('devices'));

    expect(hapticImpact).not.toHaveBeenCalled();
  });

  it('gives a haptic when a drag lands on another tab', () => {
    renderNavbarAt('/devices');

    fireEvent.dragEnd(screen.getByRole('tablist'));

    expect(hapticImpact).toHaveBeenCalledExactlyOnceWith('medium');
  });

  it('stays still when a drag returns to the current tab', () => {
    renderNavbarAt('/subscription');

    fireEvent.dragEnd(screen.getByRole('tablist'));

    expect(hapticImpact).not.toHaveBeenCalled();
  });
});

describe('Navbar for a pay-first user', () => {
  afterEach(cleanup);

  const renderPayFirstAt = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Navbar variant='payFirst' />
      </MemoryRouter>,
    );

  const selected = (name: string) => tab(name).getAttribute('aria-selected');

  it('offers only Home and Payment', () => {
    renderPayFirstAt('/home');

    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'profileTabs.home',
      'profileTabs.payment',
    ]);
  });

  it.each([
    ['/home', 'true', 'false'],
    ['/plans', 'false', 'true'],
    ['/payment/plan-30', 'false', 'true'],
  ])('at %s marks the tab being shown', (path, home, payment) => {
    renderPayFirstAt(path);

    expect([selected('home'), selected('payment')]).toEqual([home, payment]);
  });

  it('opens plans from Payment', () => {
    renderPayFirstAt('/home');

    fireEvent.click(tab('payment'));

    expect(navigate).toHaveBeenCalledWith('/plans');
  });

  it('returns to the welcome screen from Home', () => {
    renderPayFirstAt('/plans');

    fireEvent.click(tab('home'));

    expect(navigate).toHaveBeenCalledWith('/home');
  });
});
