import { occursOn, organizerId, scheduleTiming } from '@/lib/life-organizer';
import { organizerDatabase, organizerFail, organizerJson, readScheduleEvents } from '@/lib/life-organizer-data';
import { scheduleTimesOverlap, type ScheduleConflicts } from '@/lib/schedule-conflicts';

export const dynamic='force-dynamic';
const query=scheduleTiming.extend({exclude:organizerId.optional()}).refine(
 ({start,end})=>!end||!!start&&end>=start,
);

export async function GET(request:Request) {
 const db=await organizerDatabase(request);
 if (db instanceof Response) return db;
 const params=new URL(request.url).searchParams;
 const input=query.safeParse({
  date:params.get('date'),start:params.get('start')??'',end:params.get('end')??'',exclude:params.get('exclude')??undefined,
 });
 if (!input.success) return organizerFail('请核对日程日期和时间。',400);
 const candidate=input.data;
 const conflicts=(await readScheduleEvents(db,candidate.date))
  .filter(entry=>entry.id!==candidate.exclude&&occursOn(entry,candidate.date)&&scheduleTimesOverlap(entry,candidate))
  .sort((a,b)=>a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
 const rows=conflicts.map(({id,title,start,end})=>({id,title,start,end}));
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(rows)));
 const signature=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 const result:ScheduleConflicts={count:rows.length,rows:rows.slice(0,5),signature};
 return organizerJson(result);
}
