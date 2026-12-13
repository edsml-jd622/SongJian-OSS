'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import type { AssistantExpenseDraft } from '@/lib/assistant-expense';
import { financeMoney, type FinanceEntryInput } from '@/lib/finance';
import { spaceApi } from './use-space-data';
import FinanceEditor, { assistantWriteId } from './finance-editor';
import '@/app/finance.css';

import type { SavedCardProps } from '@/lib/assistant-saved-card';

export default function AssistantExpenseCard({draft,initial,onReceipt}:{draft:AssistantExpenseDraft}&SavedCardProps) {
 const [editor,setEditor]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const [saved,setSaved]=useState<FinanceEntryInput|undefined>(initial?.expense);
 const status=useRef<HTMLParagraphElement>(null);
 const [restored,setRestored]=useState(!!initial?.restored);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const undoId=useRef(initial?.undoId??crypto.randomUUID());
 async function undo(){
  if(!saved||!draft.before||pending)return;
  setPending(true);setError('');
  try{
   await spaceApi('/api/finance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    action:'correct-expense',id:draft.id,revision:draft.revision+1,writeId:undoId.current,
    expectedWriteId:await assistantWriteId(draft.id,draft.revision,saved),data:{amount:draft.before.amount,currency:draft.before.currency},
   })});
   setRestored(true);
   onReceipt?.({restored:true,expense:saved,undoId:undoId.current});
   window.dispatchEvent(new Event('songjian-finance-updated'));
  }catch(reason){setError((reason as Error).message);}
  finally{setPending(false);}
 }
 const data=(restored?draft.before:saved)??draft.data;
 const correction=draft.before;
 const heading=correction?'支出更正草稿':'支出草稿';
 useEffect(()=>{
  if (saved||dismissed) status.current?.focus({preventScroll:true});
 },[saved,dismissed,restored]);

 return <section className="assistant-goals assistant-expense-card" aria-label={heading}>
  <h3>{heading}</h3>
  {!dismissed&&<>
   <strong>{data.name}</strong>
   <dl>
    {correction&&!restored&&<div><dt><LabelI18n text={"原金额"}/></dt><dd>{financeMoney(correction.amount,correction.currency)}</dd></div>}
    <div><dt>{correction&&!restored?'更正后':<LabelI18n text={"金额"}/>}</dt><dd>{data.currency?financeMoney(data.amount,data.currency):(data.amount/100).toFixed(2)+' · 待选择币种'}</dd></div>
    <div><dt><LabelI18n text={"日期"}/></dt><dd>{data.date}</dd></div>
    <div><dt><LabelI18n text={"分类"}/></dt><dd>{data.category}</dd></div>
    {data.account&&<div><dt><LabelI18n text={"账户"}/></dt><dd>{data.account}</dd></div>}
   </dl>
  </>}
  {saved&&<p ref={status} role="status" tabIndex={-1}>{restored?<LabelI18n text={"已撤回修改。"}/>:correction?'已更正支出。':'已入账。'} <a href={'/space?section=finance&financeMonth='+saved.date.slice(0,7)}><LabelI18n text={"查看该月流水"}/></a></p>}
  {saved&&correction&&!restored&&<div className="assistant-goal-actions"><button type="button" disabled={pending} onClick={()=>void undo()}><LabelI18n text={"撤回修改"}/></button></div>}
  {error&&<p role="alert">{error}</p>}
  {dismissed&&<p ref={status} role="status" tabIndex={-1}><LabelI18n text={"已取消支出草稿。"}/></p>}
  {!saved&&!dismissed&&<div className="assistant-goal-actions">
   <button type="button" onClick={()=>setDismissed(true)}><LabelI18n text={"取消草稿"}/></button>
   <button type="button" className="assistant-goal-primary" aria-haspopup="dialog" onClick={()=>setEditor(true)}>{correction?'核对并更正':'核对并入账'}</button>
  </div>}
  {editor&&<FinanceEditor draft={{action:'entry',assistant:draft}} today={data.date} onClose={()=>setEditor(false)}
   onSaved={(_notice,_date,receipt)=>{
    if (!receipt) return;
    setEditor(false);setSaved(receipt);
    if(correction)onReceipt?.({restored:false,expense:receipt,undoId:undoId.current});
    window.dispatchEvent(new Event('songjian-finance-updated'));
   }}/>}
 </section>;
}
