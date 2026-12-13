import spelling from './food-spelling.json';
import {norm,score} from './basic-food';
import type {LibraryFood} from './meal-composition';

const syllables=spelling.split(' ');
function matchName(name:string,q:string){
 const direct=score(name,q);
 if(direct||!/[a-z]/.test(q))return direct;
 const parts=[...norm(name)].map(c=>syllables[c.charCodeAt(0)-0x4e00]||c);
 return score(parts.join(''),q)||score(parts.map(s=>s[0]).join(''),q);
}
export function personalResults(items:LibraryFood[],query:string,rank=new Map<string,number>(),hits=new Set<string>()){
 const q=norm(query);
 if(!q)return items.slice();
 const weight=(x:LibraryFood)=>matchName(x.food.name,q)||(hits.has(x.food.name)?40:0);
 const own=(x:LibraryFood)=>!x.food.facts||x.food.facts.source==='recipe';
 return items.map(item=>({item,value:weight(item)})).filter(x=>x.value)
 .sort((a,b)=>Number(own(b.item))-Number(own(a.item))||b.value-a.value||
 (rank.get(b.item.id)??0)-(rank.get(a.item.id)??0))
 .map(x=>x.item);
}
