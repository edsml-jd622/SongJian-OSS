import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNutritionLabel} from './nutrition-label.ts';
test('English and Chinese labels preserve label energy, decimals, NRV and zero',()=>{
 const label=parseNutritionLabel('Nutrition per 100g\nEnergy 840kJ / 200kcal\nFat 0g 0%\nCarbohydrate 30,5g 10%\nProtein 12.5g 25%');
 assert.deepEqual(label.nutrition,{calories_kcal:'200',protein_g:'12.5',carbs_g:'30.5',fat_g:'0'});assert.equal(label.amount,'100');assert.equal(label.unit,'g');
 const chinese=parseNutritionLabel('每100毫升\n能量 418.4 千焦\n蛋 白 质 3.5 克 6%\n碳水化合物 5克\n脂肪 2克');
 assert.deepEqual(chinese.nutrition,{calories_kcal:'100',protein_g:'3.5',carbs_g:'5',fat_g:'2'});assert.equal(chinese.unit,'ml');
});
test('multiple columns, less-than values, missing units and saturated fat never become guessed values',()=>{
 const value=parseNutritionLabel('Per 100g / per 30g\nEnergy 200kcal 60kcal\nProtein 10g 3g\nCarbohydrate <0.5g\nSaturated fat 2g\nSalt 1g');
 assert.deepEqual(value.nutrition,{calories_kcal:'',protein_g:'',carbs_g:'',fat_g:''});assert.equal(value.amount,'');assert.ok(value.warnings.length);
 assert.equal(parseNutritionLabel('Protein 20\nFat 3\nCalories 250').nutrition.calories_kcal,'250');
 assert.equal(parseNutritionLabel('Protein 20\nFat 3').nutrition.protein_g,'');
});
test('range energy and ambiguous duplicated nutrients stay blank; literal zero is retained',()=>{
 assert.equal(parseNutritionLabel('Energy <5 kcal').nutrition.calories_kcal,'');
 assert.equal(parseNutritionLabel('Protein 3g\nProtein 9g').nutrition.protein_g,'');
 assert.equal(parseNutritionLabel('Calories 0').nutrition.calories_kcal,'0');
});
