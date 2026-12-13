-- Local candidate only. Apply explicitly to each business space at release; never AUTH_DB.
CREATE TABLE nutrition_coach_config (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL);
CREATE TABLE nutrition_coach_days (date TEXT PRIMARY KEY, signature TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE nutrition_coach_history (id TEXT PRIMARY KEY, before_value TEXT, after_value TEXT NOT NULL, reason TEXT NOT NULL, source TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX nutrition_coach_history_created ON nutrition_coach_history(created_at DESC);
CREATE TABLE nutrition_coach_jobs (id TEXT PRIMARY KEY, date TEXT NOT NULL, snapshot_hash TEXT NOT NULL, input TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, lease_token TEXT, lease_until INTEGER, result TEXT, error TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX nutrition_coach_jobs_queue ON nutrition_coach_jobs(state,created_at);
