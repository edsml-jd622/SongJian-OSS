import {compositionTotals,foodDefinitionSchema,type FoodDefinition,type MealEntry} from './meal-composition.ts';
export function makeRecipe(name:string,entries:MealEntry[],servings:number){
 if(!Number.isInteger(servings)||servings<=0||servings>100||!entries.length||entries.length>30||
 entries.some(x=>!(x.quantity>0&&x.quantity<=100000)))return null;
 const nutrition=compositionTotals(entries);
 if(!nutrition)return null;
 const extra:Partial<Record<'sugar'|'fiber'|'sodium'|'saturated',number>>={};
 for(const id of ['sugar','fiber','sodium','saturated'] as const){
  if(entries.every(e=>e.food.facts?.[id]!=null))extra[id]=Number(entries.reduce((s,e)=>s+e.food.facts![id]!*e.quantity/e.food.basis.amount,0).toFixed(3));
 }
 const recipe:FoodDefinition={version:1,name:name.trim(),coverImageId:null,basis:{amount:servings,unit:'份'},nutrition,
 facts:{source:'recipe',code:'v1',servings,...extra,ingredients:entries.map(e=>({name:e.food.name,amount:e.quantity,unit:e.food.basis.unit}))}};
 const result=foodDefinitionSchema.safeParse(recipe);
 return result.success?result.data:null;
}
