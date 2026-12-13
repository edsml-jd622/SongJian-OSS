CREATE TABLE assistant_meal_portion_receipts (
 id TEXT PRIMARY KEY NOT NULL,
 meal_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 request_key TEXT NOT NULL,
 before_detail TEXT NOT NULL,
 after_revision TEXT NOT NULL,
 image_id TEXT,
 record_created TEXT NOT NULL,
 undone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX assistant_meal_portion_by_record ON assistant_meal_portion_receipts(meal_id);
