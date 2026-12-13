CREATE TABLE assistant_workflows (
 id TEXT PRIMARY KEY NOT NULL,
 plan TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','applying','applied','undoing','undone','cancelled')),
 selected TEXT NOT NULL DEFAULT '[]',
 execution TEXT,
 created_at INTEGER NOT NULL,
 applied_at INTEGER,
 closed_at INTEGER
);
CREATE INDEX assistant_workflows_history ON assistant_workflows(created_at DESC, id);
