import { describe, expect, it } from 'vitest';
import { readLifecycleClick, withLifecycleClick, withoutLifecycleClick } from './lifecycle-click';

describe('withLifecycleClick', () => {
  it('tags a bare link with the message and the channel it went out on', () => {
    const url = withLifecycleClick('https://app.thejungle.pro', {
      messageKey: 'trial_ends_24h',
      channel: 'bot',
    });

    expect(readLifecycleClick(new URL(url).search)).toEqual({
      messageKey: 'trial_ends_24h',
      channel: 'bot',
    });
  });

  it('keeps the path, the existing query and the hash of the link', () => {
    const url = new URL(
      withLifecycleClick('https://thejungle.pro/profile/subscription?adCode=x#top', {
        messageKey: 'winback_1d',
        channel: 'email',
      }),
    );

    expect(url.pathname).toBe('/profile/subscription');
    expect(url.searchParams.get('adCode')).toBe('x');
    expect(url.hash).toBe('#top');
    expect(url.searchParams.get('lifecycle')).toBe('winback_1d');
    expect(url.searchParams.get('lifecycle_channel')).toBe('email');
  });
});

describe('readLifecycleClick', () => {
  it('is null for a link that no lifecycle message tagged', () => {
    expect(readLifecycleClick('?adCode=x')).toBeNull();
  });

  it('is null when the message key is not one we send', () => {
    expect(readLifecycleClick('?lifecycle=made_up&lifecycle_channel=bot')).toBeNull();
  });

  it('is null when the channel is not bot or email', () => {
    expect(readLifecycleClick('?lifecycle=welcome&lifecycle_channel=sms')).toBeNull();
  });

  it('is null when the channel is missing', () => {
    expect(readLifecycleClick('?lifecycle=welcome')).toBeNull();
  });

  it('reads every message key the bot sends', () => {
    expect(readLifecycleClick('?lifecycle=not_connected_1h&lifecycle_channel=email')).toEqual({
      messageKey: 'not_connected_1h',
      channel: 'email',
    });
  });
});

describe('withoutLifecycleClick', () => {
  it('drops the tag and keeps everything else, so a reload is not a second click', () => {
    expect(
      withoutLifecycleClick(
        'https://app.thejungle.pro/profile?adCode=x&lifecycle=welcome&lifecycle_channel=bot#tgWebAppData=1',
      ),
    ).toBe('https://app.thejungle.pro/profile?adCode=x#tgWebAppData=1');
  });

  it('leaves no dangling question mark when the tag was the whole query', () => {
    expect(
      withoutLifecycleClick('https://app.thejungle.pro/?lifecycle=welcome&lifecycle_channel=bot'),
    ).toBe('https://app.thejungle.pro/');
  });
});
