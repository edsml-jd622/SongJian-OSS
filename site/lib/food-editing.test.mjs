import test from 'node:test';
import assert from 'node:assert/strict';
import { updateNutritionText, appendPreset, mealPresetSchema, portionSchema } from './food-editing.ts';
import { compositionTotals, entryNutrition } from './meal-composition.ts';
const blank = () => ({ calories_kcal:'', protein_g:'', carbs_g:'', fat_g:'' });
const balanced = { calories_kcal:'210', protein_g:'10', carbs_g:'20', fat_g:'10' };
const food = { version:1, name:'合成杯装食物', basis:{amount:1,unit:'杯'}, nutrition:{calories_kcal:210,protein_g:10,carbs_g:20,fat_g:10}, coverImageId:null };
const entry = () => ({ id:crypto.randomUUID(), foodId:crypto.randomUUID(), food:structuredClone(food), quantity:1.5 });
test('each possible missing nutrient is calculated from the other three, including zeros',()=>{
 for(const missing of Object.keys(balanced)){
  let state={text:blank(),recent:[]};for(const key of Object.keys(balanced).filter(k=>k!==missing))state=updateNutritionText(state.text,state.recent,key,balanced[key]);
  assert.deepEqual(state.text,balanced);assert.equal(state.computed,missing);assert.equal(state.error,'');
 }
 const value=updateNutritionText({...blank(),protein_g:'0',carbs_g:'0'},['protein_g','carbs_g'],'fat_g','0');assert.equal(value.text.calories_kcal,'0');
});
test('existing label values are untouched until edit; recent three edits determine the remaining field',()=>{
 let state={text:balanced,recent:[]};state=updateNutritionText(state.text,state.recent,'protein_g','20');assert.equal(state.computed,'calories_kcal');assert.equal(state.text.calories_kcal,'250');
 state=updateNutritionText(state.text,state.recent,'calories_kcal','300');assert.equal(state.computed,'carbs_g');assert.equal(state.text.carbs_g,'32.5');
 state=updateNutritionText(state.text,state.recent,'carbs_g','25');assert.equal(state.computed,'fat_g');assert.equal(Number(state.text.fat_g),13.33);
});
test('invalid energy balance does not silently clamp a negative macro, and clearing all fields is possible',()=>{
 const invalid=updateNutritionText({calories_kcal:'10',protein_g:'10',carbs_g:'',fat_g:'0'},[],'protein_g','10');assert.equal(invalid.text.carbs_g,'');assert.ok(invalid.error);
 let state={text:balanced,recent:[]};for(const key of Object.keys(balanced))state=updateNutritionText(state.text,state.recent,key,'');assert.deepEqual(state.text,blank());
});
test('100g and cups use quantity divided by basis, without modifying definitions',()=>{
 const cup=entry();assert.equal(entryNutrition(cup).calories_kcal,315);
 const grams={...entry(),quantity:200,food:{...food,basis:{amount:100,unit:'g'}}};assert.equal(entryNutrition(grams).calories_kcal,420);
 const before=structuredClone(food);cup.food.nutrition.calories_kcal=99;assert.deepEqual(food,before);
});
test('preset insertion preserves portions, allocates new identities every time, and never mutates its source',()=>{
 const preset={entries:[entry(),{...entry(),foodId:null}]},before=structuredClone(preset),base=[entry()];
 const one=appendPreset(base,preset),two=appendPreset(one,preset);assert.equal(two.length,5);assert.equal(new Set(two.map(e=>e.id)).size,5);assert.deepEqual(preset,before);
 assert.equal(compositionTotals(two).calories_kcal,1575);two[1].food.nutrition.calories_kcal=0;two[1].quantity=100;assert.deepEqual(preset,before);assert.equal(base[0].quantity,1.5);
});
test('invalid portions and oversized or overflowing presets fail atomically',()=>{
 for(const quantity of [0,-1,Infinity,NaN,100001])assert.equal(portionSchema.safeParse({foodId:crypto.randomUUID(),unit:'杯',quantity}).success,false);
 assert.equal(mealPresetSchema.safeParse({name:' ',entries:[entry()]}).success,false);assert.equal(mealPresetSchema.safeParse({name:'空套餐',entries:[]}).success,false);
 const base=Array.from({length:30},entry);assert.throws(()=>appendPreset(base,{entries:[entry()]}));assert.equal(base.length,30);
 assert.throws(()=>appendPreset([],{entries:[{...entry(),quantity:100000}]}));
});
