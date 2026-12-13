CREATE TABLE training_documents (
 id TEXT PRIMARY KEY NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('action','template','schedule','session')),
 value TEXT NOT NULL CHECK(json_valid(value)),
 revision INTEGER NOT NULL DEFAULT 1,
 mutation TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX training_one_active ON training_documents(kind)
 WHERE kind='session' AND json_extract(value,'$.state')='active';
--> statement-breakpoint
CREATE TABLE exercise_jobs (
 id TEXT PRIMARY KEY NOT NULL, image_id TEXT, notes TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued', result TEXT, error TEXT,
 lease TEXT, lease_until INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
