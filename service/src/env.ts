export interface Env {
  DB: D1Database;
  /** Limits sign-in attempts per address. */
  SIGN_IN_LIMIT: RateLimit;
  /** Private P-256 key (JWK) that signs push messages. Without it, nothing is pushed. */
  VAPID_JWK?: string;
}
