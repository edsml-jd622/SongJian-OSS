import {readMark,type Meal,type Mode} from './meal-day.ts';
import { z } from 'zod';
import { mealNames, shiftMealDate, type NutritionGoals } from './meal-diary.ts';

export const coachConfigSchema=z.object({enabled:z.boolean(),eligible:z.boolean(),heightCm:z.number().min(120).max(230).nullable(),mode:z.enum(['lose','maintain','gain']),weeklyRate:z.number().min(.1).max(.5),floor:z.number().int().min(1500).max(3500),exclude:z.string().max(500),dailyMeals:z.array(z.enum(mealNames)).max(4).refine(v=>new Set(v).size===v.length).optional()}).strict();
export type CoachConfig=z.infer<typeof coachConfigSchema>;
export const defaultCoachConfig:CoachConfig={enabled:false,eligible:false,heightCm:null,mode:'maintain',weeklyRate:.25,floor:1600,exclude:''};
export const coachDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v);
export type WeightPoint={date:string;kg:number};
export type IntakeDay={mode?:Mode;free?:Meal[];unknown?:boolean;date:string;total:NutritionGoals|null;complete:boolean;signature:string;meals:number;missing?:string[];automatic?:boolean;skipped?:string[];manualIncomplete?:boolean};
const round=(n:number)=>Math.round(n*100)/100;
const avg=(xs:number[])=>xs.reduce((a,b)=>a+b,0)/xs.length;
export function normalizeWeights(rows:{d:unknown;w:unknown;t?:unknown}[],unit:unknown,today:string):WeightPoint[]{
 if(unit!=='kg'&&unit!=='lb')return [];
 const days=new Map<string,{kg:number;t:number}>();
 for(const row of rows){if(!coachDate.safeParse(row.d).success||typeof row.d!=='string'||row.d>today||row.d<shiftMealDate(today,-55)||typeof row.w!=='number'||!Number.isFinite(row.w))continue;
  const kg=row.w*(unit==='lb'?.45359237:1),t=typeof row.t==='number'&&Number.isFinite(row.t)?row.t:0;
  if(kg<30||kg>350)continue;if(!days.has(row.d)||t>=days.get(row.d)!.t)days.set(row.d,{kg,t});
 }
 return [...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,v])=>({date,kg:round(v.kg)}));
}
export function weightTrend(weights:WeightPoint[],today:string){
 const recent=weights.filter(x=>x.date>=shiftMealDate(today,-6)&&x.date<=today),previous=weights.filter(x=>x.date>=shiftMealDate(today,-13)&&x.date<shiftMealDate(today,-6));
 const recentMean=recent.length?round(avg(recent.map(x=>x.kg))):null,previousMean=previous.length?round(avg(previous.map(x=>x.kg))):null;
 // Compare means at their actual mean dates: irregular weighing must not imply a seven-day gap.
 const centre=(xs:WeightPoint[])=>avg(xs.map(x=>Date.parse(x.date+'T00:00:00Z')/86400000));
 const gap=recent.length&&previous.length?centre(recent)-centre(previous):0;
 const weekly=recentMean!==null&&previousMean!==null&&gap>=3?round((recentMean-previousMean)*7/gap):null;
 return {recentMean,previousMean,weekly,recentCount:recent.length,previousCount:previous.length,latest:weights.at(-1)??null};
}
export function targetAdvice({config,goals,days,weights,today,since}:{config:CoachConfig;goals:NutritionGoals;days:IntakeDay[];weights:WeightPoint[];today:string;since:number}){
 const trend=weightTrend(weights,today),window=days.filter(x=>x.date>=shiftMealDate(today,-14)&&x.date<today),complete=window.filter(x=>x.complete&&x.total),expected=config.mode==='lose'?-config.weeklyRate:config.mode==='gain'?config.weeklyRate:0;
 let reason='体重趋势接近目标，继续保持当前摄入。';let direction=0;
 if(!config.enabled||!config.eligible||!config.heightCm)reason='先设置身高、目标并开启饮食助手。';
 else if(trend.latest&&trend.latest.kg/(config.heightCm/100)**2<20)reason='体重相对身高偏低，助手暂停自适应调整，请先确认适合你的饮食目标。';
 else if(since>0&&Date.parse(today+'T12:00:00Z')-since<14*86400000)reason='上次实际修改摄入目标后需观察14天；期间仍可分析已有记录。';
 else if(trend.recentCount<3||trend.previousCount<3||trend.weekly===null||!trend.latest||trend.latest.date<shiftMealDate(today,-2))reason='近两周各需至少3天体重记录，且最近2天内有称重。';
 else if(complete.length<10)reason='近14天至少需要10天确认记录完整，暂不调整目标。';
 else if(window.some(x=>x.complete&&!x.total))reason='已标记完整的日期仍有营养未完成，请先补全。';
 else if(complete.some(x=>x.total!.calories_kcal<config.floor*.7)||Math.abs(trend.weekly)>trend.recentMean!*.01)reason='摄入或体重变化幅度较大，暂停自动建议，先检查记录与身体状态。';
 else if(Math.abs(avg(complete.map(x=>x.total!.calories_kcal))-goals.calories_kcal)>goals.calories_kcal*.1)reason='近期实际摄入与当前目标差距较大，先稳定执行，再评估目标。';
 else if(goals.calories_kcal<config.floor||goals.calories_kcal>4000)reason='当前目标超出助手调整范围，请先核对手动目标。';
 else if(trend.weekly>expected+.15)direction=-1;
 else if(trend.weekly<expected-.15)direction=1;
 const step=Math.floor(Math.min(100,goals.calories_kcal*.05)/25)*25;
 let proposed:NutritionGoals|null=null;
 if(direction){const calories_kcal=goals.calories_kcal+direction*step,carbs_g=round(goals.carbs_g+direction*step/4);
  if(calories_kcal>=config.floor&&calories_kcal<=4000&&carbs_g>=100&&Math.abs(goals.protein_g*4+goals.carbs_g*4+goals.fat_g*9-goals.calories_kcal)<=goals.calories_kcal*.2){proposed={...goals,calories_kcal,carbs_g};reason=direction<0?'体重趋势高于设定变化速度，建议小幅降低摄入。':'体重趋势低于设定变化速度，建议小幅增加摄入。';}
  else reason='调整将超出热量或营养边界，保留当前目标。';
 }
 return {trend,expected,completeDays:complete.length,recordedDays:window.filter(x=>x.meals>0).length,knownDietDays:window.filter(x=>x.total!==null).length,proposed,reason,confidence:trend.recentCount>=3&&trend.previousCount>=3&&complete.length>=10?'medium':'low'};
}
// A recorded day is useful evidence even before the owner confirms the day is
// complete. Keep that distinction in the model input; missing nutrition stays null.
export function dietHistoryEvidence(days:IntakeDay[],today:string){
 const from=shiftMealDate(today,-14),to=shiftMealDate(today,-1);
 const history=Array.from({length:14},(_,i)=>{const date=shiftMealDate(from,i),day=days.find(x=>x.date===date);return {date,meals:day?.meals??0,recorded:!!day?.meals,confirmedComplete:day?.complete===true,total:day?.total??null};});
 const freeDates=days.filter(d=>d.unknown&&d.date>=from&&d.date<=to).map(d=>d.date);
 const known=history.filter(x=>x.total!==null),confirmed=known.filter(x=>x.confirmedComplete),average=(rows:typeof known)=>rows.length?Object.fromEntries((['calories_kcal','protein_g','carbs_g','fat_g'] as const).map(key=>[key,round(avg(rows.map(x=>x.total![key])))])) as NutritionGoals:null;
 return {from,to,days:history,recordedDays:history.filter(x=>x.recorded).length,knownNutritionDays:known.length,confirmedDays:confirmed.length,averageRecordedIntake:average(known),averageConfirmedIntake:average(confirmed),notice:(freeDates.length?'自由饮食日 '+freeDates.join('、')+' 已处理，不提示补录，不计为零。':'')+'未确认完整的日期只代表已记录摄入，不能当作全天实际摄入；缺失营养保持未知。已有记录可立即分析，但目标调整需满足独立的完整性、冷却期和波动检查。'};
}
export const coachAiResultSchema=z.object({summary:z.string().trim().min(1).max(600),nextMealReason:z.string().trim().min(1).max(400),optionId:z.string().max(30).nullable()}).strict();
export type CoachAiResult=z.infer<typeof coachAiResultSchema>;
export function validateCoachResult(value:unknown,options:{id:string}[]){const result=coachAiResultSchema.parse(value);if(result.optionId!==null&&!options.some(x=>x.id===result.optionId))throw Error('AI 选择了不存在的餐食方案。');return result;}

export function mealCoverage(names:string[],valid:boolean,ended:boolean,signature:string,mark:unknown,expected:readonly string[]=mealNames.slice(0,3)){
 const state=readMark(mark);
 mark=state.prior;
 const mode=state.mode==='fast'&&names.length?'normal':state.mode;
 const free=state.free;
 const unknown=mode==='free'||free.length>0&&mode!=='fast';
 const absent=expected.filter(name=>!names.includes(name));
 const old=typeof mark==='string'&&mark.startsWith('skip:'+signature+':')?absent.filter(name=>mark.split(':').slice(2).includes(name)):[];
 const skipped=[...new Set([...old,...state.skipped.filter(m=>!names.includes(m))])].filter(m=>!free.some(f=>f===m));
 const missing=mode!=='normal'?[]:absent.filter(name=>!skipped.includes(name)&&!free.some(m=>m===name));
 const manualIncomplete=mark==='no:'+signature;
 const automatic=!unknown&&valid&&ended&&names.length>0&&expected.length>0&&!missing.length&&!manualIncomplete&&mark!==signature;
 return {mode,free,unknown,missing,skipped,manualIncomplete,automatic,complete:mode==='fast'||(!unknown&&valid&&names.length>0&&(mark===signature||automatic))};
}
