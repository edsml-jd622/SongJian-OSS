import basicFoods from './food-core.json';
import {fromRow,type CatalogRow} from './basic-food';
import { amountOf, quantityToken } from './assistant-food-quantity';
import { relatedFoodName } from './assistant-food-names';
import { compositionSchema, entryNutrition, foodDefinitionSchema, foodRevision, fromLegacy, type Composition, type FoodDefinition, type MealEntry } from './meal-composition';
import { mealPresetSchema } from './food-editing';
import { canonicalFoodUnit, foodUnitFactor, foodUnitToken } from './food-units';
import { foodSchema } from './meal';
import type { AssistantMealLibraryPreview, MealSuggestion } from './assistant-health-actions';

const key = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[。！!]+$/, '');
const unitToken = '(公斤|千克|公克|毫升|毫克|kg|ml|mg|[gl]|克|升|[个枚份杯碗片勺块瓶袋根颗只条包])';

const separators = /[、,，;；\r\n]+/;
const connectors = /以及|还有|加上|外加|和/;
type SavedPick = { name: string; entries: Omit<MealEntry,'id'>[]; source: 'food' | 'preset' | 'basic' };
type Match = { pick: SavedPick; scale: number } | { text: string; issue: 'quantity' | 'ambiguous' | 'unmatched'; term?:string; options?:MealSuggestion['options'] };

function decode<T>(raw:string, parse:(input:unknown)=>T):T|undefined {
 try { return parse(JSON.parse(raw)); } catch { return undefined; }
}

