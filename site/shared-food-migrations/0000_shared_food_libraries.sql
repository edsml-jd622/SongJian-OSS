CREATE TABLE shared_food_libraries (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX shared_food_library_owner ON shared_food_libraries (owner_email, created_at);

CREATE TABLE shared_food_members (
  library_id TEXT NOT NULL REFERENCES shared_food_libraries(id),
  email TEXT NOT NULL,
  request_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'removed')),
  requested_at TEXT NOT NULL,
  PRIMARY KEY (library_id, email)
);
CREATE INDEX shared_food_members_by_email ON shared_food_members (email, status, library_id);

CREATE TABLE shared_food_items (
  id TEXT PRIMARY KEY NOT NULL,
  library_id TEXT NOT NULL REFERENCES shared_food_libraries(id),
  contributor_email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('food', 'preset')),
  value TEXT NOT NULL,
  revision TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX shared_food_items_catalog ON shared_food_items (library_id, updated_at DESC, id);
