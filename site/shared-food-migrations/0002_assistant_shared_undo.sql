ALTER TABLE shared_food_members ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER shared_member_change AFTER UPDATE OF status,request_id ON shared_food_members
BEGIN UPDATE shared_food_members SET change_seq=OLD.change_seq+1 WHERE library_id=NEW.library_id AND email=NEW.email; END;
CREATE TABLE assistant_shared_receipts(job TEXT PRIMARY KEY,account TEXT NOT NULL,library TEXT NOT NULL,target TEXT NOT NULL,kind TEXT NOT NULL,prior TEXT,after_stamp TEXT,undone INTEGER DEFAULT 0 NOT NULL);
