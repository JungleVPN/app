import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Loading } from '../Loading';

// Startup shows one loader after another. Each must look like the same one
// carrying on: same spot on screen, same point of its turn.
describe('Loading', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const loaderAt = (now: number) => {
    vi.spyOn(performance, 'now').mockReturnValue(now);
    const { container } = render(<Loading />);
    return {
      overlay: container.firstElementChild as HTMLElement,
      spinner: container.querySelector('[data-slot="spinner"]') as HTMLElement,
    };
  };

  it('sits at the centre of the screen, wherever it is rendered', () => {
    const { overlay } = loaderAt(0);

    expect([...overlay.classList]).toEqual(
      expect.arrayContaining(['fixed', 'inset-0', 'items-center', 'justify-center']),
    );
  });

  it('lets taps through to the page behind it', () => {
    const { overlay } = loaderAt(0);

    expect([...overlay.classList]).toContain('pointer-events-none');
  });

  it.each([
    [0, 0],
    [1000, 250],
    [1600, 100],
  ])('mounted at %ims picks up the spin %ims into its turn', (now, into) => {
    const { spinner } = loaderAt(now);

    expect(Number.parseFloat(spinner.style.animationDelay) || 0).toBe(0 - into);
  });
});
