import type { TravelVisit } from './travel';

export const visitColumns = `v.id,v.place_id AS placeId,v.visited_on AS date,v.trip,v.note,v.revision,
 v.plan_id AS planId,v.plan_stop_id AS planStopId,p.title AS planTitle`;
export const tripVisits = (db: D1Database, id: string) => db.prepare(`SELECT ${visitColumns}
 FROM travel_visits v LEFT JOIN travel_plans p ON p.id=v.plan_id WHERE v.plan_id=? ORDER BY v.visited_on DESC,v.id`).bind(id).all<TravelVisit>();
