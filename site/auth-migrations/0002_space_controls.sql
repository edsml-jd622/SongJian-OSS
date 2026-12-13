CREATE TABLE space_controls (
 space_id TEXT PRIMARY KEY NOT NULL CHECK(space_id <> 'owner'),
 state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','disabled','purging','closed')),
 ai INTEGER NOT NULL DEFAULT 1, changed INTEGER NOT NULL
);
