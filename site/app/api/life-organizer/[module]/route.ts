import { withAttachmentWrite } from '@/lib/assistant-attachment-holds';
import { z } from 'zod';
import { env } from '@/lib/space-env';
import { organizerDatabase, organizerFail as error, organizerHeaders as headers, organizerJson as json, petFilePrefix } from '@/lib/life-organizer-data';
import { removePrivateFiles } from '@/lib/private-file-storage';
import { smallBody } from '@/lib/bridge';
import { financeDate } from '@/lib/finance';
import { possessionDeadlines } from '@/lib/possessions-insights';
import type { PossessionSummary } from '@/lib/possessions';
import { legacyPetProfile, organizerId, petProfile, readPetEvents, scheduleFields, scheduleTiming, type ScheduleDue } from '@/lib/life-organizer';

export const dynamic='force-dynamic';

const modules={pets:'pet_profiles',schedule:'schedule_entries'} as const;
type Module=keyof typeof modules;
type Context={params:Promise<{module:string}>};
async function access(request:Request,context:Context,write=false) {
 const {module}=await context.params;
 if(module!=='pets'&&module!=='schedule') return error('找不到此模块。',404);
 const params=new URL(request.url).searchParams;
 const avatar=module==='pets'&&!write&&params.has('avatar');
 const db=await organizerDatabase(request,write,avatar);
 return db instanceof Response ? db : {db,module:module as Module,params,avatar};
}

function jpeg(value:string) {
 if(value.length>65536||!/^\/9j\/[A-Za-z0-9+/=]+$/.test(value)) return null;
 try {
  const bytes=Uint8Array.from(atob(value),letter=>letter.charCodeAt(0));
  return bytes.length>32&&bytes.at(-2)===255&&bytes.at(-1)===217 ? bytes : null;
 } catch { return null; }
}
const revision=z.number().int().nonnegative();
const write=z.object({action:z.literal('save'),id:organizerId,revision:revision.nullable(),writeId:organizerId});
const remove=z.object({action:z.literal('remove'),id:organizerId,revision});
const petWrite=write.extend({data:z.union([petProfile,legacyPetProfile]),avatar:z.string().max(65536).refine(value=>!!jpeg(value)).nullable().optional()}).strict();
const scheduleWrite=write.extend({data:scheduleFields}).strict();
const rescheduleWrite=write.extend({action:z.literal('reschedule'),revision,expectedWriteId:organizerId.optional(),timing:scheduleTiming}).strict();

async function reschedule(db:D1Database,{id,revision,writeId,timing,expectedWriteId}:z.infer<typeof rescheduleWrite>) {
 const current=await db.prepare("SELECT payload,revision,write_id FROM schedule_entries WHERE id=? AND kind='event' AND repeats='none'")
  .bind(id).first<{payload:string;revision:number;write_id:string}>();
 const stale=()=>error('这条日程已更新，请回到日程页重新选择。',409);
 if (current?.write_id===writeId&&current.revision===revision+1) return json({revision:current.revision});
 if (!current||current.revision!==revision||(expectedWriteId&&current.write_id!==expectedWriteId)) return stale();
 const next=scheduleFields.safeParse({...JSON.parse(current.payload),...timing});
 if (!next.success) return error('请核对日程日期和开始、结束时间。',400);
 const updated=await db.prepare("UPDATE schedule_entries SET local_date=?,payload=?,write_id=?,revision=revision+1 WHERE id=? AND revision=? AND kind='event' AND repeats='none' AND (? IS NULL OR write_id=?)")
  .bind(next.data.date,JSON.stringify(next.data),writeId,id,revision,expectedWriteId??null,expectedWriteId??null).run();
 if (updated.meta.changes) return json({revision:revision+1});
 const receipt=await db.prepare('SELECT revision FROM schedule_entries WHERE id=? AND write_id=? AND revision=?')
  .bind(id,writeId,revision+1).first();
 return receipt?json(receipt):stale();
}
type Row={id:string;payload:string;revision:number;hasPhoto?:number};

