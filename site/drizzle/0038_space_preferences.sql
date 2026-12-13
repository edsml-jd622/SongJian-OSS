CREATE TABLE IF NOT EXISTS space_preferences (
  name TEXT PRIMARY KEY NOT NULL CHECK(name IN ('theme','navigation','language','motion')),
  value TEXT NOT NULL,
  revision TEXT NOT NULL
);
