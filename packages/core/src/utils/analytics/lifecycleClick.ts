import { readLifecycleClick, withoutLifecycleClick } from '@workspace/types';
import { phCapture } from './posthog';

/**
 * Reports `lifecycle_message_clicked` when the page was opened from a lifecycle message's
 * button, then drops the tag from the address so a reload or a shared link does not count
 * again. Call once on load, in the mini app and on the site.
 */
export function captureLifecycleClick(): void {
  if (typeof window === 'undefined') return;

  const click = readLifecycleClick(window.location.search);
  if (!click) return;

  phCapture('lifecycle_message_clicked', {
    message_key: click.messageKey,
    channel: click.channel,
  });
  window.history.replaceState(window.history.state, '', withoutLifecycleClick(window.location.href));
}
