CREATE TABLE assistant_attachment_holds (
 prefix TEXT PRIMARY KEY, token TEXT NOT NULL, state TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX assistant_attachment_expiry ON assistant_attachment_holds(state,expires);
CREATE TRIGGER reserve_deleted_pet BEFORE INSERT ON pet_profiles
WHEN EXISTS(SELECT 1 FROM assistant_attachment_holds WHERE prefix='pets/files/'||NEW.id||'/' AND state IN ('held','cleaning'))
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER reserve_deleted_trip BEFORE INSERT ON travel_plans
WHEN EXISTS(SELECT 1 FROM assistant_attachment_holds WHERE prefix='travel/tickets/'||NEW.id||'/' AND state IN ('held','cleaning'))
BEGIN SELECT RAISE(IGNORE); END;
