CREATE TABLE finance_subscriptions (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK (amount > 0),
 currency TEXT NOT NULL,
 category TEXT NOT NULL,
 account TEXT NOT NULL,
 note TEXT NOT NULL,
 period TEXT NOT NULL,
 due_date TEXT NOT NULL,
 anchor_month INTEGER NOT NULL,
 anchor_day INTEGER NOT NULL,
 state TEXT NOT NULL CHECK (state IN ('active','paused','cancelled')),
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL
);

CREATE TABLE finance_entries (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK (amount > 0),
 currency TEXT NOT NULL,
 category TEXT NOT NULL,
 account TEXT NOT NULL,
 note TEXT NOT NULL,
 kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
 entry_date TEXT NOT NULL,
 subscription_id TEXT,
 scheduled_date TEXT,
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL,
 UNIQUE (subscription_id, scheduled_date)
);
CREATE INDEX finance_entries_date ON finance_entries (entry_date DESC, id DESC);
