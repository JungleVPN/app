import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FloatingButton } from '../FloatingButton';

const { hapticImpact } = vi.hoisted(() => ({ hapticImpact: vi.fn() }));
vi.mock('../../utils/browser/haptics', () => ({ hapticImpact }));

describe('FloatingButton, the main action of a page', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const press = () => fireEvent.click(screen.getByRole('button', { name: 'Pay' }));

  it('does its action with a haptic tap', () => {
    const onPress = vi.fn();
    render(<FloatingButton onPress={onPress}>Pay</FloatingButton>);

    press();

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(hapticImpact).toHaveBeenCalledWith('medium');
  });

  it('is drawn outside the page, where the scroll shadow cannot fade it', () => {
    const { container } = render(<FloatingButton>Pay</FloatingButton>);

    expect(container.contains(screen.getByRole('button', { name: 'Pay' }))).toBe(false);
  });

  it('submits the form it names, with a haptic tap', () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form id='checkout' onSubmit={onSubmit}>
        <FloatingButton type='submit' form='checkout'>
          Pay
        </FloatingButton>
      </form>,
    );

    press();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(hapticImpact).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled', () => {
    const onPress = vi.fn();
    render(
      <FloatingButton isDisabled onPress={onPress}>
        Pay
      </FloatingButton>,
    );

    press();

    expect(onPress).not.toHaveBeenCalled();
    expect(hapticImpact).not.toHaveBeenCalled();
  });
});
