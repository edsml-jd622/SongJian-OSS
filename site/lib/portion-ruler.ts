import {canonicalFoodUnit} from './food-units.ts';

export function rulerSteps(name:string,unit:string,start:number){
 const u=canonicalFoodUnit(unit);
 const base=name.trim().split(/[（(，,]/)[0].trim();
 if(u==='kg'||u==='l')return [0.001,0.01,0.1];
 if(u==='斤'||u==='两')return [0.01,0.1,0.5];
 if(!['g','ml'].includes(u))return [0.05,0.1,0.5];
 if(/(盐|盐巴|胡椒粉?|辣椒粉|肉桂粉|孜然粉|味精|鸡精|salt|pepper)$/i.test(base))return [0.01,0.1,0.5];
 if(/(油|醋|酱|蜂蜜|生抽|老抽|糖浆|白糖|砂糖|酱汁|油膏|调味汁|oil|vinegar)$/i.test(base))return [0.1,0.5,1];
 if(start>=600||/(牛奶|饮用水|矿泉水|纯净水|西瓜|water|milk)$/i.test(base))return [1,10,50];
 if(start>=200||/(鸡腿肉|鸡胸肉|牛肉|猪肉|羊肉|beef|chicken)$/i.test(base))return [1,5,10];
 if(start>0&&start<=5)return [0.01,0.1,0.5];
 if(start>0&&start<=20)return [0.1,0.5,1];
 return [0.1,1,5];
}
export const tickValue=(tick:number,step:number)=>Number((tick*step).toFixed(5));
