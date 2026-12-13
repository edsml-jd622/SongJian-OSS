import { z } from 'zod';
import { compositionSchema, mealEntrySchema, type MealEntry } from './meal-composition.ts';
import { nutrients } from './meal.ts';

export type NutrientKey = typeof nutrients[number];
export type NutritionText = Record<NutrientKey, string>;
const factors = { calories_kcal: 1, protein_g: -4, carbs_g: -4, fat_g: -9 };
export function updateNutritionText(text: NutritionText, recent: NutrientKey[], key: NutrientKey, value: string) {
 const next = { ...text, [key]: value }, history = [...recent.filter(k => k !== key), key].slice(-3);
 const present = nutrients.filter(k => next[k].trim() !== '');
 let computed: NutrientKey | undefined, error = '';
 if (value.trim() !== '' && present.length >= 3) {
  computed = present.length === 3 ? nutrients.find(k => !present.includes(k)) : nutrients.find(k => !history.includes(k));
  if (computed && nutrients.filter(k => k !== computed).every(k => next[k].trim() !== '' && Number.isFinite(Number(next[k])) && Number(next[k]) >= 0 && Number(next[k]) <= 100000)) {
   const result = -nutrients.filter(k => k !== computed).reduce((sum, k) => sum + factors[k] * Number(next[k]), 0) / factors[computed];
   if (result < -0.005 || result > 100000) { next[computed] = ''; error = '这三项无法算出有效的第四项，请检查热量与营养数值。'; }
   else next[computed] = String(Math.round(Math.max(0, result) * 100) / 100);
  }
 }
 return { text: next, recent: history, computed, error };
}
export const portionSchema = z.object({ foodId: z.string().uuid(), quantity: z.number().finite().positive().max(100000), unit: z.string().trim().min(1).max(20) }).strict();
export type FoodPortionPreference = z.infer<typeof portionSchema>;
export const mealPresetSchema = z.object({ name: z.string().trim().min(1).max(100), entries: z.array(mealEntrySchema).min(1).max(30) }).strict().superRefine((preset, ctx) => {
 if (!compositionSchema.safeParse({ version: 1, entries: preset.entries, analysisImageIds: [] }).success) ctx.addIssue({ code: 'custom', message: '套餐食物或营养超过上限。' });
});
export type MealPreset = { id: string; name: string; entries: MealEntry[]; revision: string };
// Every insertion gets fresh identities and independent food snapshots. Presets
// never carry the source meal's private analysis photos or AI task metadata.
export function appendPreset(entries: MealEntry[], preset: Pick<MealPreset, 'entries'>, makeId = () => crypto.randomUUID()) {
 return compositionSchema.parse({ version: 1, analysisImageIds: [], entries: [...entries, ...preset.entries.map(entry => ({ ...structuredClone(entry), id: makeId() }))] }).entries;
}
