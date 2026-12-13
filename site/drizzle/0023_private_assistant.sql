CREATE TABLE IF NOT EXISTS private_assistant_jobs (
 id TEXT PRIMARY KEY NOT NULL,
 request_hash TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','processing','done','failed')),
 input TEXT,
 sources TEXT NOT NULL,
 result TEXT,
 lease_token TEXT,
 lease_until INTEGER,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS private_assistant_queue ON private_assistant_jobs(state, created_at);
CREATE INDEX IF NOT EXISTS private_assistant_expiry ON private_assistant_jobs(expires_at);
