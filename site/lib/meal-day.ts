import {mealNames,type NutritionGoals} from './meal-diary.ts';
export type Meal=typeof mealNames[number];
export type Mode='normal'|'free'|'fast';
export type MealMark={mode:Mode;free:Meal[];skipped:Meal[];prior:string};
export function readMark(raw:unknown):MealMark{
 const prior=typeof raw==='string'?raw:'';
 if(prior.startsWith('day:')){
  try{return JSON.parse(prior.slice(4)) as MealMark}catch{/* tolerate legacy values */}
 }
 return {mode:'normal',free:[],skipped:[],prior}
}
export function markMeal(raw:string,meal:Meal|undefined,mode:Mode){
 const state=readMark(raw);
 if(!meal)state.mode=mode;
 else{
  state.mode='normal';
  state.free=state.free.filter(m=>m!==meal);
  state.skipped=state.skipped.filter(m=>m!==meal);
  if(mode==='free')state.free.push(meal);
  if(mode==='fast')state.skipped.push(meal);
  if(state.prior.startsWith('skip:'))state.prior=state.prior.split(':').filter(part=>part!==meal).join(':');
 }
 return state.mode==='normal'&&!state.free.length&&!state.skipped.length?state.prior:'day:'+JSON.stringify(state)
}
export type DayInfo={total:NutritionGoals|null;date:string;mode:Mode;free:Meal[];skipped:string[];complete:boolean;meals:number;revision:string;unknown:boolean};
