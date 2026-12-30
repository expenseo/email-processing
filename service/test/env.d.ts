declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    SIGN_IN_LIMIT: RateLimit;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
