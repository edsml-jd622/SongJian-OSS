import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
const bundle=await build({stdin:{contents:`export * from './lib/basic-food';export * from './lib/food-recipe';export * from './lib/meal-composition';export * from './lib/assistant-meal-library'`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const {basicSearch,fromRow,barcodeValid,packaged,makeRecipe,entryNutrition,foodDefinitionSchema,resolveAssistantMealLibrary}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const rows=JSON.parse(await readFile('public/food-catalog-v1.json'));
assert.ok(rows.length>=3000);
assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
for(const row of rows)assert.ok(foodDefinitionSchema.safeParse(fromRow(row)).success,row[1]);
for(const [q,name] of [['shuizhudan','水煮蛋'],['szd','水煮蛋'],['banana','香蕉'],['米饭','米饭（熟）'],['生米','大米（生）'],['水煮蛋','水煮蛋'],['番茄','西红柿（生）']]){
 const choices=basicSearch(rows,q).map(r=>r[1]);
 assert.ok(choices.includes(name),q+' '+choices);
}
const db={prepare(){return {}},batch:async()=>[{results:[]},{results:[]},{results:[]}]};
const plan=await resolveAssistantMealLibrary(db,'2个水煮蛋、1根香蕉、1碗米饭',crypto.randomUUID());
assert.deepEqual(plan.composition.entries.map(e=>e.quantity),[100,118,150]);
assert.equal(plan.preview.canAnalyze,false);
const personal=structuredClone(plan.composition.entries[0].food);
personal.conversions[0].basisQuantity=60;
const id=crypto.randomUUID();
const custom=await resolveAssistantMealLibrary({...db,batch:async()=>[{results:[{id,food:JSON.stringify(personal)}]},{results:[]},{results:[]}]},'2个水煮蛋',crypto.randomUUID());
assert.equal(custom.composition.entries[0].quantity,120);
assert.equal(custom.composition.entries[0].foodId,id);
for(const bad of ['不要100克香蕉','100克肉','1包水煮蛋'])assert.equal((await resolveAssistantMealLibrary(db,bad,crypto.randomUUID())).composition.entries.length,0);
assert.ok(barcodeValid('3017620422003'));assert.ok(!barcodeValid('3017620422004'));
const example={product_name:'测试',nutriments:{'energy-kcal_100g':150,proteins_100g:10,fat_100g:10,carbohydrates_100g:5,sodium_100g:0.01}};
assert.equal(packaged('3017620422003',example).facts.sodium,10);
delete example.nutriments.proteins_100g;assert.equal(packaged('3017620422003',example),null);
const recipe=makeRecipe('双份',plan.composition.entries,2);
assert.ok(recipe);
assert.equal(entryNutrition({food:recipe,quantity:1}).calories_kcal,Math.round(recipe.nutrition.calories_kcal*50)/100);
assert.equal(makeRecipe('空',[],1),null);
const sample=process.env.SONGJIAN_OFF_SAMPLE;
if(sample){
 const product=JSON.parse(await readFile(sample,'utf8')).product;
 const hit=packaged('3017620422003',product);
 assert.ok(hit&&foodDefinitionSchema.safeParse(hit).success);
 assert.equal(hit.nutrition.calories_kcal,product.nutriments['energy-kcal_100g']);
 console.log('Product lookup parsed',hit.name,hit.nutrition.calories_kcal);
}
console.log('Passed',rows.length,'definitions, search, priority, servings, barcode, recipe');
