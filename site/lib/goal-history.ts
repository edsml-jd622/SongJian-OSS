import {defaultGoals,deviceToday,type NutritionGoals} from './meal-diary';
export type GoalChange={date:string;time:number;source:string;before:NutritionGoals;after:NutritionGoals;legacy:boolean};
export type GoalRow={created_at:number;effective_date:string|null;source:string;before_value:string|null;after_value:string};
export function changes(rows:GoalRow[],zone:string):GoalChange[]{
 return rows.map(r=>({
  date:r.effective_date||deviceToday(new Date(r.created_at),zone),time:r.created_at,source:r.source,
  before:r.before_value?JSON.parse(r.before_value):defaultGoals,after:JSON.parse(r.after_value),legacy:!r.effective_date
 }))
}
// Rows are ordered by creation time and then rowid, newest first.
export function goalOn(date:string,history:GoalChange[],current:NutritionGoals){
 return history.find(h=>h.date<=date)?.after??history.at(-1)?.before??current
}
