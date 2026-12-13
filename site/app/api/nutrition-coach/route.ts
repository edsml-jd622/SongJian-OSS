import {readMark} from '@/lib/meal-day';
import { z } from 'zod';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { coachConfigSchema, coachDate, dietHistoryEvidence } from '@/lib/nutrition-coach';
import { coachOverview, coachJSON, coachReady, coachGuardSQL } from '@/lib/nutrition-coach-server';
import { shiftMealDate } from '@/lib/meal-diary';
import { wakeService } from '@/lib/task-notify';
export const dynamic='force-dynamic';
function zone(request:Request){const value=new URL(request.url).searchParams.get('tz')??'Europe/London';new Intl.DateTimeFormat('en',{timeZone:value}).format();return value;}
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('settings'),config:coachConfigSchema,revision:z.number().int().nonnegative()}).strict(),
 z.object({action:z.literal('batchComplete'),hash:z.string().length(64),dates:z.array(coachDate).min(1).max(14)}).strict(),
 z.object({action:z.literal('skipMeal'),hash:z.string().length(64),date:coachDate,meal:z.string().min(1).max(8)}).strict(),
 z.object({action:z.literal('complete'),date:coachDate,signature:z.string().length(64),complete:z.boolean()}).strict(),
 z.object({action:z.literal('analyze'),id:z.string().uuid(),hash:z.string().length(64)}).strict(),
 z.object({action:z.literal('apply'),hash:z.string().length(64),expected:z.string().max(1000).nullable()}).strict(),
 z.object({action:z.literal('undo'),id:z.string().uuid(),expected:z.string().max(1000).nullable()}).strict()
]);
export async function GET(request:Request){
 const denied=await authorize(request);if(denied)return denied;if(!env.DB)return coachJSON({error:'数据库不可用。'},503);
 let tz;try{tz=zone(request);}catch{return coachJSON({error:'时区无效。'},400);}
 const view=await coachOverview(tz),now=Date.now();
 await env.DB.prepare('DELETE FROM nutrition_coach_jobs WHERE expires_at<=?').bind(now).run();
 const job=await env.DB.prepare('SELECT id,state,result,error FROM nutrition_coach_jobs WHERE snapshot_hash=? AND expires_at>? ORDER BY created_at DESC,rowid DESC LIMIT 1').bind(view.hash,now).first<{id:string;state:string;result:string|null;error:string|null}>();
 const previous=job&&job.state!=='done'?await env.DB.prepare("SELECT result FROM nutrition_coach_jobs WHERE snapshot_hash=? AND state='done' AND expires_at>? ORDER BY created_at DESC,rowid DESC LIMIT 1").bind(view.hash,now).first<{result:string}>():null;
 const {guard,marks,...publicView}=view;
 return coachJSON({...publicView,ready:await coachReady(),previousResult:previous?JSON.parse(previous.result):null,job:job?{...job,result:job.result?JSON.parse(job.result):null}:null});
}
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;if(!env.DB)return coachJSON({error:'数据库不可用。'},503);
 const input=schema.safeParse(await smallBody(request).catch(()=>null));if(!input.success)return coachJSON({error:'请求无效，请刷新后重试。'},400);
 let tz;try{tz=zone(request);}catch{return coachJSON({error:'时区无效。'},400);}
 const data=input.data,db=env.DB,now=Date.now();
 const scope=request.headers.get('X-Private-Space');
 if(scope!==null&&scope!==(currentSpace()?.id??'owner'))return coachJSON({error:'私人空间已改变，请刷新页面。'},409);
 if(data.action==='settings'){
  if(data.config.enabled&&(!data.config.eligible||!data.config.heightCm))return coachJSON({error:'请先填写身高并确认助手适用条件。'},400);
  const value=JSON.stringify(data.config),saved=data.revision===0?await db.prepare('INSERT INTO nutrition_coach_config(id,value,revision,updated_at) VALUES(1,?,1,?) ON CONFLICT DO NOTHING').bind(value,now).run():await db.prepare('UPDATE nutrition_coach_config SET value=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=?').bind(value,now,data.revision).run();
  return saved.meta.changes?coachJSON({ok:true}):coachJSON({error:'设置已在别处更新，请刷新。'},409);
 }
 const view=await coachOverview(tz);
 const mark=(date:string,signature:string)=>{
  const previous=view.marks.get(date) as string|undefined;
  if(previous===undefined)return db.prepare('INSERT INTO nutrition_coach_days(date,signature,updated_at) VALUES(?,?,?) ON CONFLICT DO NOTHING').bind(date,signature,now);
  const next=previous.startsWith('day:')?'day:'+JSON.stringify({...readMark(previous),prior:signature}):signature;
  return db.prepare('UPDATE nutrition_coach_days SET signature=?,updated_at=? WHERE date=? AND signature=?').bind(next,now,date,previous)
 };
 const changed=()=>coachJSON({error:'饮食状态已变化，请刷新。'},409);
 if(data.action==='batchComplete'||data.action==='skipMeal'){
  if(view.hash!==data.hash)return coachJSON({error:'饮食记录已更新，请刷新。'},409);
  if(data.action==='skipMeal'){
   const day=view.days.find(d=>d.date===data.date);
   if(!day?.total||day.date>=view.today||day.complete||!day.missing?.includes(data.meal))return coachJSON({error:'请核对日期和餐次。'},400);
   if(!(await mark(day.date,['skip',day.signature,...day.skipped??[],data.meal].join(':')).run()).meta.changes)return changed();
  }else{
   const days=view.days.filter(d=>data.dates.includes(d.date)&&d.total&&d.meals&&d.date<view.today&&!d.complete);
   if(days.length!==data.dates.length)return coachJSON({error:'请选择已有营养记录且未确认的日期。'},400);
   if((await db.batch(days.map(d=>mark(d.date,d.signature)))).some(r=>!r.meta.changes))return changed();
  }
  return coachJSON({ok:true});
 }
 if(data.action==='complete'){
  const day=view.days.find(x=>x.date===data.date);if(!day||day.signature!==data.signature)return coachJSON({error:'餐食已更新，请刷新后再确认。'},409);
  if(day.unknown||day.mode==='fast')return coachJSON({error:'请先恢复正常记录。'},409);
  if(data.complete&&(!day.meals||!day.total))return coachJSON({error:'请先补全餐食及其营养后再确认完整。'},400);
  if(!(await mark(data.date,data.complete?data.signature:'no:'+data.signature).run()).meta.changes)return changed();
  return coachJSON({ok:true});
 }
 if(data.action==='analyze'){
  if(!view.config.enabled||!view.config.eligible)return coachJSON({error:'请先开启饮食助手。'},400);
  if(data.hash!==view.hash)return coachJSON({error:'记录或目标已变化，请刷新建议。'},409);
  await db.prepare('DELETE FROM nutrition_coach_jobs WHERE expires_at<=?').bind(now).run();
  const old=await db.prepare('SELECT snapshot_hash FROM nutrition_coach_jobs WHERE id=?').bind(data.id).first<{snapshot_hash:string}>();if(old)return old.snapshot_hash===view.hash?coachJSON({id:data.id}):coachJSON({error:'请求标识已使用。'},409);
  const active=await db.prepare("SELECT id FROM nutrition_coach_jobs WHERE snapshot_hash=? AND state IN ('queued','processing') AND expires_at>? ORDER BY created_at DESC,rowid DESC LIMIT 1").bind(view.hash,now).first<{id:string}>();
  if(active)return coachJSON({id:active.id,reused:true},202);
  if(!await coachReady())return coachJSON({error:'饮食 AI 尚未就绪，趋势和规则建议仍可查看。'},503);
  // Only aggregates, user exclusions and bounded library options go to the existing local bridge.
  const current=view.days.at(-1)!;
  const payload={focus:'intake-targets',goal:view.config.mode,trend:view.advice,goals:view.goals,nextTargets:view.advice.proposed??view.goals,targetState:view.advice.proposed?'proposed':'hold',macroPolicy:'蛋白质和脂肪沿用用户设置的基准，热量小幅调整时通过碳水调整；数据不足时仅展示当前目标，不声称已校准。',dietHistory:dietHistoryEvidence(view.days,view.today),current:{date:current.date,total:current.total,meals:current.meals,confirmedComplete:current.complete},currentValid:view.currentValid,options:[]};
  const inserted=await db.prepare("INSERT INTO nutrition_coach_jobs(id,date,snapshot_hash,input,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM nutrition_coach_jobs WHERE state IN ('queued','processing') AND expires_at>?)<2 AND NOT EXISTS(SELECT 1 FROM nutrition_coach_jobs WHERE snapshot_hash=? AND state IN ('queued','processing') AND expires_at>?) ON CONFLICT(id) DO NOTHING").bind(data.id,view.today,view.hash,JSON.stringify(payload),now,now+1800000,now,view.hash,now).run();
  if(!inserted.meta.changes){
   const raced=await db.prepare("SELECT id,snapshot_hash FROM nutrition_coach_jobs WHERE (id=? OR (snapshot_hash=? AND state IN ('queued','processing'))) AND expires_at>? ORDER BY created_at DESC,rowid DESC LIMIT 1").bind(data.id,view.hash,now).first<{id:string;snapshot_hash:string}>();
   if(raced)return raced.snapshot_hash===view.hash?coachJSON({id:raced.id,reused:true},202):coachJSON({error:'请求标识已使用。'},409);
   return coachJSON({error:'当前分析任务较多，请等待进行中的分析完成后重试。'},429);
  }
  await wakeService('ai').catch(()=>{});return coachJSON({id:data.id},202);
 }
 if(data.action==='apply'&&(data.hash!==view.hash||!view.advice.proposed))return coachJSON({error:'建议已变化或暂不需要调整，请刷新。'},409);
 if(data.expected!==view.expected)return coachJSON({error:'摄入目标已更新，请刷新。'},409);
 const latest=view.history[0];
 if(data.action==='undo'&&(!latest||latest.id!==data.id||latest.source!=='coach'||!latest.before||latest.after_value!==view.expected))return coachJSON({error:'仅可撤销尚未被其他修改覆盖的最近一次助手调整。'},409);
 const proposed=data.action==='apply'?view.advice.proposed!:latest!.before!,value=JSON.stringify(proposed),id=crypto.randomUUID(),reason=data.action==='apply'?view.advice.reason:'撤销上一次助手调整',source=data.action==='apply'?'coach':'undo';
 const from=shiftMealDate(view.today,-55),guard=`(${coachGuardSQL})=?`;
 const write=data.expected===null?db.prepare(`INSERT INTO meal_goals(id,value) SELECT 'owner',? WHERE ${guard} ON CONFLICT DO NOTHING`).bind(value,from,view.today,from,view.today,view.guard):db.prepare(`UPDATE meal_goals SET value=? WHERE id='owner' AND value=? AND ${guard}`).bind(value,data.expected,from,view.today,from,view.today,view.guard);
 const result=await db.batch([write,db.prepare('INSERT INTO nutrition_coach_history(id,before_value,after_value,reason,source,created_at,effective_date) SELECT ?,?,?,?,?,?,? WHERE changes()=1').bind(id,view.expected??JSON.stringify(view.goals),value,reason,source,now,view.today)]);
 return result[0].meta.changes?coachJSON({ok:true,id,expected:value}):coachJSON({error:'目标或设置已更新，请刷新。'},409);
}
