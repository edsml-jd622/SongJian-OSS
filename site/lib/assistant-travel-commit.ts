import { z } from 'zod';
import { scheduleFields, type ScheduleInput, occursOn } from './life-organizer';
import { readScheduleEvents } from './life-organizer-data';
import { scheduleTimesOverlap } from './schedule-conflicts';
import { travelCalendarId } from './travel-calendar-identity';
import { travelPlan, type PlanChange, type PlanDay, type SavedPlan } from './travel-plan';
import { reviewTravelEdit } from './travel-edit-review';
import type { AssistantActivity, TravelCalendarOption } from './assistant-activity';

type CalendarRow={ id:string; revision:number; write_id:string; payload:string };
const previousFields=scheduleFields;
type CalendarChange={index:number; id:string; data:ScheduleInput; before:CalendarRow|null};
type Receipt={id:string; trip_id:string; title:string; day_title:string; local_date:string|null; request_key:string;
 before_plan:string; calendar:string; details:string; revision:number; execution:string; created_at:number; undone_at:number|null};
const snapshotSQL = `SELECT json_group_array(json_array(id,revision,write_id)) AS snapshot FROM (
 SELECT id,revision,write_id FROM schedule_entries WHERE kind='event' AND
 (local_date=? OR (repeats<>'none' AND local_date<?)) ORDER BY id)`;
export async function travelCommitReview(db:D1Database,trip:SavedPlan,day:PlanDay,revised:PlanDay,changes:PlanChange[],newIds:string[]){
 const date=day.date;
 const snapshot=date?await db.prepare(snapshotSQL).bind(date,date).first<string>('snapshot'):null;
 const basic=await reviewTravelEdit(db,day,revised,changes);
 let add=0;
 const rows=await Promise.all(changes.map(async (change,index):Promise<CalendarChange|null>=>{
  const stopId=change.action==='add'?newIds[add++]:change.id;
  const stop=revised.stops.find(item=>item.id===stopId);
  if (!date||!stop||stop.kind==='note'||!stop.start||stop.timeNeedsReview||stop.end&&stop.end<stop.start) return null;
  const id=await travelCalendarId(trip.id,stop.id);
  const before=await db.prepare('SELECT id,revision,write_id,payload FROM schedule_entries WHERE id=?').bind(id).first<CalendarRow>();
  const previous=before?previousFields.safeParse(JSON.parse(before.payload)):undefined;
  if (previous&&(!previous.success||previous.data.kind!=='event'||previous.data.repeat!=='none')) return null;
  const data=scheduleFields.parse({title:stop.title,kind:'event',date,start:stop.start,end:stop.end,place:stop.address,
   note:previous?.success?previous.data.note:('旅行 · '+trip.title+(stop.note?'\n'+stop.note:'')).slice(0,1500),repeat:'none',done:false});
  return {index,id,data,before};
 }));
 const calendar=rows.filter((value):value is CalendarChange=>value!==null);
 const events=date&&calendar.length?await readScheduleEvents(db,date):[];
 const options:TravelCalendarOption[]=calendar.map(({index,data,before})=>{
  const previous=before?previousFields.parse(JSON.parse(before.payload)):undefined;
  return {index,title:data.title,date:data.date,start:data.start,end:data.end,
   ...(previous?{previous:{title:previous.title,date:previous.date,start:previous.start,end:previous.end}}:{})};
 });
 const prefixes=calendar.map(row=>row.data.title+'与日程重叠 · ');
 const conflicts=calendar.flatMap((row,index)=>{
  const others=events.filter(event=>event.id!==row.id&&occursOn(event,row.data.date)&&scheduleTimesOverlap(event,row.data));
  return others.length?[prefixes[index]+others.slice(0,5).map(event=>event.title).join('、')]:[];
 });
 const warnings=basic.warnings.filter(item=>!prefixes.some(prefix=>item.startsWith(prefix)));
 const raw=JSON.stringify([basic.signature,snapshot,calendar.map(row=>[row.index,row.id,row.before?.revision,row.before?.write_id])]);
 const signature=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 const details=changes.map(change=>{
  const prior=day.stops.find(stop=>stop.id===change.id);
  if(change.action==='add')return '新增 · '+[change.title,change.start,change.end,change.address].filter(Boolean).join(' · ');
  if(change.action==='remove')return '删除 · '+prior?.title;
  const fields=[['title','标题'],['start','开始'],['end','结束'],['arriveBy','最晚到达'],['address','地点'],['note','备注'],['kind','类型']] as const;
  const revisedValues=fields.flatMap(([key,label])=>change[key]===undefined?[]:[label+' '+(prior?.[key]||'未填')+' → '+(change[key]||'未填')]);
  return '修改 · '+prior?.title+(revisedValues.length?' · '+revisedValues.join('，'):'');
 });
 return { calendar, snapshot, details, view:{...basic,signature:Array.from(new Uint8Array(signature),value=>value.toString(16).padStart(2,'0')).join(''),
  calendar:options,warnings:[...new Set([...warnings,...conflicts])].slice(0,16)} };
}

