import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppTabs } from '../AppTabs';

const { hapticImpact } = vi.hoisted(() => ({ hapticImpact: vi.fn() }));

vi.mock('../../../../../../utils/browser/haptics', () => ({ hapticImpact }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const app = (name: string) => ({ name, featured: false, blocks: [] });

describe('AppTabs', () => {
  afterEach(cleanup);

  it('gives a haptic when another app is picked', () => {
    const onAppChange = vi.fn();
    render(
      <AppTabs
        platformApps={[app('Happ'), app('Streisand')]}
        platformId='ios'
        selectedAppIndex={0}
        svgLibrary={{}}
        onAppChange={onAppChange}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Streisand' }));

    expect(hapticImpact).toHaveBeenCalledExactlyOnceWith('medium');
    expect(onAppChange).toHaveBeenCalledWith(1);
  });
});
