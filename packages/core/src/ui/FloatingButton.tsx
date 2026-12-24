import { Button } from '@heroui/react';
import { type ComponentProps, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { hapticImpact } from '../utils/browser/haptics';
import css from './FloatingButton.module.css';

type FloatingButtonProps = Omit<ComponentProps<typeof Button>, 'className' | 'fullWidth' | 'size'>;

/**
 * The main action of a page, floating over it above the tab bar. Place it last
 * on the page: it leaves room there so nothing ends up hidden behind it.
 *
 * Drawn on the body, because the scroll shadow around a page is a mask that
 * fades everything inside it. A submit button therefore has to name its `form`.
 */
export function FloatingButton({ onPress, ...props }: FloatingButtonProps) {
  // Set after mounting, as the server has no body to draw on.
  const [body, setBody] = useState<HTMLElement | null>(null);
  useEffect(() => setBody(document.body), []);

  const button = (
    <div className={css.root}>
      <Button
        {...props}
        fullWidth
        size='lg'
        className='h-13 rounded-full border border-white/30 text-base font-semibold shadow-lg'
        onPress={(event) => {
          hapticImpact('medium');
          onPress?.(event);
        }}
      />
    </div>
  );

  return (
    <>
      <div aria-hidden='true' className={css.spacer} />
      {body && createPortal(button, body)}
    </>
  );
}
