import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { financeDate } from '@/lib/finance';
import { getTravelPlan, planDatabase, planError, planJson } from '@/lib/travel-plan-data';
import { planId } from '@/lib/travel-plan';
import { countryCode, normalizePlaceName, type TravelPlace, type TravelVisit } from '@/lib/travel';
import { tripVisits, visitColumns } from '@/lib/travel-visit-data';

import { assistantWriteId } from '@/lib/assistant-write-context';
export const dynamic = 'force-dynamic';
const coordinates = z.object({
 latitude: z.number().min(-85).max(85), longitude: z.number().min(-180).max(180),
 country: countryCode, city: z.string().trim().max(100),
});
const command = z.object({
 trip: planId, revision: z.number().int().nonnegative(), entries: z.array(z.object({
  stop: planId, date: financeDate.nullable(),
  place: coordinates.optional(), existing: z.object({ id: planId, revision: z.number().int().nonnegative() }).optional(),
 }).refine(entry => !!entry.place !== !!entry.existing)).min(1).max(100),
}).refine(value => new Set(value.entries.map(entry => entry.stop)).size === value.entries.length &&
 new Set(value.entries.flatMap(entry => entry.existing ? [entry.existing.id] : [])).size === value.entries.filter(entry => entry.existing).length);

async function stableId(text: string) {
 const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 16);
 bytes[6] = (bytes[6] & 15) | 0x80;
 bytes[8] = (bytes[8] & 63) | 0x80;
 const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
 return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export async function GET(request: Request) {
 const db = await planDatabase(request);
 if (db instanceof Response) return db;
 const id = planId.safeParse(new URL(request.url).searchParams.get('trip'));
 if (!id.success) return planError('旅行编号无效。', 400);
 return planJson((await tripVisits(db, id.data)).results);
}