export async function getTravelReceipt(db:D1Database,id:string) {
 return db.prepare('SELECT * FROM assistant_travel_receipts WHERE id=?').bind(id).first<Receipt>();
}

export async function commitTravelEdit(db:D1Database,before:SavedPlan,after:string,day:PlanDay,review:Awaited<ReturnType<typeof travelCommitReview>>,selected:number[],id:string,key:string) {
 const calendar=review.calendar.filter(row=>selected.includes(row.index));
 if(selected.length!==calendar.length) return null;
 const calendarNotes=calendar.map(row=>{
  const previous=row.before?previousFields.parse(JSON.parse(row.before.payload)):undefined;
  const label=(value:ScheduleInput)=>[value.title,value.date,value.start,value.end].filter(Boolean).join(' ');
  return previous?'日程更新 · '+label(previous)+' → '+label(row.data):'日程新增 · '+label(row.data);
 });
 const attempt=crypto.randomUUID(), now=Date.now();
 const checks=calendar.map(row=>row.before
  ? 'EXISTS (SELECT 1 FROM schedule_entries WHERE id=? AND revision=? AND write_id=?)'
  : 'NOT EXISTS (SELECT 1 FROM schedule_entries WHERE id=?)');
 const bindings=calendar.flatMap(row=>row.before?[row.id,row.before.revision,row.before.write_id]:[row.id]);
 const guard='EXISTS (SELECT 1 FROM assistant_travel_receipts WHERE id=? AND execution=?)';
 const preconditions=['EXISTS (SELECT 1 FROM travel_plans WHERE id=? AND revision=?)',
  ...(day.date?['('+snapshotSQL+')=?']:[]),...checks];
 const snapshot=day.date?[day.date,day.date,review.snapshot]:[];
 const changes=calendar.map(row=>row.before?db.prepare(
  'UPDATE schedule_entries SET local_date=?,payload=?,write_id=?,revision=revision+1 WHERE id=? AND '+guard,
 ).bind(row.data.date,JSON.stringify(row.data),id,row.id,id,attempt)
 :db.prepare("INSERT INTO schedule_entries(id,local_date,kind,repeats,payload,write_id) SELECT ?,?,'event','none',?,? WHERE "+guard)
  .bind(row.id,row.data.date,JSON.stringify(row.data),id,id,attempt));
 await db.batch([
  db.prepare(`INSERT INTO assistant_travel_receipts(id,trip_id,title,day_title,local_date,request_key,before_plan,calendar,details,revision,execution,created_at)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE `+preconditions.join(' AND ')+' ON CONFLICT(id) DO NOTHING')
   .bind(id,before.id,before.title,day.title,day.date,key,JSON.stringify(travelPlan.parse(before)),JSON.stringify(calendar),JSON.stringify([...review.details,...calendarNotes]),before.revision+1,attempt,now,
    before.id,before.revision,...snapshot,...bindings),
  db.prepare('UPDATE travel_plans SET payload=?,revision=revision+1,write_id=?,updated_at=? WHERE id=? AND '+guard)
   .bind(after,id,new Date(now).toISOString(),before.id,id,attempt),
  ...changes,
 ]);
 const row=await getTravelReceipt(db,id);
 return row&&row.undone_at===null&&row.request_key===key&&row.trip_id===before.id?{revision:row.revision,synced:calendar.length}:null;
}

