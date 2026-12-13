CREATE TABLE travel_plans (
 id TEXT PRIMARY KEY NOT NULL,
 title TEXT NOT NULL,
 payload TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX travel_plans_recent ON travel_plans(updated_at DESC, id);
