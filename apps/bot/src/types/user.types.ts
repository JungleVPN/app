/**
 * User-related types used across the bot.
 * These mirror the Remnawave panel's user model.
 */

export type UserDevice = 'ios' | 'android' | 'macOS' | 'windows';
export type StartPayload =
  | {
      type: 'referral';
      /** The signed referral code, verified again server-side; null when the code is invalid. */
      value: string | null;
    }
  | {
      type: 'ad';
      value: string | null;
    }
  | null;
