import { compositionSchema, entryNutrition, type nutritionSchema } from './meal-composition.ts';
import { mealSchema, hasFoodNutrition } from './meal.ts';
import { recordDetail, summarizeDay } from './dashboard.ts';
import { mealName, mealNames } from './meal-diary.ts';
import type { LifeRecord } from './record';
import type { z } from 'zod';
export type MealShareNutrition = z.infer<typeof nutritionSchema>;
export type MealImageSnapshot = {
 date:string;nutrition:MealShareNutrition|null;
 meals:{title:string;status:string;nutrition:MealShareNutrition|null;foods:{name:string;quantity:number;unit:string;nutrition:MealShareNutrition|null}[]}[];
};
// Local image allowlist: no photos, notes, IDs, research or other modules.
export function mealImageSnapshot(records:LifeRecord[],date:string):MealImageSnapshot {
 const selected=records.filter(record=>record.kind==='meal'&&record.date===date&&record.status!=='计划中').sort((a,b)=>mealNames.indexOf(mealName(a.title))-mealNames.indexOf(mealName(b.title))||a.createdAt.localeCompare(b.createdAt));
 const summary=summarizeDay(selected,date);
 return {date,nutrition:summary.intake===null?null:{calories_kcal:summary.intake,protein_g:summary.protein,carbs_g:summary.carbs,fat_g:summary.fat},meals:selected.map(record=>{
  let detail;try{detail=JSON.parse(record.detail);}catch{detail={};}
  const foods:MealImageSnapshot['meals'][number]['foods']=[];
  if(detail?.composition){
   const c=detail.composition,parsed=compositionSchema.safeParse({version:c.version,entries:c.entries,analysisImageIds:c.analysisImageIds});
   if(parsed.success)for(const entry of parsed.data.entries)foods.push({name:entry.food.name,quantity:entry.quantity,unit:entry.food.basis.unit,nutrition:entryNutrition(entry)});
  }else if(detail?.analysis){
   const parsed=mealSchema.safeParse(detail.analysis);
   if(parsed.success)for(const food of parsed.data.foods)foods.push({name:food.name,quantity:food.estimated_grams,unit:'g',nutrition:hasFoodNutrition(food)?{calories_kcal:food.calories_kcal,protein_g:food.protein_g,carbs_g:food.carbs_g,fat_g:food.fat_g}:null});
  }
  const total=record.status==='已完成'?recordDetail(record).analysis:null;
  return {title:record.title,status:record.status,nutrition:total?{calories_kcal:total.calories_kcal,protein_g:total.protein_g,carbs_g:total.carbs_g,fat_g:total.fat_g}:null,foods};
 })};
}
