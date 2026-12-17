import {
  LIFECYCLE_MESSAGE_CHANNELS,
  LIFECYCLE_MESSAGE_KEYS,
  type LifecycleMessageChannel,
  type LifecycleMessageKey,
} from './events';

/**
 * The tag a lifecycle message puts on its button's link, so the mini app or the site can report
 * `lifecycle_message_clicked` when the user arrives through it. It names the message and the
 * channel only: who clicked comes from the PostHog identity, never from the link.
 */
export type LifecycleClick = {
  messageKey: LifecycleMessageKey;
  channel: LifecycleMessageChannel;
};

const MESSAGE_PARAM = 'lifecycle';
const CHANNEL_PARAM = 'lifecycle_channel';

const isMessageKey = (value: string | null): value is LifecycleMessageKey =>
  LIFECYCLE_MESSAGE_KEYS.some((key) => key === value);

const isChannel = (value: string | null): value is LifecycleMessageChannel =>
  LIFECYCLE_MESSAGE_CHANNELS.some((channel) => channel === value);

export const withLifecycleClick = (url: string, click: LifecycleClick): string => {
  const tagged = new URL(url);
  tagged.searchParams.set(MESSAGE_PARAM, click.messageKey);
  tagged.searchParams.set(CHANNEL_PARAM, click.channel);
  return tagged.toString();
};

/** The tag in a page's query string, or null when it is missing or names no message we send. */
export const readLifecycleClick = (search: string): LifecycleClick | null => {
  const params = new URLSearchParams(search);
  const messageKey = params.get(MESSAGE_PARAM);
  const channel = params.get(CHANNEL_PARAM);
  return isMessageKey(messageKey) && isChannel(channel) ? { messageKey, channel } : null;
};

export const withoutLifecycleClick = (url: string): string => {
  const untagged = new URL(url);
  untagged.searchParams.delete(MESSAGE_PARAM);
  untagged.searchParams.delete(CHANNEL_PARAM);
  return untagged.toString();
};
