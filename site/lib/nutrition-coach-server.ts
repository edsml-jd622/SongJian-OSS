import { env } from './space-env';
import { foodRevision } from './meal-composition';
import { defaultGoals, mealName, deviceToday, shiftMealDate, goalsSchema } from './meal-diary';
import { recordDetail } from './dashboard';
import type { LifeRecord } from './record';
import { mealCoverage, coachConfigSchema, defaultCoachConfig, normalizeWeights, targetAdvice, validateCoachResult, type IntakeDay } from './nutrition-coach';
import { serviceState } from './task-notify';
export const coachJSON=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
// Compared inside the same atomic batch as the target write. A sync, meal edit,
// completeness change or another target event cannot apply a stale recommendation.
export const coachGuardSQL=`SELECT json_object('records',(SELECT json_group_array(json_object('id',id,'date',date,'title',title,'status',status,'detail',detail)) FROM (SELECT id,date,title,status,detail FROM records WHERE kind='meal' AND date>=? AND date<=? ORDER BY date,id)),'marks',(SELECT json_group_array(json_object('date',date,'signature',signature)) FROM (SELECT date,signature FROM nutrition_coach_days WHERE date>=? AND date<=? ORDER BY date)),'gym',(SELECT write_id FROM open_gym_state WHERE id='profile'),'config',(SELECT revision FROM nutrition_coach_config WHERE id=1),'history',(SELECT id FROM nutrition_coach_history ORDER BY created_at DESC,rowid DESC LIMIT 1)) AS value`;
export async function coachOverview(timeZone:string){
 const db=env.DB!;const today=deviceToday(new Date(),timeZone),from=shiftMealDate(today,-55);
 const result=await db.batch<Record<string,unknown>>([
  db.prepare('SELECT value,revision,updated_at FROM nutrition_coach_config WHERE id=1'),
  db.prepare("SELECT value FROM meal_goals WHERE id='owner'"),
  db.prepare('SELECT id,kind,title,date,status,detail FROM records WHERE kind=\'meal\' AND date>=? AND date<=? ORDER BY date,id').bind(from,today),
  db.prepare('SELECT date,signature FROM nutrition_coach_days WHERE date>=? AND date<=?').bind(from,today),
  db.prepare('SELECT id,before_value,after_value,reason,source,created_at FROM nutrition_coach_history ORDER BY created_at DESC,rowid DESC LIMIT 20'),
  db.prepare("WITH profile AS (SELECT CASE WHEN state='@chunks' THEN (SELECT group_concat(data,'') FROM (SELECT data FROM open_gym_state_chunks WHERE write_id=s.write_id ORDER BY part)) ELSE state END AS payload,updated_at FROM open_gym_state s WHERE id='profile') SELECT json_extract(j.value,'$.d') AS d,json_extract(j.value,'$.w') AS w,json_extract(j.value,'$.t') AS t,json_extract(payload,'$.unit') AS unit,updated_at FROM profile,json_each(profile.payload,'$.bodyweight') j WHERE json_valid(payload) AND json_extract(j.value,'$.d')>=? AND json_extract(j.value,'$.d')<=? LIMIT 2000").bind(from,today),
  db.prepare(coachGuardSQL).bind(from,today,from,today),
  db.prepare("SELECT MAX(created_at) AS changed_at FROM nutrition_coach_history WHERE COALESCE(before_value,'')<>after_value")
 ]);
 const row=result[0].results[0] as {value:string;revision:number;updated_at:number}|undefined;
 const config=row?coachConfigSchema.parse(JSON.parse(row.value)):defaultCoachConfig;
 const expected=(result[1].results[0]?.value as string)??null,goals=expected?goalsSchema.parse(JSON.parse(expected)):defaultGoals;
 const records=result[2].results as unknown as LifeRecord[],marks=new Map(result[3].results.map(x=>[x.date,x.signature]));
 const days=await buildIntakeDays(records,marks,today,56,config.dailyMeals);

 const history=result[4].results as unknown as {id:string;before_value:string|null;after_value:string;reason:string;source:string;created_at:number}[];
 const rawWeights=result[5].results as unknown as {d:unknown;w:unknown;t:unknown;unit:unknown;updated_at:string}[],weights=normalizeWeights(rawWeights,rawWeights[0]?.unit,today);
 // Enabling or editing assistant preferences is not a change to intake. Existing
 // history is immediately usable; only an actual target write starts a cooldown.
 const since=(result[7].results[0]?.changed_at as number|null)??0;
 const advice=targetAdvice({config,goals,days,weights,today,since}),current=days.at(-1)!,options:[]=[];
 const currentValid=!current.unknown&&(current.meals===0||current.total!==null);
 const snapshot={focus:'intake-targets' as const,today,config,goals,days,weights,advice,options,currentValid};
 const hash=await foodRevision(JSON.stringify(snapshot));
 return {...snapshot,marks,hash,expected,revision:row?.revision??0,since,guard:result[6].results[0].value as string,syncedAt:rawWeights[0]?.updated_at??null,history:history.map(h=>({...h,before:h.before_value?JSON.parse(h.before_value):null,after:JSON.parse(h.after_value)}))};
}
export async function coachReady(){
 const status=await env.DB!.prepare("SELECT last_seen,ready,capabilities FROM bridge_status WHERE id='local'").first<{last_seen:number;ready:number;capabilities:string}>();
 const state=await serviceState('ai',!!status?.ready&&Date.now()-status.last_seen<90000,status?JSON.parse(status.capabilities):{});
 return state.ready&&state.capabilities.nutritionCoachVersion===1;
}
export async function coachBridge(action:string,data:Record<string,unknown>):Promise<Response|null>{
 if(!action.startsWith('coach-'))return null;
 const db=env.DB!,now=Date.now();
 if(action==='coach-claim'){
  if(data.version!==1)return coachJSON({error:'助手协议不匹配。'},400);
  await db.prepare('DELETE FROM nutrition_coach_jobs WHERE expires_at<=?').bind(now).run();
  await db.prepare("UPDATE nutrition_coach_jobs SET state='failed',error='分析超时，请重试。' WHERE expires_at<=? OR (state='processing' AND lease_until<=? AND attempts>=2)").bind(now,now).run();
  const job=await db.prepare("UPDATE nutrition_coach_jobs SET state='processing',attempts=attempts+1,lease_token=?,lease_until=? WHERE id=(SELECT id FROM nutrition_coach_jobs WHERE (state='queued' OR (state='processing' AND lease_until<=?)) AND attempts<2 AND expires_at>? ORDER BY created_at LIMIT 1) RETURNING id,input,lease_token").bind(crypto.randomUUID(),now+600000,now,now).first<{id:string;input:string;lease_token:string}>();
  return coachJSON({job:job?{id:job.id,lease_token:job.lease_token,input:JSON.parse(job.input)}:null});
 }
 if(typeof data.id!=='string'||typeof data.leaseToken!=='string')return coachJSON({error:'任务凭据无效。'},400);
 const job=await db.prepare('SELECT state,input,lease_until,expires_at FROM nutrition_coach_jobs WHERE id=? AND lease_token=?').bind(data.id,data.leaseToken).first<{state:string;input:string;lease_until:number;expires_at:number}>();
 if(job?.state==='done'&&action==='coach-complete')return coachJSON({ok:true});
 if(!job||job.state!=='processing'||job.lease_until<=now||job.expires_at<=now)return coachJSON({error:'任务租约已失效。'},409);
 if(action==='coach-heartbeat')await db.prepare("UPDATE nutrition_coach_jobs SET lease_until=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?").bind(now+600000,data.id,data.leaseToken,now,now).run();
 else if(action==='coach-fail')await db.prepare("UPDATE nutrition_coach_jobs SET state='failed',error='AI 暂未完成，可重试；记录与目标未改变。' WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?").bind(data.id,data.leaseToken,now,now).run();
 else if(action==='coach-complete'){
  let output;try{output=validateCoachResult(data.result,JSON.parse(job.input).options);}catch{return coachJSON({error:'AI 结果格式无效。'},400);}
  const saved=await db.prepare("UPDATE nutrition_coach_jobs SET state='done',result=?,error=NULL WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?").bind(JSON.stringify(output),data.id,data.leaseToken,now,now).run();
  if(!saved.meta.changes)return coachJSON({error:'任务租约已失效。'},409);
 }else return coachJSON({error:'未知助手操作。'},404);
 return coachJSON({ok:true});
}
export type CoachOverview=Omit<Awaited<ReturnType<typeof coachOverview>>,'guard'|'marks'>;

