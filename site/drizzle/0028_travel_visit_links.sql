ALTER TABLE travel_visits ADD COLUMN plan_id TEXT REFERENCES travel_plans(id);
ALTER TABLE travel_visits ADD COLUMN plan_stop_id TEXT;
CREATE INDEX travel_visits_plan ON travel_visits(plan_id, visited_on DESC, id);
CREATE UNIQUE INDEX travel_visits_plan_stop ON travel_visits(plan_id, plan_stop_id) WHERE plan_stop_id IS NOT NULL AND plan_id IS NOT NULL;
