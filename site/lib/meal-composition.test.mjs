import test from 'node:test';
import assert from 'node:assert/strict';
import { compositionSchema, compositionTotals, fromLegacy, nutritionFillTarget, mealAnalysisNutritionError, applyMealAnalysis } from './meal-composition.ts';
import { summarizeDay } from './dashboard.ts';
import { filterRecords } from './record-search.ts';
const food = (name, amount, unit, calories, protein = 0) => ({ version: 1, name, basis: { amount, unit }, nutrition: { calories_kcal: calories, protein_g: protein, carbs_g: 0, fat_g: 0 }, coverImageId: null });
const entry = (food, quantity) => ({ id: crypto.randomUUID(), foodId: null, food, quantity });
const record = (composition, status = '已完成') => ({ id: crypto.randomUUID(), kind: 'meal', title: '合成餐', date: '2026-10-21', status, detail: JSON.stringify({ composition }), imageId: null, published: 0, createdAt: '' });

test('reject empty/unknown estimates without mutating source; accept partial estimates and known no-ops',()=>{
 const source={version:1,entries:[],analysisImageIds:[]},empty={version:1,proposals:[],assumptions:['合成说明']};
 assert.match(mealAnalysisNutritionError(source,empty),/未生成可用的营养估算/);
 assert.throws(()=>applyMealAnalysis(source,empty),/未生成可用的营养估算/);
 assert.deepEqual(source.entries,[]);
 const unknown={food:{...food('合成未知',1,'份',0),nutrition:null},quantity:1,possibleDuplicateOf:[],reason:'无法识别组成'};
 assert.throws(()=>applyMealAnalysis(source,{...empty,proposals:[unknown]}),/未生成可用的营养估算/);
 const estimated={...unknown,food:food('合成估算',1,'份',120)};
 const partial=applyMealAnalysis(source,{...empty,proposals:[unknown,estimated]});
 assert.equal(partial.entries.length,2);assert.equal(partial.entries[0].food.nutrition,null);
 assert.equal(partial.entries[1].food.nutrition.calories_kcal,120);
 const known={...source,entries:[entry(estimated.food,1)]};
 assert.equal(mealAnalysisNutritionError(known,empty),null);
 assert.deepEqual(applyMealAnalysis(known,empty).entries,known.entries);
 const missing={...known,entries:[{...known.entries[0],food:unknown.food}]};
 const before=structuredClone(missing);
 assert.throws(()=>applyMealAnalysis(missing,empty),/未生成可用的营养估算/);
 assert.deepEqual(missing,before);
 // A proposal which will be skipped as a duplicate cannot make an empty
 // estimate appear successful.
 assert.match(mealAnalysisNutritionError(missing,{...empty,proposals:[{...estimated,possibleDuplicateOf:[missing.entries[0].id]}]}),/未生成可用的营养估算/);
});
test('100g, individual items and specified cups scale without invented gram conversions', () => {
 const entries = [entry(food('米饭', 100, 'g', 116, 2.6), 150), entry(food('鸡蛋', 1, '个', 75, 6), 2), entry(food('牛奶', 1, '杯（250ml）', 150, 8), 0.5)];
 assert.deepEqual(compositionTotals(entries), { calories_kcal: 399, protein_g: 19.9, carbs_g: 0, fat_g: 0 });
 assert.equal(entries[1].food.estimated_grams, undefined);
});
test('missing nutrition prevents a full meal total; explicit zero remains measured', () => {
 assert.equal(compositionTotals([entry({ ...food('未知', 1, '份', 0), nutrition: null }, 1)]), null);
 assert.equal(compositionTotals([]), null);
 assert.equal(compositionTotals([entry(food('零', 100, 'g', 0), 100)]).calories_kcal, 0);
});
test('normalizing a legacy favorite preserves its original portion totals', () => {
 const converted = fromLegacy({ name: '旧食物', estimated_grams: 175, calories_kcal: 320, protein_g: 20, carbs_g: 30, fat_g: 12 });
 assert.equal(converted.basis.amount, 100);
 assert.deepEqual(compositionTotals([entry(converted, 175)]), { calories_kcal: 320, protein_g: 20, carbs_g: 30, fat_g: 12 });
 assert.equal(fromLegacy({ name: '旧缺失', estimated_grams: 100 }).nutrition, null);
});
test('reject duplicate IDs, nonpositive quantities, too many photos and overflow', () => {
 const one = entry(food('合成', 1, '个', 80), 2), meal = { version: 1, entries: [one], analysisImageIds: [] };
 assert.equal(compositionSchema.safeParse(meal).success, true);
 assert.equal(compositionSchema.safeParse({ ...meal, entries: [one, one] }).success, false);
 assert.equal(compositionSchema.safeParse({ ...meal, entries: [{ ...one, quantity: 0 }] }).success, false);
 assert.equal(compositionSchema.safeParse({ ...meal, entries: [{ ...one, quantity: 100000 }] }).success, false);
 assert.equal(compositionSchema.safeParse({ ...meal, analysisImageIds: Array.from({ length: 7 }, () => crypto.randomUUID()) }).success, false);
});
test('dashboard includes resolved snapshots, excludes drafts, missing nutrition and unreviewed proposals', () => {
 const composition = { version: 1, entries: [entry(food('已确认', 1, '份', 120), 2)], analysisImageIds: [] };
 const rows = [record(composition), record(composition, '进行中'), record({ ...composition, proposals: [] }), record({ ...composition, entries: [entry({ ...food('待补充', 1, '份', 0), nutrition: null }, 1)] })];
 const day = summarizeDay(rows, '2026-10-21'); assert.equal(day.intake, 240); assert.equal(day.analyzedMeals, 1);
});
test('record search finds composition food names without changing stored snapshots', () => {
 const one = record({ version: 1, entries: [entry(food('合成鸡蛋', 1, '个', 75), 1)], analysisImageIds: [] });
 assert.equal(filterRecords([one], { section: 'meal', status: '全部', query: '鸡蛋', from: '', to: '', kind: '', order: 'newest' }).length, 1);
});
test('nutrition completion targets only a single missing value with unchanged identity and basis', () => {
 const missing = entry({ ...food('合成凉皮', 1, '碗', 200), nutrition: null }, 2);
 const proposal = { food: food('合成凉皮', 1, '碗', 200), quantity: 2, possibleDuplicateOf: [missing.id], reason: '估算' };
 assert.equal(nutritionFillTarget(proposal, [missing]), missing);
 assert.equal(nutritionFillTarget(proposal, [{ ...missing, food: proposal.food }]), undefined);
 assert.equal(nutritionFillTarget({ ...proposal, possibleDuplicateOf: [] }, [missing]), undefined);
 assert.equal(nutritionFillTarget({ ...proposal, possibleDuplicateOf: [missing.id, missing.id] }, [missing]), undefined);
 assert.equal(nutritionFillTarget({ ...proposal, food: { ...proposal.food, basis: { amount: 100, unit: 'g' } } }, [missing]), undefined);
 assert.equal(nutritionFillTarget({ ...proposal, food: { ...proposal.food, name: '其他食物' } }, [missing]), undefined);
 assert.equal(nutritionFillTarget({ ...proposal, food: { ...proposal.food, nutrition: null } }, [missing]), undefined);
});
