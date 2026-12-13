ALTER TABLE photo_storage ADD COLUMN auto_release_enabled INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_backup_confirmed_at TEXT;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_cursor TEXT;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_lease_token TEXT;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_lease_until INTEGER;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_last_run TEXT;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_last_released INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE photo_storage ADD COLUMN auto_release_last_error TEXT;
--> statement-breakpoint
CREATE TABLE photo_release_jobs (
 file_id TEXT PRIMARY KEY NOT NULL,
 original_key TEXT NOT NULL, original_sha TEXT NOT NULL,
 display_key TEXT NOT NULL, display_sha TEXT NOT NULL,
 claim_token TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'prepared' CHECK(state IN ('prepared','deleted')),
 prepared_at TEXT NOT NULL, last_attempt_at INTEGER, deleted_at TEXT
);
--> statement-breakpoint
CREATE INDEX photo_release_pending_idx ON photo_release_jobs(state,prepared_at);
