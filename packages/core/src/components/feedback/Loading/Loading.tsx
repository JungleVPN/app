import { Spinner } from '@heroui/react';

/** One turn of HeroUI's spinner (`animate-spin-fast`). */
const SPIN_MS = 750;

/**
 * Starts the spin where a loader that had been turning all along would be, so
 * one loader replacing another is not seen.
 */
const joinSpin = (spinner: HTMLSpanElement | null) => {
  if (spinner) spinner.style.animationDelay = `-${performance.now() % SPIN_MS}ms`;
};

/** Pinned to the screen's centre, so it stays put whichever part of the app renders it. */
export function Loading() {
  return (
    <div className='pointer-events-none fixed inset-0 flex items-center justify-center'>
      <Spinner ref={joinSpin} color='accent' size='lg' />
    </div>
  );
}
