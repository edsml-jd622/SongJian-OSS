CREATE TABLE daily_shares (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=43),
 request_id TEXT NOT NULL UNIQUE,
 request_hash TEXT NOT NULL,
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
 created_at TEXT NOT NULL,
 expires_at TEXT,
 revoked_at TEXT
);
--> statement-breakpoint
CREATE INDEX daily_shares_created ON daily_shares(created_at);
