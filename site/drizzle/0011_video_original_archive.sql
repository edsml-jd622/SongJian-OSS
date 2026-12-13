CREATE TABLE photography_video_uploads (
 id TEXT PRIMARY KEY NOT NULL, upload_id TEXT NOT NULL, key TEXT NOT NULL,
 mime TEXT NOT NULL, bytes INTEGER NOT NULL, state TEXT NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE photography_video_parts (
 id TEXT NOT NULL, part INTEGER NOT NULL, bytes INTEGER NOT NULL,
 sha TEXT NOT NULL, etag TEXT NOT NULL, PRIMARY KEY(id,part)
);
--> statement-breakpoint
CREATE TABLE photography_video_jobs (
 id TEXT PRIMARY KEY NOT NULL, state TEXT NOT NULL DEFAULT 'queued', legacy INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0, lease TEXT, lease_until INTEGER,
 original_sha TEXT, archived_at TEXT, original_bytes INTEGER,
 error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE photography_video_artifacts (
 id TEXT NOT NULL, lease TEXT NOT NULL, kind TEXT NOT NULL,
 key TEXT NOT NULL, sha TEXT NOT NULL, bytes INTEGER NOT NULL,
 PRIMARY KEY(id,lease,kind)
);
--> statement-breakpoint
CREATE TABLE video_storage_status (
 id TEXT PRIMARY KEY NOT NULL, last_seen INTEGER NOT NULL, ready INTEGER NOT NULL,
 free_bytes INTEGER NOT NULL, version INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO photography_video_jobs(id,state,legacy,created_at,updated_at)
 SELECT id,'queued',1,CAST(strftime('%s','now') AS INTEGER)*1000,CAST(strftime('%s','now') AS INTEGER)*1000 FROM photography_videos;
