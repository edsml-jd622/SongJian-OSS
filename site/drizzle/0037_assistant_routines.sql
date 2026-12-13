CREATE TABLE IF NOT EXISTS assistant_routines (
 id INTEGER PRIMARY KEY CHECK(id=1), config TEXT NOT NULL, last_day TEXT NOT NULL DEFAULT '', report TEXT NOT NULL DEFAULT '',
 keypair TEXT, endpoint TEXT, delivered TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0
);