export async function resolveAssistantMealLibrary(db: D1Database, notes: string, draftId: string) {
 const [catalog, presets, aliases] = await db.batch([
  db.prepare('SELECT id,food FROM favorite_foods ORDER BY id'),
  db.prepare('SELECT id,value FROM meal_presets ORDER BY id'),
  db.prepare('SELECT alias,food_id FROM assistant_food_aliases'),
 ]);
 const foodsByName = new Map<string,SavedPick[]>(), presetsByName = new Map<string,SavedPick[]>();
 const foodsById=new Map<string,SavedPick>();
 const insert = (map:Map<string,SavedPick[]>, pick:SavedPick) => {
  const name = key(pick.name);
  map.set(name, [...(map.get(name) ?? []), pick]);
 };
 for (const row of catalog.results as {id:string;food:string}[]) {
  const food = decode<FoodDefinition>(row.food, raw => {
   const modern=foodDefinitionSchema.safeParse(raw);
   return modern.success ? modern.data : foodDefinitionSchema.parse(fromLegacy(foodSchema.parse(raw)));
  });
  if (food) {
   delete food.preparations;
   const pick:SavedPick={name:food.name,source:'food',entries:[{foodId:row.id,food,quantity:food.basis.amount}]};
   insert(foodsByName,pick);
   foodsById.set(row.id,pick);
  }
 }
 for (const row of presets.results as {id:string;value:string}[]) {
  const preset = decode(row.value, raw=>mealPresetSchema.parse(raw));
  if (preset) insert(presetsByName,{name:preset.name,source:'preset',entries:preset.entries});
 }

 const terms = [...new Set([...foodsByName.values()].flatMap(picks=>picks.flatMap(pick=>pick.entries.flatMap(entry=>[entry.food.basis.unit,...(entry.food.conversions??[]).map(c=>c.unit)]))).map(foodUnitToken))]
  .filter(Boolean).sort((a,b)=>b.length-a.length).map(unit=>unit.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 const token = terms.length ? '('+terms.join('|')+'|'+unitToken.slice(1,-1)+')' : unitToken;
 const prefix = new RegExp('^'+quantityToken+token+'(.+)$','i');
 const suffix = new RegExp('^(.+?)'+quantityToken+token+'$','i');
 const remembered=new Map((aliases.results as {alias:string;food_id:string}[]).map(row=>[row.alias,foodsById.get(row.food_id)]));

 function match(text: string): Match {
  const normalized = key(text).replace(/^(?:(?:吃了|喝了|用|照着|按|选|添加)\s*)+/, '');
  const preset = presetsByName.get(normalized) ?? [];
  const food = foodsByName.get(normalized) ?? [];
  if (preset.length+food.length>1) return {text,issue:'ambiguous'};
  if (preset.length) return {pick:preset[0],scale:1};
  if (food.length) return {text,issue:'quantity'};
  const start = normalized.match(prefix), end = normalized.match(suffix);
  const portions = [...(start ? [[start[3],start[1],start[2]]] : []), ...(end ? [[end[1],end[2],end[3]]] : [])];
  for (const [name,amount,unit] of portions) {
   const alias=remembered.get(name);
   const foods = foodsByName.get(name) ?? (alias?[alias]:[]);
   const presets = unit==='份' ? presetsByName.get(name) ?? [] : [];
   if (foods.length+presets.length>1) return {text,issue:'ambiguous'};
   const quantity = amountOf(amount);
   if (!(quantity>0 && quantity<=100000)) return {text,issue:'quantity'};
   if (presets.length) return {pick:presets[0],scale:quantity};
   if (foods.length) {
    const food = foods[0].entries[0].food;
    const factor = foodUnitFactor(food,unit);
    return factor !== undefined ? {pick:foods[0],scale:quantity*factor/food.basis.amount} : {text,issue:'quantity'};
   }
  }
  for (const [name,amount,unit] of portions) {
   if (name.length<2 || name.length>100 || !(amountOf(amount)>0 && amountOf(amount)<=100000) || /不要|不加|不吃|不含|如果/.test(name)) continue;
   const candidates=[...foodsByName].filter(([saved,picks])=>picks.length===1 && (saved.includes(name)||relatedFoodName(name,saved))
    && !separators.test(picks[0].name) && foodUnitFactor(picks[0].entries[0].food,unit)!==undefined);
   candidates.sort(([a],[b])=>a.length-b.length || a.localeCompare(b,'zh'));
   const options=candidates.slice(0,5).map(([, [pick]])=>({
    name:pick.name,replacement:amount+unit+pick.name,foodId:pick.entries[0].foodId!,
   }));
   if(options.length) return {text,issue:'unmatched',term:name,options};
  }
  for(const [name,amount,unit] of portions){
   if(!Object.hasOwn(basicFoods,name))continue;
   const entry=fromRow(basicFoods[name as keyof typeof basicFoods] as CatalogRow);
   const factor=foodUnitFactor(entry,unit);
   const qty=amountOf(amount);
   if(!factor||!qty||qty<=0||qty*factor>100000)continue;
   return {pick:{source:'basic',name:entry.name,entries:[{foodId:null,food:entry,quantity:qty*factor}]},scale:1};
  }
  return {text,issue:'unmatched'};
 }

 const pieces = notes.split(separators).map(text=>text.trim()).filter(Boolean);
 const matches = pieces.flatMap(piece => {
  const result = match(piece);
  return 'issue' in result && result.issue==='unmatched' && !result.options && connectors.test(piece)
   ? piece.split(connectors).map(text=>text.trim()).filter(Boolean).map(match)
   : [result];
 });
 const entries: MealEntry[] = [];
 const items: AssistantMealLibraryPreview['items'] = [], remaining: AssistantMealLibraryPreview['remaining'] = [];
 let suggestion:MealSuggestion|undefined;
 let cursor=0;
 for (const result of matches) {
  if ('issue' in result) {
   const {text,issue,term,options}=result;
   const offset=notes.indexOf(text,cursor);
   if(!suggestion && options && term && offset>=0) suggestion={text,term,offset,options};
   if(offset>=0)cursor=offset+text.length;
   remaining.push({text,issue});
   continue;
  }
  const {pick,scale} = result;
  const additions = pick.entries.map((entry,index) => ({
   ...entry, id: draftId.slice(0,24)+(entries.length+index+1).toString(16).padStart(12,'0'), quantity:Number((entry.quantity*scale).toFixed(6)),
  }));
  if (!compositionSchema.safeParse({version:1,entries:[...entries,...additions],analysisImageIds:[]}).success) {
   remaining.push({text:pick.name,issue:'quantity'});continue;
  }
  entries.push(...additions);
  items.push(...additions.map(entry => ({
   name:entry.food.name,quantity:entry.quantity,unit:entry.food.basis.unit,
   source:pick.source==='preset' ? pick.name : pick.source==='basic'?'基础食物库 · '+entry.food.facts?.source:null,
   nutrition:entryNutrition(entry),
  })));
 }
 const composition = compositionSchema.parse({version:1,entries,analysisImageIds:[]});
 const receipt = await foodRevision(JSON.stringify({composition,items,remaining}));
 return { composition, suggestion, preview:{items,remaining,receipt,canAnalyze:remaining.some(item=>item.issue==='unmatched')||entries.some(entry=>entry.food.nutrition===null)} };
}

const measuredUnit='(公斤|千克|公克|毫升|毫克|kg|ml|mg|[gl]|克|升)';
const measuredPrefix=new RegExp('^'+quantityToken+'\\s*'+measuredUnit+'(?:\\s+|(?=[^a-z]))(.+)$','i');
const measuredSuffix=new RegExp('^(.+?)\\s*'+quantityToken+'\\s*'+measuredUnit+'$','i');

// Give each measured addition an entry ID so the estimate fills its own nutrition.
export function stageMeasuredMealAdditions(composition:Composition,remaining:AssistantMealLibraryPreview['remaining'],draftId:string) {
 const entries=[...composition.entries];
 const unresolved=remaining.filter(item=>{
  if(item.issue!=='unmatched'||entries.length>=30)return true;
  const text=item.text.normalize('NFKC').trim().replace(/[。！!]+$/,'');
  const prefix=measuredPrefix.exec(text),suffix=measuredSuffix.exec(text);
  const name=(prefix?.[3]??suffix?.[1])?.trim();
  const quantity=amountOf(prefix?.[1]??suffix?.[2]??'');
  const unit=prefix?.[2]??suffix?.[3];
  if(!name||!unit||!quantity||quantity>100000||!/^[\p{L}\p{M}][\p{L}\p{M}\s()·-]{0,99}$/u.test(name)
   ||/不要|不用|不加|不放|别加|不吃|不含|无油|少油|少量|只用|如果|多少/.test(name))return true;
  const id=draftId.slice(0,24)+(entries.length+1).toString(16).padStart(12,'0');
  entries.push({id,foodId:null,quantity,food:{version:1,name,basis:{amount:quantity,unit:canonicalFoodUnit(unit)},nutrition:null,coverImageId:null}});
  return false;
 });
 return {composition:{...composition,entries},remaining:unresolved};
}
