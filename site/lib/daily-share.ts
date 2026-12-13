import { z } from 'zod';
import { compositionSchema, compositionTotals, nutritionSchema } from './meal-composition.ts';
import { mealSchema } from './meal.ts';
import { sessionSchema, trainingDate, elapsedSeconds } from './training.ts';
import type { LifeRecord } from './record';

export const shareId = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const shareRecordId = z.string().uuid().or(z.string().regex(/^opengym-[a-f0-9-]{36}$/));
const shareSelectionBase = z.object({ date: trainingDate, recordIds: z.array(shareRecordId).min(1).max(60), details: z.boolean() }).strict();
const distinctRecords = (v: { recordIds: string[] }) => new Set(v.recordIds).size === v.recordIds.length;
export const shareSelection = shareSelectionBase.refine(distinctRecords, '记录不可重复');
export const shareCreate = shareSelectionBase.extend({ expected: z.string().regex(/^[a-f0-9]{64}$/), requestId: z.string().uuid(), expiresDays: z.union([z.literal(1),z.literal(7),z.literal(30),z.literal(0)]) }).strict().refine(distinctRecords, '记录不可重复');
export type ShareSelection = z.infer<typeof shareSelection>;
const number = z.number().finite().nonnegative().max(6_000_000);
const nutrients = z.object({calories_kcal:number,protein_g:number,carbs_g:number,fat_g:number}).strict();
const set = z.object({ weight: number.nullable(), reps: number.nullable(), seconds: number.nullable(), distance: number.nullable(), warmup: z.boolean() }).strict();
const meal = z.object({ title: z.string().max(200), nutrition: nutritionSchema.nullable(), foods: z.array(z.object({name:z.string().max(100),quantity:number,unit:z.string().max(20)}).strict()).max(30) }).strict();
const workout = z.object({ title:z.string().max(200), minutes:number.nullable(), energyKcal:number.nullable(), exercises:z.array(z.object({name:z.string().max(100),measure:z.enum(['weight','assisted','bodyweight','duration']),loadLabel:z.string().max(30),sets:z.array(set).max(30)}).strict()).max(40) }).strict();
export const dailySnapshotSchema = z.object({version:z.literal(1),date:trainingDate,details:z.boolean(),meals:z.array(meal).max(60),workouts:z.array(workout).max(60),nutrition:nutrients.nullable(),measuredMeals:z.number().int().nonnegative(),workoutMinutes:number.nullable()}).strict();
export type DailySnapshot = z.infer<typeof dailySnapshotSchema>;
export type ShareMeal = DailySnapshot['meals'][number];
export type ShareWorkout = DailySnapshot['workouts'][number];
export type ShareCandidate = {id:string;kind:'meal'|'fitness';title:string};
const measured = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000 ? value : null;
// Explicit allowlist. Never spread a private record, action or food definition
// into a share: notes, images, timestamps, library IDs and health stay private.
export function projectShareRecord(record: LifeRecord, date: string, details: boolean): {kind:'meal';value:ShareMeal}|{kind:'fitness';value:ShareWorkout}|null {
 if(record.date!==date||record.status!=='已完成'||!['meal','fitness'].includes(record.kind))return null;
 let d;try{d=JSON.parse(record.detail);}catch{return null;}
 if(!d||typeof d!=='object'||Array.isArray(d))return null;
 const title=record.title.slice(0,200);
 if(record.kind==='meal'){
  if(d.mealReanalyzing||d.composition?.proposals!==undefined)return null;
  let nutrition:ShareMeal['nutrition']=null,foods:ShareMeal['foods']=[];
  if(d.composition){
   const parsed=compositionSchema.safeParse({version:d.composition.version,entries:d.composition.entries,analysisImageIds:d.composition.analysisImageIds});
   if(!parsed.success)return null;
   nutrition=d.mealLibraryPending?.length ? null : compositionTotals(parsed.data.entries);
   if(details)foods=parsed.data.entries.map(e=>({name:e.food.name,quantity:e.quantity,unit:e.food.basis.unit}));
  }else if(d.analysis){
   const parsed=mealSchema.safeParse(d.analysis);if(!parsed.success)return null;
   const a=parsed.data;nutrition={calories_kcal:a.calories_kcal,protein_g:a.protein_g,carbs_g:a.carbs_g,fat_g:a.fat_g};
   if(details)foods=a.foods.map(food=>({name:food.name,quantity:food.estimated_grams,unit:'g'}));
  }
  return {kind:'meal',value:{title,nutrition,foods}};
 }
 let minutes=measured(d.minutes),exercises:ShareWorkout['exercises']=[];
 if(d.training){
  const parsed=sessionSchema.safeParse(d.training);
  if(!parsed.success||parsed.data.state!=='completed'||parsed.data.date!==date)return null;
  const s=parsed.data;minutes=Math.round(elapsedSeconds(s)/60);
  if(details)exercises=s.exercises.map(e=>({name:e.action.name,measure:e.action.measure,loadLabel:e.action.loadLabel,sets:e.sets.filter(s=>s.done).map(s=>({weight:['weight','assisted'].includes(e.action.measure)?s.weight:null,reps:e.action.measure!=='duration'?s.reps:null,seconds:e.action.measure==='duration'?s.seconds:null,distance:e.action.type==='running'?s.distance:null,warmup:s.warmup}))})).filter(e=>e.sets.length>0);
 }
 return {kind:'fitness',value:{title,minutes,energyKcal:measured(d.energyKcal),exercises}};
}
export function shareCandidates(records: LifeRecord[], date: string): ShareCandidate[] {
 return records.flatMap(record=>{const projected=projectShareRecord(record,date,false);return projected?[{id:record.id,kind:projected.kind,title:projected.value.title}]:[];});
}
export function makeDailySnapshot(records: LifeRecord[], selection: ShareSelection): DailySnapshot {
 const checked=shareSelection.parse(selection),ids=new Set(checked.recordIds);
 const selected=records.filter(record=>ids.has(record.id)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
 if(selected.length!==ids.size)throw Error('部分记录已变化或尚未同步，请重新选择并预览。');
 const meals:ShareMeal[]=[],workouts:ShareWorkout[]=[];
 for(const record of selected){const projected=projectShareRecord(record,checked.date,checked.details);if(!projected)throw Error('部分记录尚未完成或已变化，请重新选择并预览。');if(projected.kind==='meal')meals.push(projected.value);else workouts.push(projected.value);}
 const complete=meals.flatMap(m=>m.nutrition?[m.nutrition]:[]);
 const nutrition=complete.length?Object.fromEntries((['calories_kcal','protein_g','carbs_g','fat_g']as const).map(key=>[key,Math.round(complete.reduce((sum,m)=>sum+m[key],0)*100)/100])) as DailySnapshot['nutrition']:null;
 const duration=workouts.flatMap(w=>w.minutes===null?[]:[w.minutes]);
 return dailySnapshotSchema.parse({version:1,date:checked.date,details:checked.details,meals,workouts,nutrition,measuredMeals:complete.length,workoutMinutes:duration.length?duration.reduce((a,b)=>a+b,0):null});
}
export async function shareHash(value: unknown) {
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
 return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export function newShareId(){const bytes=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
export function shareSetLabel(s:z.infer<typeof set>,measure:string,loadLabel:string,english=false){
 const values:string[]=[];
 const labels:Record<string,string>={'单只重量':'Per dumbbell','含杆总重':'Total incl. bar','面板标示值':'Machine load','辅助重量':'Assistance','自重':'Bodyweight'};
 if(s.weight!==null&&['weight','assisted'].includes(measure))values.push(`${english?labels[loadLabel]??loadLabel:loadLabel} ${s.weight} kg`);
 if(s.reps!==null)values.push(`${s.reps} ${english?'reps':'次'}`);
 if(s.seconds!==null)values.push(`${Math.round(s.seconds/60*10)/10} ${english?'min':'分钟'}`);
 if(s.distance!==null)values.push(`${s.distance} km`);
 return (s.warmup?(english?'Warm-up · ':'热身 · '):'')+(values.join(' · ')||(english?'Completed':'已完成'));
}
