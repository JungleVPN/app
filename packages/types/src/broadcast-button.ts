export type BroadcastButton =
  | { kind: 'url'; label: string; url: string }
  | { kind: 'webapp'; label: string; url: string }
  | { kind: 'query'; label: string; query: string };
