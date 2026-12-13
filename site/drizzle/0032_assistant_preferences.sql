CREATE TABLE assistant_preferences (
 text TEXT PRIMARY KEY NOT NULL CHECK(length(text) BETWEEN 1 AND 400),
 updated_at INTEGER NOT NULL
);
