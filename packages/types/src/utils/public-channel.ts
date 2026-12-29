/** Telegram's API addresses a channel as `@username`, so only a public channel link names one. */
const PUBLIC_CHANNEL_LINK = /^https:\/\/t\.me\/([A-Za-z]\w{3,})\/?$/;

export const publicChannelUsername = (url: string | undefined): string | null =>
  PUBLIC_CHANNEL_LINK.exec(url ?? '')?.[1] ?? null;
