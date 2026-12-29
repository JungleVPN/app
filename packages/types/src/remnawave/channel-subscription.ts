/** Whether a new user still has to join the channel before their account is created. */
export type ChannelSubscriptionDto =
  | { required: false }
  | { required: true; channelUrl: string };
