CREATE TABLE food_label_jobs (
 id TEXT PRIMARY KEY NOT NULL, object_key TEXT,
 state TEXT NOT NULL DEFAULT 'uploading', attempts INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT, lease_until INTEGER, result TEXT, error TEXT,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX food_label_expiry_idx ON food_label_jobs(expires_at);
--> statement-breakpoint
CREATE INDEX food_label_queue_idx ON food_label_jobs(state,created_at);
--> statement-breakpoint
CREATE TABLE food_label_status (
 id TEXT PRIMARY KEY NOT NULL, last_seen INTEGER NOT NULL,
 ready INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1
);