const calendarReceipt = z.array(z.object({id:z.string().uuid(),before:z.object({
 id:z.string(),revision:z.number(),write_id:z.string(),payload:z.string(),
 }).nullable(),data:scheduleFields,index:z.number()}));
export async function undoTravelEdit(db:D1Database,id:string) {
 const row=await getTravelReceipt(db,id);
 if(!row) return null;
 if(row.undone_at!==null)return true;
 const calendar=calendarReceipt.parse(JSON.parse(row.calendar));
 const attempt=crypto.randomUUID(),now=Date.now();
 const guard='EXISTS (SELECT 1 FROM assistant_travel_receipts WHERE id=? AND execution=?)';
 const checks=calendar.map(()=>'EXISTS (SELECT 1 FROM schedule_entries WHERE id=? AND revision=? AND write_id=?)');
 const bindings=calendar.flatMap(item=>[item.id,item.before?item.before.revision+1:0,id]);
 await db.batch([
  db.prepare('UPDATE assistant_travel_receipts SET undone_at=?,execution=? WHERE id=? AND undone_at IS NULL AND '
   +'EXISTS (SELECT 1 FROM travel_plans WHERE id=? AND revision=? AND write_id=?)'+(checks.length?' AND '+checks.join(' AND '):''))
   .bind(now,attempt,id,row.trip_id,row.revision,id,...bindings),
  db.prepare('UPDATE travel_plans SET payload=?,revision=revision+1,write_id=?,updated_at=? WHERE id=? AND '+guard)
   .bind(row.before_plan,attempt,new Date(now).toISOString(),row.trip_id,id,attempt),
  ...calendar.map(item=>item.before?
   db.prepare('UPDATE schedule_entries SET local_date=?,payload=?,revision=revision+1,write_id=? WHERE id=? AND '+guard)
    .bind(previousFields.parse(JSON.parse(item.before.payload)).date,item.before.payload,attempt,item.id,id,attempt)
   :db.prepare('DELETE FROM schedule_entries WHERE id=? AND '+guard).bind(item.id,id,attempt)),
 ]);
 return (await getTravelReceipt(db,id))?.undone_at!=null;
}

export async function travelActivities(db:D1Database):Promise<AssistantActivity[]>{
 const entries=await db.prepare(`SELECT r.id,r.trip_id,r.title,r.day_title,r.local_date,r.created_at,r.undone_at,r.details,
  json_array_length(r.calendar) AS calendar_count,
  (r.undone_at IS NULL AND p.revision=r.revision AND p.write_id=r.id AND NOT EXISTS(
   SELECT 1 FROM json_each(r.calendar) item LEFT JOIN schedule_entries s ON s.id=json_extract(item.value,'$.id')
   WHERE s.id IS NULL OR s.write_id<>r.id OR s.revision<>COALESCE(json_extract(item.value,'$.before.revision')+1,0)
  )) AS undoable
  FROM assistant_travel_receipts r LEFT JOIN travel_plans p ON p.id=r.trip_id ORDER BY r.created_at DESC,r.id DESC LIMIT 24`).all<{
  id:string;trip_id:string;title:string;day_title:string;local_date:string|null;created_at:number;undone_at:number|null;calendar_count:number;undoable:number|null;details:string}>();
 return entries.results.map(row=>({kind:'travel',id:row.id,tripId:row.trip_id,title:row.title,dayTitle:row.day_title,date:row.local_date,
  createdAt:row.created_at,undone:row.undone_at!==null,undoable:row.undoable===1,calendarCount:row.calendar_count,details:JSON.parse(row.details) as string[]}));
}
