CREATE TABLE travel_places (
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL,
 latitude REAL NOT NULL CHECK (latitude BETWEEN -85 AND 85),
 longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
 country TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL DEFAULT ''
);

CREATE TABLE travel_visits (
 id TEXT PRIMARY KEY NOT NULL,
 place_id TEXT NOT NULL REFERENCES travel_places(id),
 visited_on TEXT,
 trip TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 0,
 write_id TEXT NOT NULL
);
CREATE INDEX travel_visits_place ON travel_visits(place_id, visited_on DESC, id);
