-- Per-private-space database only; never apply to AUTH_DB.
CREATE TABLE open_gym_state (
 id TEXT PRIMARY KEY CHECK (id='profile'),
 state TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE TABLE open_gym_links (
 workout_id TEXT PRIMARY KEY,
 record_id TEXT NOT NULL UNIQUE,
 legacy INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE open_gym_state_chunks (
 write_id TEXT NOT NULL,
 part INTEGER NOT NULL,
 data TEXT NOT NULL,
 PRIMARY KEY(write_id,part)
);
CREATE TABLE open_gym_media (
 hash TEXT PRIMARY KEY,
 mime TEXT NOT NULL,
 bytes INTEGER NOT NULL,
 object_key TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TABLE open_gym_legacy_import (
 id INTEGER PRIMARY KEY CHECK (id=1),
 imported_at TEXT NOT NULL
);
-- An old tab must retain its draft, rather than overwrite the imported history.
CREATE TRIGGER open_gym_freeze_legacy_insert BEFORE INSERT ON training_documents
 WHEN EXISTS(SELECT 1 FROM open_gym_legacy_import WHERE id=1)
 BEGIN SELECT RAISE(ABORT,'openGym legacy archived'); END;
CREATE TRIGGER open_gym_freeze_legacy_update BEFORE UPDATE ON training_documents
 WHEN EXISTS(SELECT 1 FROM open_gym_legacy_import WHERE id=1)
 BEGIN SELECT RAISE(ABORT,'openGym legacy archived'); END;
CREATE TRIGGER open_gym_freeze_legacy_delete BEFORE DELETE ON training_documents
 WHEN EXISTS(SELECT 1 FROM open_gym_legacy_import WHERE id=1)
 BEGIN SELECT RAISE(ABORT,'openGym legacy archived'); END;