export async function buildIntakeDays(records: LifeRecord[], marks: Map<unknown, unknown>, today: string, length: number, expected?:readonly string[],currentDate=today): Promise<IntakeDay[]> {
 return Promise.all(Array.from({length},async(_,i)=>{const date=shiftMealDate(today,i-length+1),meals=records.filter(r=>r.date===date),signature=await foodRevision(JSON.stringify(meals));
  const values=meals.map(r=>{if(r.status!=='已完成')return null;const detail=recordDetail(r);if(detail.mealLibraryPending?.length)return null;const value=detail.analysis??(detail.composition?.entries.length===0&&detail.composition.proposals===undefined?{calories_kcal:0,protein_g:0,carbs_g:0,fat_g:0}:null);return value&&Object.keys(defaultGoals).every(key=>typeof value[key as keyof typeof defaultGoals]==='number'&&Number.isFinite(value[key as keyof typeof defaultGoals])&&value[key as keyof typeof defaultGoals]>=0)?value:null;}),valid=values.length>0&&values.every(Boolean),total=valid?Object.fromEntries(Object.keys(defaultGoals).map(key=>[key,Math.round(values.reduce((sum,x)=>sum+(x![key as keyof typeof defaultGoals]??0),0)*100)/100])) as typeof defaultGoals:null;
  const coverage=mealCoverage(meals.map(r=>mealName(r.title)),valid,date<currentDate,signature,marks.get(date),expected);
  return {date,signature,...coverage,meals:meals.length,total:coverage.unknown?null:coverage.mode==='fast'?{calories_kcal:0,protein_g:0,carbs_g:0,fat_g:0}:total};}));
}
