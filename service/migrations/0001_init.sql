CREATE TABLE users (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Private addresses that receive forwarded bank mail. Revoke one to replace it.
CREATE TABLE ingest_addresses (
  address TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  revoked_at TEXT
);

-- One key per device. Only the SHA-256 of the key is stored.
CREATE TABLE device_keys (
  key_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  label TEXT NOT NULL,
  revoked_at TEXT
);

-- Every notice is stored before extraction, so it can be processed again.
CREATE TABLE notices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  source TEXT NOT NULL CHECK (source IN ('email', 'sms', 'notification')),
  dedupe_key TEXT NOT NULL,
  sender TEXT,
  subject TEXT,
  body TEXT NOT NULL,
  sender_verified INTEGER NOT NULL CHECK (sender_verified IN (0, 1)),
  received_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'extracted', 'declined', 'unrecognized')),
  UNIQUE (user_id, dedupe_key)
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  notice_id TEXT NOT NULL UNIQUE REFERENCES notices (id),
  bank TEXT NOT NULL,
  kind TEXT NOT NULL
    CHECK (kind IN ('purchase', 'withdrawal', 'transfer', 'payment', 'income', 'refund')),
  -- Keeps credit card spending apart from money that already left an account.
  -- 'card' means the notice did not say which type it is.
  instrument TEXT CHECK (instrument IN ('credit_card', 'debit_card', 'card', 'account')),
  -- Integer in the smallest unit of the currency (cents), never a float.
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  counterparty TEXT NOT NULL,
  instrument_last4 TEXT,
  occurred_at TEXT NOT NULL,
  needs_review INTEGER NOT NULL CHECK (needs_review IN (0, 1))
);

CREATE INDEX transactions_by_user_date ON transactions (user_id, occurred_at);
