-- What the app needs on top of capture: sign-in, categories, budget, payments,
-- savings and alerts.
ALTER TABLE users ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN notify_over INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN notify_near INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN notify_payment INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN notify_purchase INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN alerts_seen_at TEXT;
-- Last time the user said that nothing was bought, so silence is expected.
ALTER TABLE users ADD COLUMN silence_ack_at TEXT;

-- Rebuilt because an expense written by hand has no notice and no bank.
CREATE TABLE transactions_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  notice_id TEXT UNIQUE REFERENCES notices (id),
  bank TEXT,
  kind TEXT NOT NULL
    CHECK (kind IN ('purchase', 'withdrawal', 'transfer', 'payment', 'income', 'refund')),
  -- 'card' means the notice did not say which type it is; see the cards table.
  instrument TEXT CHECK (instrument IN ('credit_card', 'debit_card', 'card', 'account', 'cash')),
  -- Integer in the smallest unit of the currency (cents), never a float.
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  counterparty TEXT NOT NULL,
  instrument_last4 TEXT,
  occurred_at TEXT NOT NULL,
  needs_review INTEGER NOT NULL CHECK (needs_review IN (0, 1)),
  category TEXT,
  -- Whether it counts in the budget.
  counts INTEGER NOT NULL CHECK (counts IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO transactions_new
  SELECT id, user_id, notice_id, bank, kind, instrument, amount_minor, currency, counterparty,
         instrument_last4, occurred_at, needs_review, NULL,
         kind IN ('purchase', 'payment', 'transfer'), occurred_at
  FROM transactions;
DROP TABLE transactions;
ALTER TABLE transactions_new RENAME TO transactions;
CREATE INDEX transactions_by_user_date ON transactions (user_id, occurred_at);
CREATE INDEX notices_by_user_date ON notices (user_id, received_at);

CREATE TABLE cards (
  user_id TEXT NOT NULL REFERENCES users (id),
  last4 TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('credit', 'debit')),
  -- Day of the month the credit card is paid.
  pay_day INTEGER CHECK (pay_day BETWEEN 1 AND 31),
  PRIMARY KEY (user_id, last4)
);

-- "Usarla siempre": what to do with the next purchase at the same place.
CREATE TABLE merchant_rules (
  user_id TEXT NOT NULL REFERENCES users (id),
  merchant_key TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY (user_id, merchant_key)
);

-- A limit applies from its month until a later row for the same category.
CREATE TABLE category_limits (
  user_id TEXT NOT NULL REFERENCES users (id),
  category TEXT NOT NULL,
  from_month TEXT NOT NULL,
  limit_minor INTEGER NOT NULL CHECK (limit_minor >= 0),
  PRIMARY KEY (user_id, category, from_month)
);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  name TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  estimated INTEGER NOT NULL CHECK (estimated IN (0, 1)),
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
  category TEXT,
  from_month TEXT NOT NULL,
  -- Last month it is due; NULL repeats every month.
  until_month TEXT,
  -- Who the bank named the last time, to recognise the next one.
  merchant_key TEXT
);
CREATE INDEX payments_by_user ON payments (user_id);

-- A paid payment always has a transaction, so its amount counts exactly once.
CREATE TABLE payment_marks (
  payment_id TEXT NOT NULL REFERENCES payments (id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions (id) ON DELETE CASCADE,
  PRIMARY KEY (payment_id, month)
);

CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  target_minor INTEGER NOT NULL CHECK (target_minor > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  archived_at TEXT
);
CREATE INDEX goals_by_user ON goals (user_id);

CREATE TABLE goal_deposits (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL REFERENCES goals (id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0)
);
CREATE INDEX goal_deposits_by_goal ON goal_deposits (goal_id);

-- Google asks to confirm a forwarding address by opening a link it sends there.
CREATE TABLE forwarding_requests (
  user_id TEXT PRIMARY KEY REFERENCES users (id),
  url TEXT NOT NULL,
  requested_by TEXT,
  received_at TEXT NOT NULL
);

-- Sign-in. Tokens are stored only as SHA-256.
CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  expires_at TEXT NOT NULL
);
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL
);
CREATE TABLE challenges (
  challenge TEXT PRIMARY KEY,
  invite_hash TEXT,
  expires_at TEXT NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  expires_at TEXT NOT NULL
);

CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  origin TEXT NOT NULL
);
-- Each alert is pushed once. The phone asks for the text after it is woken up.
CREATE TABLE sent_alerts (
  user_id TEXT NOT NULL REFERENCES users (id),
  key TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  href TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);
