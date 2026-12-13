CREATE TABLE pet_profiles (
 id TEXT PRIMARY KEY NOT NULL,
 payload TEXT NOT NULL,
 avatar_jpeg TEXT,
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE schedule_entries (
 id TEXT PRIMARY KEY NOT NULL,
 local_date TEXT NOT NULL,
 kind TEXT NOT NULL CHECK (kind IN ('event','task')),
 repeats TEXT NOT NULL CHECK (repeats IN ('none','weekly','monthly')),
 payload TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL
);
CREATE INDEX schedule_entries_date ON schedule_entries(local_date,id);
