CREATE TABLE assistant_append_receipts(
 id TEXT PRIMARY KEY,meal TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
 before_detail TEXT NOT NULL,before_status TEXT NOT NULL,before_job TEXT,
 after_detail TEXT NOT NULL,after_status TEXT NOT NULL,title TEXT NOT NULL,date TEXT NOT NULL,
 image TEXT,published INTEGER NOT NULL,created TEXT NOT NULL,undo_stamp TEXT
);
CREATE INDEX assistant_append_by_meal ON assistant_append_receipts(meal);
