import {preparation} from './preparation.ts';
import { z } from 'zod';
import { canonicalFoodUnit, standardFoodFactor } from './food-units.ts';
import { nutrients, hasFoodNutrition, type Food, type Meal } from './meal.ts';

const amount = z.number().finite().min(0).max(100000);
const positive = amount.positive();
export const nutritionSchema = z.object({ calories_kcal: amount, protein_g: amount, carbs_g: amount, fat_g: amount }).strict();
export const foodDefinitionSchema = z.object({
 preparations:z.array(preparation).min(1).max(3).optional(),
 version: z.literal(1), name: z.string().trim().min(1).max(100),
 basis: z.object({ amount: positive, unit: z.string().trim().min(1).max(20) }).strict(),
 conversions: z.array(z.object({ unit: z.string().trim().min(1).max(20), basisQuantity: positive }).strict()).min(1).max(12).optional(),
 facts:z.object({source:z.enum(['TFDA','USDA','OFF','recipe']),code:z.string().max(40),fiber:amount.optional(),sugar:amount.optional(),sodium:amount.optional(),saturated:amount.optional(),
 ingredients:z.array(z.object({name:z.string().max(100),amount:positive,unit:z.string().max(20)}).strict()).max(30).optional(),servings:positive.optional()}).strict().optional(),
 nutrition: nutritionSchema.nullable(), coverImageId: z.string().uuid().nullable(),
}).strict().refine(food => {
 const units = food.conversions ?? [];
 return units.every((item, index) => standardFoodFactor(item.unit, food.basis.unit) === undefined && !units.slice(0,index).some(previous => standardFoodFactor(previous.unit,item.unit) !== undefined || canonicalFoodUnit(previous.unit) === canonicalFoodUnit(item.unit)));
}, { path:['conversions'],message:'换算单位重复，或已能与基准单位直接换算。' });
export type FoodDefinition = z.infer<typeof foodDefinitionSchema>;
export const mealEntrySchema = z.object({ id: z.string().uuid(), foodId: z.string().uuid().nullable(), food: foodDefinitionSchema, quantity: positive }).strict();
export type MealEntry = z.infer<typeof mealEntrySchema>;
export function entryNutrition(entry: MealEntry) {
 if (!entry.food.nutrition) return null;
 return Object.fromEntries(nutrients.map(key => [key, Math.round(entry.food.nutrition![key] * entry.quantity / entry.food.basis.amount * 100) / 100])) as z.infer<typeof nutritionSchema>;
}
export function compositionTotals(entries: MealEntry[]) {
 const values = entries.map(entryNutrition);
 if (!entries.length || values.some(value => value === null)) return null;
 return Object.fromEntries(nutrients.map(key => [key, Math.round(values.reduce((sum, value) => sum + value![key], 0) * 100) / 100])) as z.infer<typeof nutritionSchema>;
}
export const compositionSchema = z.object({ version: z.literal(1), entries: z.array(mealEntrySchema).max(30), analysisImageIds: z.array(z.string().uuid()).max(6) }).strict().superRefine((meal, ctx) => {
 if (new Set(meal.entries.map(entry => entry.id)).size !== meal.entries.length || new Set(meal.analysisImageIds).size !== meal.analysisImageIds.length) ctx.addIssue({ code: 'custom', message: '食物或照片编号重复。' });
 if (meal.entries.some(entry => { const value = entryNutrition(entry); return value && nutrients.some(key => !Number.isFinite(value[key]) || value[key] > 100000); }) || nutrients.some(key => meal.entries.reduce((sum, entry) => sum + (entryNutrition(entry)?.[key] ?? 0), 0) > 100000)) ctx.addIssue({ code: 'custom', message: '本餐营养超过上限。' });
});
export type Composition = z.infer<typeof compositionSchema>;
export const proposalSchema = z.object({ food: foodDefinitionSchema.refine(food => food.coverImageId === null), quantity: positive, possibleDuplicateOf: z.array(z.string().uuid()).max(30), reason: z.string().max(500) }).strict();
export const compositionResultSchema = z.object({ version: z.literal(1), proposals: z.array(proposalSchema).max(30), assumptions: z.array(z.string().max(500)).max(20) }).strict();
export type CompositionResult = z.infer<typeof compositionResultSchema>;
export type SavedComposition = Composition & { proposals?: CompositionResult['proposals']; assumptions?: string[]; entryReasons?: Record<string, string> };
// Run after reference validation, before saving any analysis or replacing prior data.
export function mealAnalysisNutritionError(source: Composition, result: CompositionResult) {
 const estimated = source.entries.some(entry => entry.food.nutrition !== null) || result.proposals.some(proposal => proposal.food.nutrition !== null && (proposal.possibleDuplicateOf.length === 0 || nutritionFillTarget(proposal, source.entries)));
 return estimated ? null : '未生成可用的营养估算，原餐食已保留。请补充食物名称、主要组成或份量后重试。';
}
// Called only after proposal/reference validation. Ambiguous duplicates are
// already represented by the user's snapshot and must never add another portion.
export function applyMealAnalysis(source: Composition, result: CompositionResult, makeId = () => crypto.randomUUID()) {
 const error = mealAnalysisNutritionError(source, result); if (error) throw new Error(error);
 const entries = structuredClone(source.entries), entryReasons: Record<string, string> = {}, skipped: string[] = [];
 for (const proposal of result.proposals) {
  const target = nutritionFillTarget(proposal, entries);
  if (target) { target.food.nutrition = proposal.food.nutrition; entryReasons[target.id] = proposal.reason; }
  else if (proposal.possibleDuplicateOf.length) skipped.push(proposal.food.name);
  else { const id = makeId(); entries.push({ id, foodId: null, food: structuredClone(proposal.food), quantity: proposal.quantity }); entryReasons[id] = proposal.reason; }
 }
 const composition = compositionSchema.parse({ version: 1, analysisImageIds: source.analysisImageIds, entries });
 return { ...composition, entryReasons, assumptions: [...result.assumptions, ...(skipped.length ? [('与已有食物可能重复，未重复加入：' + skipped.join('、')).slice(0,500)] : [])].slice(0, 20) };
}
// A model may propose nutrition for a missing value; it may not change an
// existing definition, portion unit, image or a nutrition value already known.
export function nutritionFillTarget(proposal: CompositionResult['proposals'][number], entries: MealEntry[]) {
 if (!proposal.food.nutrition || proposal.possibleDuplicateOf.length !== 1) return undefined;
 return entries.find(entry => entry.id === proposal.possibleDuplicateOf[0] && entry.food.nutrition === null && entry.food.name === proposal.food.name && entry.food.basis.amount === proposal.food.basis.amount && entry.food.basis.unit === proposal.food.basis.unit);
}
export type LibraryFood = { id: string; food: FoodDefinition; revision: string };
export function fromLegacy(food: Partial<Food> & { name: string }): FoodDefinition {
 const grams = food.estimated_grams || 100;
 const known = hasFoodNutrition(food as Food) && !!food.estimated_grams;
 const normalized = known && nutrients.every(key => food[key]! * 100 / grams <= 100000);
 // Normalize library reads to 100g; the original stored record stays untouched.
 return { version: 1, name: food.name, basis: { amount: normalized ? 100 : grams, unit: 'g' }, nutrition: known ? Object.fromEntries(nutrients.map(key => [key, normalized ? food[key]! * 100 / grams : food[key]])) as FoodDefinition['nutrition'] : null, coverImageId: null };
}
export function legacyEntries(meal?: Meal): MealEntry[] {
 return meal?.foods.map(food => ({ id: crypto.randomUUID(), foodId: null, food: fromLegacy(food), quantity: food.estimated_grams || 100 })) || [];
}
export async function foodRevision(raw: string) {
 const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
 return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
