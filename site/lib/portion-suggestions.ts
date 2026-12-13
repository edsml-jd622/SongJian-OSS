import {canonicalFoodUnit,convertFoodQuantity} from './food-units.ts';
import type {FoodDefinition} from './meal-composition';
import type {Choice} from './basic-food';

export type History={id:string;unit:string;quantity:number;count:number;popular:number[]};
export function recentPortions(rows:{detail:string}[]):History[]{
 const groups=new Map<string,{id:string;unit:string;quantity:number;count:number;freq:Map<number,number>}>();
 for(const {detail} of rows){
  try{
   const meal=JSON.parse(detail);
   for(const entry of meal.composition?.entries??[]){
    const f=entry.food?.facts, shared=meal.sharedFoodRefs?.[entry.id];
    const id=entry.foodId||(shared?'shared:'+shared:f?.source==='TFDA'?'t'+f.code:f?.source==='USDA'?'u'+f.code:f?.source==='OFF'?'off'+f.code:'');
    const unit=canonicalFoodUnit(entry.food.basis.unit);
    const quantity=entry.quantity;
    if(!id||!unit||!Number.isFinite(quantity)||quantity<=0||quantity>100000)continue;
    const key=JSON.stringify([id,unit]);
    const row=groups.get(key)??{id,unit,quantity,count:0,freq:new Map<number,number>()};
    row.count++;
    row.freq.set(quantity,(row.freq.get(quantity)??0)+1);
    groups.set(key,row);
   }
  }catch{}
 }
 // Rows arrive newest first. Stable sorting breaks frequency ties by recency.
 return [...groups.values()].map(({freq,...row})=>({...row,popular:[...freq].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([q])=>q)}));
}
export function savedAmounts(item:Choice,history:History[]){
 const id=item.sharedId?'shared:'+item.sharedId:item.id;
 return history.find(r=>r.id===id&&r.unit===canonicalFoodUnit(item.food.basis.unit))?.popular??[];
}
export function smallDefaults(food:FoodDefinition,unit:string){
 const u=canonicalFoodUnit(unit);
 if(u!=='g'&&u!=='ml')return;
 const name=food.name.trim().toLowerCase().split(/[（(,，]/)[0];
 if(/(食盐|海盐|盐巴|盐|胡椒粉?|辣椒粉|孜然粉|味精|鸡精|肉桂粉)$|^(salt|spices)$/.test(name))return [1,2,3,5];
 if(/(油|醋|酱|生抽|老抽|蜂蜜|糖浆|白糖|砂糖|红糖|果丹皮|果酱|调味汁)$|^(oil|butter|honey|vinegar)$/.test(name))return [5,10,15,20];
 if(/(坚果|杏仁|核桃仁|花生仁|腰果|瓜子|巧克力|蛋白粉|葡萄干|蔓越莓干)$/.test(name))return [10,15,20,30];
}
export function quickAmounts(food:FoodDefinition,unit:string,history:number[],last?:number){
 const toUnit=(n:number)=>convertFoodQuantity(food,n,food.basis.unit,unit);
 const values:number[]=[];
 const put=(n:number)=>{
  if(values.length>=4||!Number.isFinite(n)||n<=0||n>100000||toBase(n)>100000)return;
  if(!values.includes(n))values.push(n);
 };
 const toBase=(n:number)=>convertFoodQuantity(food,n,unit,food.basis.unit);
 for(const amount of history.length?history:last?[last]:[]){
  const q=toUnit(amount);
  if(Math.abs(q*100-Math.round(q*100))<1e-7)put(Math.round(q*100)/100);
 }
 const measured=['g','ml'].includes(canonicalFoodUnit(unit));
 const base=unit===food.basis.unit&&food.facts?.source!=='recipe'?food.basis.amount:1;
 const defaults=smallDefaults(food,unit);
 if(measured&&values.length){
  const anchor=values[0];
  const step=anchor<5?0.5:anchor<15?1:anchor<50?5:anchor<150?10:25;
  for(const factor of [0.5,1.5,2,0.75,1.25])put(Math.round(anchor*factor/step)*step);
 }
 for(const n of defaults??[0.5,1,1.5,2].map(f=>base*f))put(Number(n.toFixed(4)));
 for(const n of [3,4,5,10,20])put(n);
 return values;
}