export async function GET(request:Request,context:Context) {
 const result=await access(request,context);
 if(result instanceof Response) return result;
 const {db,module,params,avatar}=result;
 if(avatar){
  const id=organizerId.safeParse(params.get('avatar'));
  if(!id.success) return error('图片编号无效。',400);
  const data=await db.prepare('SELECT avatar_jpeg FROM pet_profiles WHERE id=?').bind(id.data).first<string>('avatar_jpeg');
  const bytes=data&&jpeg(data);
  return bytes?new Response(bytes,{headers:{...headers,'Content-Type':'image/jpeg','Cross-Origin-Resource-Policy':'same-origin'}}):error('没有宠物照片。',404);
 }
 if(module==='pets'){
  const rows=await db.prepare('SELECT id,payload,revision,avatar_jpeg IS NOT NULL AS hasPhoto FROM pet_profiles ORDER BY created_at,id').all<Row>();
  return json(rows.results.map(({payload,hasPhoto,...row})=>{
   const profile=JSON.parse(payload);
   return {dewormedOn:'',dewormDue:'',...profile,events:readPetEvents(profile),...row,hasPhoto:!!hasPhoto};
  }));
 }
 const from=financeDate.safeParse(params.get('from')),to=financeDate.safeParse(params.get('to'));
 if(!from.success||!to.success||from.data>to.data||Date.parse(to.data)-Date.parse(from.data)>70*86400000) return error('请选择有效的日期范围。',400);
 const [start,end]=[from.data,to.data], past=params.get('past')==='1'?1:0;
 const [entries,subscriptions,possessions]=await db.batch([
  db.prepare(`SELECT id,payload,revision FROM schedule_entries WHERE (?=1 AND kind='task') OR (?=0 AND (local_date BETWEEN ? AND ? OR (repeats!='none' AND local_date<=?)))
   ORDER BY local_date,id`).bind(past,past,start,end,end),
  db.prepare("SELECT id,name,due_date AS date FROM finance_subscriptions WHERE state='active' AND due_date BETWEEN ? AND ?").bind(start,end),
  db.prepare("SELECT summary FROM possessions WHERE json_extract(summary,'$.status')='active' AND json_type(summary,'$.care')='object'"),
 ]);
 const due:ScheduleDue[]=(subscriptions.results as {id:string;date:string;name:string}[]).map(row=>({id:row.id,date:row.date,title:row.name,source:'subscriptions',kind:'订阅续费'}));
 for(const row of possessions.results as {summary:string}[]){
  const item=JSON.parse(row.summary) as PossessionSummary;
  for(const deadline of possessionDeadlines(item)) if(deadline.date>=start&&deadline.date<=end) {
   due.push({id:item.id+'-'+deadline.kind,date:deadline.date,title:item.name,source:'possessions',kind:deadline.label});
  }
 }
 return json({entries:(entries.results as Row[]).map(({payload,...row})=>({...JSON.parse(payload),...row})),due});
}

export async function POST(request:Request,context:Context){
 const result=await access(request,context,true);
 if(result instanceof Response) return result;
 const {db,module}=result,table=modules[module];
 const payload=await smallBody(request,module==='pets'?850000:80000).catch(()=>null);
 const deletion=remove.strict().safeParse(payload);
 if(deletion.success){
  const {id,revision}=deletion.data;
  const removeRecord=async()=>{
  const deleted=await db.prepare(`DELETE FROM ${table} WHERE id=? AND revision=?`).bind(id,revision).run();
  const remaining=!deleted.meta.changes&&await db.prepare(`SELECT id FROM ${table} WHERE id=?`).bind(id).first();
  if(remaining)return error('这条记录已更新，请刷新后重试。',409);
  if(module==='pets'&&env.BUCKET){
   try { await removePrivateFiles(env.BUCKET,petFilePrefix(id)); }
   catch { return error('附件暂未清理完成，请重试删除。',503); }
  }
  return json({ok:true});
  };
  return module==='pets'?withAttachmentWrite(db,petFilePrefix(id),removeRecord):removeRecord();
 }
 if(module==='pets'){
  const parsed=petWrite.safeParse(payload);
  if(!parsed.success) return error('请核对档案、照片和宠物事件。',400);
  const {id,revision,writeId,data,avatar}=parsed.data;
  if(revision===null) await db.prepare('INSERT INTO pet_profiles(id,payload,avatar_jpeg,write_id) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,JSON.stringify(data),avatar??null,writeId).run();
  else await db.prepare(`UPDATE pet_profiles SET payload=?,avatar_jpeg=CASE WHEN ?=1 THEN ? ELSE avatar_jpeg END,revision=revision+1,write_id=?
   WHERE id=? AND revision=? AND write_id<>? AND (?=1 OR json_type(payload,'$.events') IS NULL)`)
   .bind(JSON.stringify(data),Number(avatar!==undefined),avatar??null,writeId,id,revision,writeId,Number('events' in data)).run();
  const row=await db.prepare('SELECT revision,avatar_jpeg IS NOT NULL AS hasPhoto FROM pet_profiles WHERE id=? AND write_id=?').bind(id,writeId).first();
  return row?json({...row,hasPhoto:!!row.hasPhoto}):error('档案已更新，请刷新后重试。',409);
 }
 const timed=rescheduleWrite.safeParse(payload);
 if (timed.success) return reschedule(db,timed.data);
 const parsed=scheduleWrite.safeParse(payload);
 if(!parsed.success) return error('请检查标题、日期及时间。结束时间应晚于或等于开始时间。',400);
 const {id,revision,writeId,data}=parsed.data;
 const values=[data.date,data.kind,data.repeat,JSON.stringify(data),writeId,id];
 if(revision===null) await db.prepare('INSERT INTO schedule_entries(local_date,kind,repeats,payload,write_id,id) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(...values).run();
 else await db.prepare(`UPDATE schedule_entries SET local_date=?,kind=?,repeats=?,payload=CASE
  WHEN json_extract(?4,'$.repeat')!='none' AND json_type(?4,'$.skippedDates') IS NULL AND json_type(payload,'$.skippedDates')='array'
  THEN json_set(?4,'$.skippedDates',json_extract(payload,'$.skippedDates')) ELSE ?4 END,
  write_id=?,revision=revision+1 WHERE id=? AND revision=? AND write_id<>?`).bind(...values,revision,writeId).run();
 const row=await db.prepare('SELECT revision FROM schedule_entries WHERE id=? AND write_id=?').bind(id,writeId).first();
 return row?json(row):error('这条日程已更新，请刷新后重试。',409);
}
