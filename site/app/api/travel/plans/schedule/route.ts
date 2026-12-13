import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { occursOn, scheduleFields } from '@/lib/life-organizer';
import { activeTravelDraft } from '@/lib/travel-draft-data';
import { scheduleTimesOverlap } from '@/lib/schedule-conflicts';
import { readScheduleEvents } from '@/lib/life-organizer-data';
import { getTravelPlan, planDatabase, planError, planJson } from '@/lib/travel-plan-data';
import { planId, type SavedPlan } from '@/lib/travel-plan';
import { travelCalendarId } from '@/lib/travel-calendar-identity';
import type { TravelScheduleRow } from '@/lib/travel-schedule';

export const dynamic = 'force-dynamic';
const context = z.object({ trip: planId, revision: z.number().int().nonnegative() });
const command = context.extend({ stops: z.array(planId).min(1).max(40), expected:z.record(planId,z.string().regex(/^[a-f0-9]{64}$/)).optional() }).strict();

async function candidates(plan: SavedPlan) {
 return Promise.all(plan.days.flatMap(day => !day.date ? [] : day.stops.filter(stop=>!stop.timeNeedsReview&&(!plan.calendarReviewed||stop.kind!=='note'&&(!!stop.start||stop.locked))).map(async stop => ({
  stopId: stop.id, id: await travelCalendarId(plan.id, stop.id), data: scheduleFields.parse({
   title: stop.title, kind: 'event', date: day.date, repeat: 'none', start: stop.start,
   end: stop.start && stop.end >= stop.start ? stop.end : '', place: stop.address, done: false,
   note: ('旅行 · ' + plan.title + (stop.arriveBy ? '\n最晚到达 ' + stop.arriveBy : '') + (stop.note ? '\n' + stop.note : '')).slice(0, 1500),
  }),
 }))));
}

async function reviewRows(db:D1Database,rows:Awaited<ReturnType<typeof candidates>>):Promise<TravelScheduleRow[]>{
 if(!rows.length) return [];
 const dates=rows.map(row=>row.data.date).sort();
 const entries=await readScheduleEvents(db,dates[0],dates.at(-1));
 return Promise.all(rows.map(async ({id,stopId,data})=>{
  const conflicts=entries.filter(entry=>entry.id!==id&&occursOn(entry,data.date)&&scheduleTimesOverlap(entry,data))
   .sort((a,b)=>a.id.localeCompare(b.id));
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(conflicts.map(entry=>[entry.id,entry.revision]))));
  return {stopId,title:data.title,date:data.date,start:data.start,end:data.end,added:entries.some(entry=>entry.id===id),
   conflicts:conflicts.slice(0,5).map(entry=>entry.title),
   conflictSignature:Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join(''),
  };
 }));
}

export async function GET(request: Request) {
 const db = await planDatabase(request);
 if (db instanceof Response) return db;
 const params = new URL(request.url).searchParams;
 const parsed = context.safeParse({ trip: params.get('trip'), revision: Number(params.get('revision') ?? NaN) });
 if (!parsed.success) return planError('行程编号无效。', 400);
 const draft=params.get('draft')==='1';
 const stored=draft?await activeTravelDraft(db,parsed.data.trip):null;
 const plan=draft ? stored && {...stored.value.plan,id:stored.value.id,revision:stored.value.revision} : await getTravelPlan(db,parsed.data.trip);
 if (!plan || plan.revision !== parsed.data.revision) return planError('旅行已更新，请重新打开日程预览。', 409);
 return planJson(await reviewRows(db,await candidates(plan)));
}

export async function POST(request: Request) {
 const db = await planDatabase(request, true);
 if (db instanceof Response) return db;
 const parsed = command.safeParse(await smallBody(request, 8000).catch(() => null));
 if (!parsed.success) return planError('请选择 1 至 40 项安排。', 400);
 const { trip, revision, stops, expected } = parsed.data;
 const plan = await getTravelPlan(db, trip);
 if (!plan || plan.revision !== revision) return planError('旅行已更新，请重新打开日程预览。', 409);
 const selected = new Set(stops);
 const rows = (await candidates(plan)).filter(row => selected.has(row.stopId));
 if (rows.length !== selected.size) return planError('有安排已移除或没有日期，请重新选择。', 409);
 if(expected){
  const current=await reviewRows(db,rows);
  if(current.some(row=>!row.added&&expected[row.stopId]!==row.conflictSignature)){
   return planError('日程冲突有变化，请重新核对后再确认。',409);
  }
 }
 const statements = rows.map(({ id, data }) => db.prepare(`INSERT INTO schedule_entries(id,local_date,kind,repeats,payload,write_id)
  SELECT ?,?,'event','none',?,? WHERE EXISTS(SELECT 1 FROM travel_plans WHERE id=? AND revision=?) ON CONFLICT(id) DO NOTHING`)
  .bind(id, data.date, JSON.stringify(data), crypto.randomUUID(), trip, revision));
 const results = await db.batch<{ revision: number }>([...statements, db.prepare('SELECT revision FROM travel_plans WHERE id=?').bind(trip)]);
 if (results.at(-1)?.results[0]?.revision !== revision) return planError('旅行已更新，请重新打开日程预览。', 409);
 const added = results.slice(0, -1).reduce((sum, row) => sum + row.meta.changes, 0);
 return planJson({ added, existing: rows.length - added });
}
