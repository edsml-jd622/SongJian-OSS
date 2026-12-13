CREATE TABLE assistant_travel_receipts (
 id TEXT PRIMARY KEY NOT NULL,
 trip_id TEXT NOT NULL,
 title TEXT NOT NULL,
 day_title TEXT NOT NULL,
 local_date TEXT,
 request_key TEXT NOT NULL,
 before_plan TEXT NOT NULL,
 calendar TEXT NOT NULL,
 details TEXT NOT NULL,
 revision INTEGER NOT NULL,
 execution TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 undone_at INTEGER
);
CREATE INDEX assistant_travel_receipts_history ON assistant_travel_receipts(created_at DESC,id);
