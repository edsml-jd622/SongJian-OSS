import { z } from 'zod';
import { legacyEntries, type SavedComposition } from './meal-composition.ts';
import type { LifeRecord } from './record';
export const mealNames = ['早餐', '午餐', '晚餐', '加餐'] as const;
export const defaultGoals = { calories_kcal: 2000, protein_g: 140, carbs_g: 220, fat_g: 65 };
export const goalsSchema = z.object({ calories_kcal: z.number().finite().positive().max(100000), protein_g: z.number().finite().positive().max(100000), carbs_g: z.number().finite().positive().max(100000), fat_g: z.number().finite().positive().max(100000) }).strict();
export type NutritionGoals = z.infer<typeof goalsSchema>;
export function initialMealAi(detail?:{mealAiEnabled?:boolean},reanalyze=false){
 // Older records did not persist this preference. Editing them must not
 // unexpectedly submit another analysis; the explicit reanalyze action opts in.
 return reanalyze||(!detail?true:detail.mealAiEnabled===true);
}
export function deviceToday(now = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) { return new Intl.DateTimeFormat('en-CA', { timeZone, year:'numeric', month:'2-digit', day:'2-digit' }).format(now); }
export function recommendedMeal(now = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): typeof mealNames[number] {
 const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour:'2-digit', hourCycle:'h23' }).format(now));
 return hour >= 5 && hour < 11 ? '早餐' : hour >= 11 && hour < 15 ? '午餐' : hour >= 17 && hour < 21 ? '晚餐' : '加餐';
}
export function mealName(title: string): typeof mealNames[number] { return mealNames.find(name => title.includes(name)) || '加餐'; }
export function shiftMealDate(date: string, amount: number) { return new Date(Date.parse(date + 'T00:00:00Z') + amount * 86400000).toISOString().slice(0,10); }
export function diaryComposition(record?: LifeRecord): SavedComposition {
 const detail = record ? JSON.parse(record.detail) : {};
 return detail.composition || { version:1, entries:legacyEntries(detail.analysis).map((entry,index)=>({...entry,id:record ? record.id.slice(0,24)+index.toString(16).padStart(12,'0') : entry.id})), analysisImageIds:record?.imageId ? [record.imageId] : [] };
}
