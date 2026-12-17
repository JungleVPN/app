/**
 * A lifecycle message's button opens the mini app or the site with a tag naming the message
 * and its channel. Arriving through it reports one `lifecycle_message_clicked`, and the tag
 * leaves the address so a reload or a shared link does not count again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureLifecycleClick } from '../lifecycleClick';

const { phCapture } = vi.hoisted(() => ({ phCapture: vi.fn() }));

vi.mock('../posthog', () => ({ phCapture }));

const visit = (pathAndQuery: string) => window.history.pushState({}, '', pathAndQuery);

beforeEach(() => {
  vi.clearAllMocks();
  visit('/');
});

afterEach(() => {
  visit('/');
});

describe('captureLifecycleClick', () => {
  it('reports which message was clicked and on which channel', () => {
    visit('/profile/subscription?lifecycle=trial_ends_24h&lifecycle_channel=email');

    captureLifecycleClick();

    expect(phCapture).toHaveBeenCalledTimes(1);
    expect(phCapture).toHaveBeenCalledWith('lifecycle_message_clicked', {
      message_key: 'trial_ends_24h',
      channel: 'email',
    });
  });

  it('removes the tag from the address and keeps the rest of it', () => {
    visit('/profile?adCode=x&lifecycle=welcome&lifecycle_channel=bot#tgWebAppData=1');

    captureLifecycleClick();

    expect(window.location.pathname).toBe('/profile');
    expect(window.location.search).toBe('?adCode=x');
    expect(window.location.hash).toBe('#tgWebAppData=1');
  });

  it('reports nothing on a reload after the tag was removed', () => {
    visit('/?lifecycle=welcome&lifecycle_channel=bot');

    captureLifecycleClick();
    captureLifecycleClick();

    expect(phCapture).toHaveBeenCalledTimes(1);
  });

  it('reports nothing and leaves the address alone without a tag', () => {
    visit('/?adCode=x');

    captureLifecycleClick();

    expect(phCapture).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?adCode=x');
  });

  it('reports nothing for a tag naming no message the bot sends', () => {
    visit('/?lifecycle=made_up&lifecycle_channel=bot');

    captureLifecycleClick();

    expect(phCapture).not.toHaveBeenCalled();
  });
});
