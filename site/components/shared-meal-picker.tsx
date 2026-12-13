'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import { LocalizedControl, UiText } from './language';
import { FoodPortion, FoodSheet, FoodThumbnail, Quantity, foodFormat } from './food-ui';
import {OriginTag} from './catalog-choices';
import { compositionSchema, compositionTotals, type MealEntry } from '@/lib/meal-composition';
import { sharedCoverUrl, sharedPresetEntries, type SharedFoodCatalog } from '@/lib/shared-food';

type Draft = { title: string; items: MealEntry[]; quantities: string[] };
export type ReceiveMealEntries = (entries: MealEntry[], origin?: DOMRect, refs?: Record<string, string>) => void;

export default function SharedMealPicker({entries,onEntries,query,catalogs,added}:{
 entries:MealEntry[];onEntries:ReceiveMealEntries;query:string;catalogs:SharedFoodCatalog[];added:(name:string)=>void;
}){
 const [draft,setDraft]=useState<Draft|null>(null);
 const [draftError,setDraftError]=useState('');
 const match=(name:string)=>name.normalize('NFKC').toLowerCase().includes(query.trim().normalize('NFKC').toLowerCase());
 const previewTotal = draft && compositionTotals(draft.items.flatMap((item, index) => {
  const quantity = Number(draft.quantities[index]);
  return Number.isFinite(quantity) && quantity > 0 && quantity <= 100000 ? [{ ...item, quantity }] : [];
 }));
 function select(title: string, items: MealEntry[]) {

  setDraftError('');
  setDraft({ title, items, quantities: items.map(item => String(item.quantity)) });
 }

 function add() {
  if (!draft) return;
  const quantities = draft.quantities.map(Number);
  if (!quantities.some(quantity => quantity > 0) || quantities.some(quantity => !Number.isFinite(quantity) || quantity < 0 || quantity > 100000)) {
   setDraftError('请填写有效份量，至少保留一项食物。');
   return;
  }
  const refs: Record<string, string> = {};
  const additions = draft.items.flatMap((item, index) => {
   if (!quantities[index]) return [];
   const id = crypto.randomUUID();
   refs[id] = item.id;
   return [{ ...item, id, quantity: quantities[index] }];
  });
  const checked = compositionSchema.safeParse({ version: 1, analysisImageIds: [], entries: [...entries, ...additions] });
  if (!checked.success) {
   setDraftError('一餐最多 30 项食物，请检查数量与营养上限。');
   return;
  }
  onEntries(checked.data.entries, undefined, refs);
  added(draft.title);
  setDraft(null);
 }

 return <>
  {catalogs.flatMap(c=>c.presets.filter(p=>match(p.name)||p.entries.some(e=>match(e.food.name))).map(item=>
   <button className="food-picker-row" type="button" key={c.group.id+':'+item.id} onClick={()=>select(item.name,sharedPresetEntries(item,c.portions))}>
    {item.hasCover&&<FoodThumbnail src={sharedCoverUrl(c.group.id,item)}/>}
    <span className="food-card-copy"><b>{item.name}</b><small>{item.entries.map(e=>e.food.name).join('、')}</small><small>{c.group.name}</small></span>
    <OriginTag kind="shared" group={c.group.name}/><Plus size={16}/>
   </button>))}
  {draft && createPortal(<FoodSheet title={draft.title} className="food-portion-modal" onClose={() => setDraft(null)}>
   <section className="form-content food-portion-picker">
    <div className="shared-preset-portions">
     {draft.items.map((item, index) => item.food.conversions?.length ? <div key={item.id} className="shared-unit-portion">
      <b>{item.food.name}</b>
      <Quantity entry={{...item,quantity:Number(draft.quantities[index])}} onChange={quantity=>{
       setDraft(current=>current&&({...current,quantities:current.quantities.map((amount,i)=>i===index?String(quantity):amount)}));setDraftError('');
      }}/>
     </div> : <label key={item.id}>
      <span><b>{item.food.name}</b><br/><small>{item.food.basis.unit}</small></span>
      <LocalizedControl as="input" aria-label={item.food.name + '食用数量'} type="number" inputMode="decimal" min="0" max="100000" step="any" value={draft.quantities[index]} onChange={event => {
       const value = event.target.value;
       setDraft(current => current && ({ ...current, quantities: current.quantities.map((amount, i) => i === index ? value : amount) }));
       setDraftError('');
      }}/>
     </label>)}
    </div>
    {draft.items.length === 1 && Number(draft.quantities[0]) > 0 && <div className="portion-preview"><FoodPortion entry={{ ...draft.items[0], quantity: Number(draft.quantities[0]) }}/></div>}
    {draft.items.length > 1 && previewTotal && <p className="portion-preview" aria-live="polite"><UiText text="本次合计"/> {foodFormat(previewTotal.calories_kcal)} kcal</p>}
    <button type="button" className="primary" onClick={add}><UiText text="添加到这一餐"/></button>
    {draftError && <p className="form-error" role="alert"><UiText text={draftError}/></p>}
   </section>
  </FoodSheet>, document.body)}
 </>;
}
