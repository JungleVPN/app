export type BroadcastButtonStyle = 'primary' | 'success' | 'danger';

export type BroadcastButton = { style?: BroadcastButtonStyle } & (
  | { kind: 'url'; label: string; url: string }
  | { kind: 'webapp'; label: string; url: string }
  | { kind: 'query'; label: string; query: string }
);
