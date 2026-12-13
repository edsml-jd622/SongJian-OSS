import { foodDefinitionSchema, fromLegacy } from './meal-composition';
import { canonicalFoodUnit, foodUnitFactor } from './food-units';
import { nutrientLabels, type ModuleAction } from './assistant-module-actions';

export function editPersonalFood(raw:string,action:Extract<ModuleAction,{kind:'foodUnit'|'foodNutrition'}>){
 const saved=JSON.parse(raw);
 const food=saved.version===1?foodDefinitionSchema.parse(saved):fromLegacy(saved);
 if(action.kind==='foodNutrition'){
  const factor=foodUnitFactor(food,action.unit);
  if(!factor)return {error:'这个基准单位无法与食物库换算，请核对单位。'} as const;
  const scale=food.basis.amount/(factor*action.amount);
  const nutrition={...food.nutrition};
  const previous:string[]=[];
  for(const key of Object.keys(action.nutrition) as (keyof typeof nutrientLabels)[]){
   const old=food.nutrition?.[key];
   previous.push(nutrientLabels[key]+' '+(old===undefined?'未填写':Number((old/scale).toFixed(4))+(key==='calories_kcal'?' kcal':' g')));
   nutrition[key]=action.nutrition[key]!*scale;
  }
  const result=foodDefinitionSchema.safeParse({...food,nutrition});
  if(!result.success)return {error:food.nutrition?'营养值超出范围，请核对基准和数值。':'这项食物还没有完整营养，请给出同一基准下的热量、蛋白质、碳水和脂肪。'} as const;
  return {food:result.data,previous:previous.join(' · ')} as const;
 }
 const conversions=food.conversions??[];
 const existing=conversions.find(item=>canonicalFoodUnit(item.unit)===canonicalFoodUnit(action.unit));
 if (action.replace&&!existing) return {error:'没有这项自定义换算，请核对单位名称。'} as const;
 const other=conversions.filter(value=>value!==existing);
 const factor=foodUnitFactor(action.replace?{basis:food.basis,conversions:other}:food,action.equivalentUnit);
 if(factor===undefined)return {error:'请用已有单位说明换算，例如每勺相当于多少'+food.basis.unit+'。'} as const;
 if(!action.replace&&foodUnitFactor(food,action.unit)!==undefined)return {error:'这个单位已经可以换算，请核对现有单位。'} as const;
 const replacement={unit:existing?.unit??action.unit,basisQuantity:action.amount*factor};
 const result=foodDefinitionSchema.safeParse({...food,conversions:action.replace?conversions.map(value=>value===existing?replacement:value):[...other,replacement]});
 const previous=existing?'1 '+existing.unit+' = '+existing.basisQuantity+' '+food.basis.unit:undefined;
 return result.success?{food:result.data,previous} as const:{error:'换算数量或单位数量超出食物库支持的范围。'} as const;
}
