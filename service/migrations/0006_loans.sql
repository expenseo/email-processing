-- Money lent to someone. It comes back, so it never counts in the budget.
CREATE TABLE loans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  person TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  -- Local days. due_day is when the person said they would pay, if they did.
  day TEXT NOT NULL,
  due_day TEXT,
  -- The movement the money left with; NULL while no bank notice is known.
  transaction_id TEXT UNIQUE REFERENCES transactions (id),
  -- Whether that movement counted before, to leave it as it was.
  counted INTEGER NOT NULL DEFAULT 0 CHECK (counted IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX loans_by_user ON loans (user_id);

CREATE TABLE loan_repayments (
  id TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  day TEXT NOT NULL,
  -- The income it arrived with, when the user said which one.
  transaction_id TEXT UNIQUE REFERENCES transactions (id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX loan_repayments_by_loan ON loan_repayments (loan_id);
