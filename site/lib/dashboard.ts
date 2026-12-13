import { compositionTotals, type SavedComposition } from './meal-composition.ts';
import type { LifeRecord } from './record';
type Detail = { mealLibraryPending?: string[]; minutes?: number; energyKcal?: number; composition?: SavedComposition; analysis?: { calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number } };
export function recordDetail(record: LifeRecord): Detail {
 try { const detail = JSON.parse(record.detail) as Detail; if (detail.composition) { const total = detail.mealLibraryPending?.length || detail.composition.proposals !== undefined ? null : compositionTotals(detail.composition.entries); return { ...detail, analysis: total ?? undefined }; } return detail; } catch { return {}; }
}
export function summarizeDay(records: LifeRecord[], date: string) {
 const day = records.filter(r => r.date === date);
 const meals = day.filter(r => r.kind === 'meal' && r.status === '已完成');
 const analyzed = meals.filter(r => recordDetail(r).analysis);
 const exercise = day.filter(r => r.kind === 'fitness' && r.status === '已完成');
 const measured = exercise.filter(r => recordDetail(r).energyKcal !== undefined);
 const sum = (key: 'calories_kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => analyzed.reduce((total, r) => total + (recordDetail(r).analysis?.[key] ?? 0), 0);
 return { date, intake: analyzed.length ? sum('calories_kcal') : null, burn: measured.length ? measured.reduce((n,r) => n + (recordDetail(r).energyKcal ?? 0),0) : null,
  protein: sum('protein_g'), carbs: sum('carbs_g'), fat: sum('fat_g'), meals: meals.length, analyzedMeals: analyzed.length,
  exercise: exercise.length, measuredExercise: measured.length, exerciseMinutes: exercise.reduce((n,r) => n + (recordDetail(r).minutes ?? 0),0),
  studyMinutes: day.filter(r => r.kind === 'study' && r.status === '已完成').reduce((n,r) => n + (recordDetail(r).minutes ?? 0),0),
  completed: day.filter(r => r.status === '已完成').length, pending: day.filter(r => r.status !== '已完成' && r.kind !== 'photo'),
  photos: day.filter(r => r.kind === 'photo').length };
}
export function dailyTrend(records: LifeRecord[], end: string, days: number) {
 const endTime = Date.parse(end + 'T00:00:00Z');
 return Array.from({length:days},(_,i) => summarizeDay(records,new Date(endTime - (days-1-i)*86400000).toISOString().slice(0,10)));
}

export type TrendPeriod = '周' | '月' | '季' | '年';
const iso = (value: Date) => value.toISOString().slice(0,10);
export function calendarPeriod(date: string, period: TrendPeriod, offset: number) {
 const anchor = new Date(date + 'T00:00:00Z');
 let start: Date, end: Date;
 if (period === '周') {
  const monday = anchor.getUTCDate() - (anchor.getUTCDay()+6)%7 + offset*7;
  start = new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth(),monday));
  end = new Date(start.getTime()+6*86400000);
 } else {
  const months = period === '月' ? 1 : period === '季' ? 3 : 12;
  const month = period === '年' ? 0 : period === '季' ? Math.floor(anchor.getUTCMonth()/3)*3 : anchor.getUTCMonth();
  start = new Date(Date.UTC(anchor.getUTCFullYear(),month+offset*months,1));
  end = new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+months,0));
 }
 return {start:iso(start),end:iso(end)};
}
export function periodTrend(records: LifeRecord[], date: string, period: TrendPeriod, offset: number, confirmed?:ReadonlyMap<string,number>) {
 const bounds=calendarPeriod(date,period,offset);
 const days=Math.round((Date.parse(bounds.end)-Date.parse(bounds.start))/86400000)+1;
 const daily=dailyTrend(records,bounds.end,days).map(d=>confirmed?{...d,intake:confirmed.get(d.date)??null}:d);
 const average=(key:'intake'|'burn')=>{const measured=daily.filter(d=>d[key]!==null);return measured.length?measured.reduce((n,d)=>n+(d[key]??0),0)/measured.length:null;};
 const averages={intake:average('intake'),burn:average('burn')};
 if(period !== '年') return {...bounds,averages,points:daily.map(d=>({date:d.date,intake:d.intake,burn:d.burn}))};
 return {...bounds,averages,points:Array.from({length:12},(_,month)=>{
  const monthDate=`${bounds.start.slice(0,4)}-${String(month+1).padStart(2,'0')}-01`;
  const rows=daily.filter(d=>d.date.slice(0,7)===monthDate.slice(0,7));
  const mean=(key:'intake'|'burn')=>{const measured=rows.filter(d=>d[key]!==null);return measured.length?measured.reduce((n,d)=>n+(d[key]??0),0)/measured.length:null;};
  return {date:monthDate,intake:mean('intake'),burn:mean('burn')};
 })};
}
export function energySegments(points: {intake:number|null;burn:number|null}[], key:'intake'|'burn') {
 const segments:{from:number;to:number;gap:boolean}[]=[];
 let previous=-1;
 points.forEach((point,index)=>{if(point[key]===null)return;if(previous>=0)segments.push({from:previous,to:index,gap:index-previous>1});previous=index;});
 return segments;
}
export function trendFocus(points: {intake:number|null;burn:number|null}[]) {
 const measured=points.flatMap((p,i)=>p.intake!==null||p.burn!==null?[i]:[]);
 if(!measured.length)return {start:0,end:points.length-1,measured};
 const first=measured[0],last=measured[measured.length-1];
 return {start:first===last?Math.max(0,first-1):first,end:first===last?Math.min(points.length-1,last+1):last,measured};
}
export function nearestMeasured(indices:number[],index:number) {
 return indices.reduce((closest,current)=>Math.abs(current-index)<Math.abs(closest-index)?current:closest,indices[0]??index);
}
