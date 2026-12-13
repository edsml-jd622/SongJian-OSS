import test from 'node:test';
import assert from 'node:assert/strict';
import { mealImageSnapshot } from './meal-share.ts';
const nutrition={calories_kcal:100,protein_g:10,carbs_g:12,fat_g:2};
const entry=(quantity=150,value=nutrition)=>({id:crypto.randomUUID(),foodId:crypto.randomUUID(),quantity,food:{version:1,name:'合成食物',basis:{amount:100,unit:'g'},nutrition:value,coverImageId:crypto.randomUUID()}});
const record=(entries,extra={})=>({id:crypto.randomUUID(),kind:'meal',title:'午餐',date:'2026-11-11',status:'已完成',detail:JSON.stringify({composition:{version:1,entries,analysisImageIds:[]},notes:'PRIVATE-NOTE',research:{text:'PRIVATE-RESEARCH'}}),imageId:'PRIVATE-PHOTO',published:0,createdAt:'2026-11-11T12:00:00Z',...extra});
test('shares only selected-day actual meals and explicitly allowlists all nested fields',()=>{
 const source=record([entry()]);const result=mealImageSnapshot([source,record([entry()],{kind:'fitness',title:'PRIVATE-WORKOUT'}),record([entry()],{date:'2026-11-10',title:'PRIVATE-OTHER-DAY'}),record([entry()],{status:'计划中',title:'PRIVATE-PLAN'})],'2026-11-11');
 assert.equal(result.meals.length,1);const json=JSON.stringify(result);for(const secret of ['PRIVATE',source.id,JSON.parse(source.detail).composition.entries[0].foodId,JSON.parse(source.detail).composition.entries[0].food.coverImageId])assert(!json.includes(secret));assert.deepEqual(Object.keys(result.meals[0].foods[0]).sort(),['name','nutrition','quantity','unit']);
});
test('actual quantity scales each food; missing and pending meals do not inflate daily totals',()=>{
 const result=mealImageSnapshot([record([entry(250)]),record([entry(100,null)]),record([entry(300)],{status:'进行中'})],'2026-11-11');
 assert.deepEqual(result.nutrition,{calories_kcal:250,protein_g:25,carbs_g:30,fat_g:5});assert.deepEqual(result.meals[0].foods[0].nutrition,result.nutrition);assert.equal(result.meals[1].nutrition,null);assert.equal(result.meals[1].foods[0].nutrition,null);assert.equal(result.meals[2].nutrition,null);
});
test('legacy food totals remain per-portion, legacy unknown food nutrition stays missing',()=>{
 const analysis={meal_name:'午餐',foods:[{name:'已知',estimated_grams:50,...nutrition},{name:'未知',estimated_grams:20}],...nutrition,confidence:'medium',assumptions:['PRIVATE-ASSUMPTION'],suggestions:['PRIVATE-SUGGESTION']};
 const result=mealImageSnapshot([record([],{detail:JSON.stringify({analysis,notes:'PRIVATE-NOTE'})})],'2026-11-11');assert.deepEqual(result.meals[0].foods[0].nutrition,nutrition);assert.equal(result.meals[0].foods[1].nutrition,null);assert(!JSON.stringify(result).includes('PRIVATE'));assert.deepEqual(Object.keys(result.meals[0].nutrition).sort(),Object.keys(nutrition).sort());
});
test('empty and unreviewed meals are retained without inventing zero; explicit zero stays measured',()=>{
 const empty=record([]),pending=record([entry()]);const detail=JSON.parse(pending.detail);detail.composition.proposals=[];pending.detail=JSON.stringify(detail);
 assert.equal(mealImageSnapshot([empty,pending],'2026-11-11').nutrition,null);assert.equal(mealImageSnapshot([empty],'2026-11-11').meals[0].foods.length,0);
 const zero=Object.fromEntries(Object.keys(nutrition).map(key=>[key,0]));assert.deepEqual(mealImageSnapshot([record([entry(100,zero)])],'2026-11-11').nutrition,zero);
 assert.equal(mealImageSnapshot([record([entry()])],'2026-11-10').meals.length,0);
});
