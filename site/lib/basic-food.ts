import type {FoodDefinition,LibraryFood} from './meal-composition';
export type CatalogRow=[string,string,string,(number|null)[],[string,number]|null];
export type Choice=LibraryFood & {origin?:string;sharedId?:string;cover?:string;last?:number};
export function fromRow([id,name,,v,portion]:CatalogRow):FoodDefinition{
 const [calories_kcal,protein_g,carbs_g,fat_g,fiber,sugar,sodium,saturated]=v;
 return {version:1,name,basis:{amount:100,unit:'g'},coverImageId:null,
 ...(portion?{conversions:[{unit:portion[0],basisQuantity:portion[1]}]}:{}),
 nutrition:{calories_kcal:calories_kcal!,protein_g:protein_g!,carbs_g:carbs_g!,fat_g:fat_g!},
 facts:{source:id.startsWith('u')?'USDA':'TFDA',code:id.slice(1),fiber:fiber??undefined,sugar:sugar??undefined,sodium:sodium??undefined,saturated:saturated??undefined}};
}
export const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s，,、()·-]/g,'');
export function score(text:string,query:string,aliases=''){
 const name=norm(text),q=norm(query);
 if(!q)return 1;
 if(name===q)return 100;
 if(name.startsWith(q))return 80;
 if(/^[a-z]{3,}$/.test(q)&&aliases.toLowerCase().startsWith(q+'s,'))return 88;
 if(aliases.split(/[\s,、，]+/).some(x=>norm(x)===q))return 75;
 if(name.includes(q))return 65;
 if(norm(aliases).includes(q))return 45;
 if(q.length>=2&&[...q].every(c=>name.includes(c)))return 30;
 return 0;
}
export function basicSearch(rows:CatalogRow[],query:string,limit=16){
 const q=norm(query);
 if(!q)return rows.slice(0,6);
 return rows.map(row=>({row,weight:score(row[1],q,row[2])})).filter(x=>x.weight)
 .sort((a,b)=>b.weight-a.weight||a.row[1].length-b.row[1].length).slice(0,limit).map(x=>x.row);
}
export function barcodeValid(s:string){
 if(!/^(?:\d{8}|\d{12,14})$/.test(s)||/^0+$/.test(s))return false;
 return [...s].reverse().reduce((sum,n,i)=>sum+Number(n)*(i%2?3:1),0)%10===0;
}
export function packaged(code:string,p:any):FoodDefinition|null{
 const n=p?.nutriments;
 const name=[p?.brands,p?.product_name_zh||p?.product_name].filter(x=>typeof x==='string'&&x.trim()).join(' ').trim().slice(0,100);
 if(!barcodeValid(code)||!name||!n||!p?.product_name_zh&&!p?.product_name)return null;
 const value=(k:string)=>{
  const raw=n[k+'_100g'];if(typeof raw!=='number'&&!(typeof raw==='string'&&raw.trim()))return;
  const v=Number(raw);return Number.isFinite(v)&&v>=0&&v<=100000?v:undefined;
 };
 const kj=value('energy-kj')??value('energy');
 const calories_kcal=value('energy-kcal')??(kj===undefined?undefined:Math.round(kj/4.184*100)/100);
 const protein_g=value('proteins'),fat_g=value('fat'),carbs_g=value('carbohydrates');
 if(calories_kcal===undefined||calories_kcal>1000||protein_g===undefined||fat_g===undefined||carbs_g===undefined||Math.max(protein_g,fat_g,carbs_g)>100)return null;
 const unit=/\bml\b|毫升|\d\s*(?:ml|l)\b/i.test(p.quantity||p.serving_size||'')?'ml':'g';
 const serving=String(p.serving_size||'').match(/(\d+(?:\.\d+)?)\s*(g|ml)\b/i);
 const sodium=value('sodium');
 return {version:1,name,coverImageId:null,basis:{amount:100,unit},nutrition:{calories_kcal,protein_g,carbs_g,fat_g},
 ...(serving&&serving[2].toLowerCase()===unit&&+serving[1]>0&&+serving[1]<=10000?{conversions:[{unit:'份',basisQuantity:+serving[1]}]}:{}),
 facts:{source:'OFF',code,fiber:value('fiber'),sugar:value('sugars'),saturated:value('saturated-fat'),sodium:sodium===undefined?undefined:Math.round(sodium*1000)}};
}