export async function POST(request: Request) {
 const db = await planDatabase(request, true);
 if (db instanceof Response) return db;
 const parsed = command.safeParse(await smallBody(request, 56000).catch(() => null));
 if (!parsed.success) return planError('请核对选中的安排、地点坐标和实际到访日期。', 400);
 const { trip, revision, entries } = parsed.data;
 const plan = await getTravelPlan(db, trip);
 if (!plan) return planError('请先保存旅行计划。', 404);
 if (plan.revision !== revision) return planError('旅行计划已更新，请重开计划后确认。', 409);
 const stops = new Map(plan.days.flatMap(day => day.stops.map(stop => [stop.id, stop] as const)));
 if (entries.some(entry => !stops.has(entry.stop))) return planError('有安排已移除，请重开计划后确认。', 409);
 const places = entries.some(entry => entry.place) ?
  (await db.prepare('SELECT id,name,latitude,longitude,country,city FROM travel_places').all<TravelPlace>()).results : [];
 const inputs = await Promise.all(entries.map(async entry => {
  if (entry.existing) {
   const prior=await db.prepare('SELECT plan_id FROM travel_visits WHERE id=? AND revision=?').bind(entry.existing.id,entry.existing.revision).first<{plan_id:string|null}>();
   return {...entry,visitId:entry.existing.id,priorPlan:prior?.plan_id??null};
  }
  const place = entry.place!;
  const name = stops.get(entry.stop)!.title;
  const nearby = places.find(row => normalizePlaceName(row.name) === normalizePlaceName(name) &&
   Math.abs(place.latitude - row.latitude) < 0.0002 &&
   Math.abs(((place.longitude - row.longitude + 540) % 360) - 180) < 0.0002 &&
   (!place.country || !row.country || place.country === row.country));
  return {
   ...entry, visitId: crypto.randomUUID(),
   placeId: nearby?.id ?? await stableId('travel-place:' + JSON.stringify([normalizePlaceName(name), place.latitude.toFixed(4), place.longitude.toFixed(4)])),
   name,
  };
 }));
 const job=assistantWriteId(request);
 const data = JSON.stringify(job?inputs.map(input=>({...input,job})):inputs);
 // All writes share the same eligibility check. A stale existing visit or plan skips the entire batch.
 // A stop already linked by a simultaneous confirmation counts as completed.
 const eligible = `EXISTS(SELECT 1 FROM travel_plans WHERE id=?2 AND revision=?3)
 AND NOT EXISTS (
  SELECT 1 FROM incoming i WHERE json_type(i.value,'$.existing')='object'
  AND NOT EXISTS(SELECT 1 FROM travel_visits v WHERE v.plan_id=?2 AND v.plan_stop_id=json_extract(i.value,'$.stop'))
  AND NOT EXISTS(
   SELECT 1 FROM travel_visits v WHERE v.id=json_extract(i.value,'$.existing.id')
   AND v.revision=json_extract(i.value,'$.existing.revision') AND v.plan_stop_id IS NULL
   AND (v.plan_id IS NULL OR v.plan_id=?2)
  )
 )${job?" AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=json_extract(?1,'$[0].job') AND json_extract(result,'$.appliedAt') IS NULL)":""}`;
 const incoming = 'WITH incoming AS (SELECT value FROM json_each(?1)) ';
 const writeId = crypto.randomUUID();
 const writes = await db.batch([
  ...(job?[db.prepare(incoming+`UPDATE private_assistant_jobs SET result=json_set(result,'$.newPlaces',json((SELECT json_group_array(DISTINCT json_extract(value,'$.placeId')) FROM incoming WHERE json_type(value,'$.placeId')='text' AND NOT EXISTS(SELECT 1 FROM travel_visits WHERE plan_id=?3 AND plan_stop_id=json_extract(incoming.value,'$.stop')) AND NOT EXISTS(SELECT 1 FROM travel_places WHERE id=json_extract(incoming.value,'$.placeId'))))) WHERE id=?2 AND json_extract(result,'$.appliedAt') IS NULL`).bind(data,job,trip)]:[]),
  db.prepare(incoming + `INSERT INTO travel_places(id,name,latitude,longitude,country,city)
   SELECT json_extract(i.value,'$.placeId'),json_extract(i.value,'$.name'),json_extract(i.value,'$.place.latitude'),
     json_extract(i.value,'$.place.longitude'),json_extract(i.value,'$.place.country'),json_extract(i.value,'$.place.city')
    FROM incoming i WHERE json_type(i.value,'$.place')='object' AND ${eligible}
      AND NOT EXISTS(SELECT 1 FROM travel_visits v WHERE v.plan_id=?2 AND v.plan_stop_id=json_extract(i.value,'$.stop'))
    ON CONFLICT(id) DO NOTHING`).bind(data, trip, revision),
  db.prepare(incoming + `UPDATE travel_visits AS v SET plan_id=?2,plan_stop_id=json_extract(i.value,'$.stop'),revision=v.revision+1,write_id=?4
   FROM incoming i WHERE v.id=json_extract(i.value,'$.existing.id') AND ${eligible}
    AND NOT EXISTS(SELECT 1 FROM travel_visits w WHERE w.plan_id=?2 AND w.plan_stop_id=json_extract(i.value,'$.stop'))`)
   .bind(data, trip, revision, writeId),
  db.prepare(incoming + `INSERT INTO travel_visits(id,place_id,visited_on,trip,note,write_id,plan_id,plan_stop_id)
   SELECT json_extract(i.value,'$.visitId'),json_extract(i.value,'$.placeId'),json_extract(i.value,'$.date'),?4,'',?5,?2,json_extract(i.value,'$.stop')
   FROM incoming i WHERE json_type(i.value,'$.place')='object' AND ${eligible}
    AND NOT EXISTS(SELECT 1 FROM travel_visits v WHERE v.plan_id=?2 AND v.plan_stop_id=json_extract(i.value,'$.stop'))
   ON CONFLICT DO NOTHING`).bind(data, trip, revision, plan.title.slice(0, 100), writeId),
  db.prepare(incoming + `SELECT ${visitColumns} FROM travel_visits v LEFT JOIN travel_plans p ON p.id=v.plan_id
   WHERE v.plan_id=?2 AND v.plan_stop_id IN (SELECT json_extract(value,'$.stop') FROM incoming)`).bind(data, trip),
  ...(job?[db.prepare(incoming+`UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?2,'$.editUndo',json_object('before',json((SELECT json_group_array(json_object('id',v.id,'revision',v.revision,'existing',json_type(i.value,'$.existing') IS NOT NULL,'priorPlan',json_extract(i.value,'$.priorPlan'))) FROM incoming i JOIN travel_visits v ON v.id=json_extract(i.value,'$.visitId') AND v.write_id=?3)),'stamp',?3,'places',json_extract(result,'$.newPlaces'))) WHERE id=?4 AND json_extract(result,'$.appliedAt') IS NULL AND EXISTS(SELECT 1 FROM travel_visits WHERE write_id=?3)`).bind(data,Date.now(),writeId,job)]:[]),
 ]);
 const saved=writes[job?4:3];
 const visits = saved.results as TravelVisit[];
 return visits.length === entries.length ? planJson(visits) : planError('有足迹或行程已更新，请重新打开后确认。', 409);
}
