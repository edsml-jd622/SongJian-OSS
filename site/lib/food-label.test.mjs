import test from 'node:test';
import assert from 'node:assert/strict';
import {foodLabelValues,foodLabelResultSchema} from './food-label.ts';
import {entryNutrition} from './meal-composition.ts';
const result={basis:{amount:22,unit:'g'},basis_kind:'serving',nutrition:{calories_kcal:96,protein_g:1.3,carbs_g:16,fat_g:2.8},complete:true};
test('exact serving values fill a food and scale only when quantity changes',()=>{
 const value=foodLabelValues(foodLabelResultSchema.parse(result));
 const entry={id:'synthetic',foodId:null,quantity:22,food:{version:1,name:'合成薯片',coverImageId:null,...value}};
 assert.deepEqual(entryNutrition(entry),result.nutrition);
 assert.deepEqual(entryNutrition({...entry,quantity:44}),{calories_kcal:192,protein_g:2.6,carbs_g:32,fat_g:5.6});
});
test('missing OCR values never become zero or an automatically calculated fourth value',()=>{
 const partial=foodLabelResultSchema.parse({...result,complete:false,nutrition:{...result.nutrition,protein_g:null}});
 assert.throws(()=>foodLabelValues(partial),/原表单已保留/);
 assert.equal(foodLabelResultSchema.safeParse({...partial,complete:true}).success,false);
});
test('explicit zero and serving without gram weight are retained',()=>{
 const zero=foodLabelValues(foodLabelResultSchema.parse({...result,basis:{amount:1,unit:'份'},nutrition:{calories_kcal:0,protein_g:0,carbs_g:0,fat_g:0}}));
 assert.equal(zero.basis.unit,'份');assert.equal(zero.nutrition.protein_g,0);
});
test('untrusted OCR contract rejects invalid basis, ranges, nonfinite and extra text',()=>{
 for(const change of [{basis:null},{basis:{amount:0,unit:'g'}},{basis_kind:'weight'},{nutrition:{...result.nutrition,fat_g:-1}},{nutrition:{...result.nutrition,fat_g:Infinity}},{text:'unneeded raw OCR'}])
  assert.equal(foodLabelResultSchema.safeParse({...result,...change}).success,false);
});
