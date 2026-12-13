'use client';
import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import { canonicalFoodUnit, displayFoodQuantity } from '@/lib/food-units';
import type { MealPortionDraft } from '@/lib/assistant-meal-portion';
import { spaceApi } from './use-space-data';

import type { SavedCardProps } from '@/lib/assistant-saved-card';
export default function AssistantMealPortionCard({draft,scope,initial,onReceipt}:{draft:MealPortionDraft;scope:string}&SavedCardProps){
 const [asking,setAsking]=useState(!!draft.suggested&&!initial);
 const [selection,setSelection]=useState(initial?.selection??(draft.choices.length===1?'0':''));
 const [result,setResult]=useState<'saved'|'cancelled'|'restored'|undefined>(initial?(initial.restored?'restored':'saved'):undefined);
 const [canUndo,setCanUndo]=useState(!!initial&&!initial.restored);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const writing=useRef(false);
 const status=useRef<HTMLParagraphElement>(null);
 const title=draft.remove?'移除餐内食物':'调整食物份量';
 const choice=selection===''?undefined:draft.choices[Number(selection)];
 useEffect(()=>{if(result)status.current?.focus({preventScroll:true});},[result]);

 async function save(undo=false){
  if(!choice||writing.current||(undo?!canUndo:!!result))return;
  writing.current=true;setBusy(true);setError('');
  try {
   const receipt=await spaceApi<{undo?:boolean;restored?:boolean}>('/api/private-assistant/health-actions',{method:'POST',headers:{'Content-Type':'application/json','X-Private-Space':scope},
    body:JSON.stringify(undo?{action:'undo-meal-portion',id:draft.id,mealId:choice.mealId}:{id:draft.id,mealId:choice.mealId,entryId:choice.entryId,revision:choice.revision,...(draft.remove?{action:'meal-remove-entry'}:{action:'meal-quantity',amount:draft.amount,unit:draft.unit})}),
   });
   window.dispatchEvent(new Event('songjian-meals-updated'));
   if(receipt.undo||receipt.restored)onReceipt?.({selection,restored:!!receipt.restored});
   setCanUndo(!!receipt.undo);setResult(receipt.restored?'restored':'saved');
  } catch(cause){setError(cause instanceof Error?cause.message:'份量暂时无法保存，请重试。');}
  finally{writing.current=false;setBusy(false);}
 }

 return <section className="assistant-goals assistant-health-card" aria-label={title}>
  <h3>{title}</h3>
  {result&&<p ref={status} role="status" tabIndex={-1}>
   {result==='saved'?<>{draft.remove?'食物已从这餐移除。':'份量已更新。'}  <a href={'/space?section=meal&mealDate='+draft.date}><LabelI18n text={"查看当天饮食"}/></a></>:result==='restored'?<><LabelI18n text={"已撤回修改。"}/> <a href={'/space?section=meal&mealDate='+draft.date}><LabelI18n text={"查看当天饮食"}/></a></>:<LabelI18n text={"已取消草稿。"}/>}
  </p>}
  {canUndo&&<div className="assistant-goal-actions"><button type="button" disabled={busy} onClick={()=>void save(true)}>{busy?'正在撤回…':<LabelI18n text={"撤回修改"}/>}</button></div>}
  {result&&error&&<p className="form-error" role="alert">{error}</p>}
  {!result&&asking&&<div className="assistant-goal-actions">
   <button type="button" className="assistant-goal-primary" onClick={()=>setAsking(false)}><LabelI18n text={"是"}/></button>
   <button type="button" onClick={()=>setResult('cancelled')}><LabelI18n text={"否"}/></button>
  </div>}
  {!result&&!asking&&<form onSubmit={event=>{event.preventDefault();void save();}}>
   <p>{draft.date} · {draft.slot}</p>
   {draft.choices.length>1&&<label><LabelI18n text={"要修改的食物"}/>
    <select required value={selection} disabled={busy} onChange={event=>{setSelection(event.target.value);setError('');}}>
     <option value="" disabled><LabelI18n text={"选择一项"}/></option>
     {draft.choices.map((item,index)=><option key={item.mealId+':'+item.entryId} value={index}><LabelI18n text={"第"}/> {index+1} <LabelI18n text={"项 ·"}/> {item.label} · {item.food} · {displayFoodQuantity(item.before)} {item.basisUnit}</option>)}
    </select>
   </label>}
   {choice&&<dl>
    <div><dt><LabelI18n text={"食物"}/></dt><dd>{choice.food}</dd></div>
    <div><dt><LabelI18n text={"原份量"}/></dt><dd>{displayFoodQuantity(choice.before)} {choice.basisUnit}</dd></div>
    {!draft.remove&&<div><dt><LabelI18n text={"新份量"}/></dt><dd>{draft.amount} {draft.unit}{canonicalFoodUnit(choice.basisUnit)!==canonicalFoodUnit(draft.unit)&&<> · {displayFoodQuantity(choice.after)} {choice.basisUnit}</>}</dd></div>}
   </dl>}
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="assistant-goal-actions">
    <button type="button" disabled={busy} onClick={()=>setResult('cancelled')}><LabelI18n text={"取消草稿"}/></button>
    <button type="submit" className="assistant-goal-primary" disabled={!choice||busy}>{busy?<LabelI18n text={"正在保存…"}/>:draft.remove?'确认移除':'确认调整'}</button>
   </div>
  </form>}
 </section>;
}
