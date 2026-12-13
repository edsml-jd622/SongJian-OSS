'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import { financeMoney } from '@/lib/finance';
import type { AssistantActivity } from '@/lib/assistant-activity';
import { travelViewLink } from '@/lib/travel';
import type { WorkflowItem, WorkflowRecord } from '@/lib/assistant-workflow';
import { spaceApi } from './use-space-data';

const path = '/api/private-assistant/workflows';
const status = { draft:'待确认', applied:'已执行', undone:'已撤销', cancelled:'已取消' };
type Review = { conflicts: Record<string,string[]>; signature: string };
type Detail = { record: WorkflowRecord; review?: Review };
const stamp = (time: number) => new Date(time).toLocaleString();

function itemText(item: WorkflowItem) {
 if(item.tool==='task.status'&&item.data.repeat!=='none'){
  const added=item.data.completedDates?.find(d=>!item.before.completedDates?.includes(d));
  const removed=item.before.completedDates?.find(d=>!item.data.completedDates?.includes(d));
  return {title:(added?'完成待办':'重新打开待办')+' · '+item.data.title,detail:'仅本次 · '+(added||removed)};
 }
 if(item.tool==='task.status')return {title:(item.data.done?'完成待办':'重新打开待办')+' · '+item.data.title,
  detail:[item.data.date||'未设日期',item.data.note,item.data.done?'未完成 → 已完成':'已完成 → 未完成'].filter(Boolean).join(' · ')};
 if(item.tool==='schedule.delete')return {title:'删除'+(item.before.kind==='task'?'待办':'日程')+' · '+item.before.title,
  detail:[item.before.date,item.before.start,item.before.end,item.before.place,item.before.note].filter(Boolean).join(' · ')};
 if (item.tool === 'schedule.reschedule') {
  const when=(data:typeof item.data)=>[data.date,data.start||'全天',data.end&&'至 '+data.end].filter(Boolean).join(' ');
  return { title:'改期 · '+item.data.title, detail:when(item.before)+' → '+when(item.data) };
 }
 if (item.tool === 'expense.correct') {
  return { title:'更正支出 · '+item.data.name,
   detail:item.data.date+' · '+financeMoney(item.before.amount,item.before.currency)+' → '+financeMoney(item.data.amount,item.data.currency) };
 }
 if (item.tool === 'schedule.create') {
  const { title, kind, date, start, end, place, note } = item.data;
  return { title: (kind === 'task' ? '待办' : '日程') + ' · ' + title,
   detail: [date || '未设日期',start && (end ? start + '–' + end : start),place,note].filter(Boolean).join(' · ') };
 }
 const { name, amount, currency, date, category, account, note } = item.data;
 return { title: '支出 · ' + name, detail: [date,financeMoney(amount,currency),category,account,note].filter(Boolean).join(' · ') };
}

export function AssistantWorkflowCard({ initial }: { initial: WorkflowRecord }) {
 const [record,setRecord]=useState(initial);
 const [selected,setSelected]=useState(initial.items.filter(item=>item.tool!=='schedule.delete').map(item=>item.id));
 const removal=record.items.find(item=>item.tool==='schedule.delete' && selected.includes(item.id));
 const [review,setReview]=useState<Review>();
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [verifying,setVerifying]=useState(false);
 const [askUndo,setAskUndo]=useState(false);
 const active=useRef(false);
 const refresh=async (signal?:AbortSignal) => {
  setVerifying(true); setError(''); setReview(undefined);
  try {
   const value=await spaceApi<Detail>(path+'?id='+initial.id,{signal});
   if (!signal?.aborted) { setRecord(value.record); setReview(value.review); }
  } catch (cause) {
   if (!signal?.aborted) setError((cause as Error).message);
  } finally {
   if (!signal?.aborted) setVerifying(false);
  }
 };
 useEffect(()=>{
  if (initial.state!=='draft') return;
  const controller=new AbortController();
  void refresh(controller.signal);
  return ()=>controller.abort();
 },[initial.id,initial.state]);

 async function run(action:'apply'|'undo'|'cancel') {
  if (active.current || (action==='apply' && (!review || !selected.length))) return;
  active.current=true; setBusy(true); setError('');
  try {
   const next=await spaceApi<WorkflowRecord>(path,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,id:record.id,...(action==='apply'?{selected,expected:review?.signature,...(removal?.tool==='schedule.delete'?{confirmDelete:removal.recordId}:{})}:{})}),
   });
   setRecord(next);setAskUndo(false);
   window.dispatchEvent(new Event('songjian-assistant-workflow-updated'));
   if (action!=='cancel') {
    window.dispatchEvent(new Event('songjian-schedule-updated'));
    window.dispatchEvent(new Event('songjian-finance-updated'));
   }
  } catch (cause) {
   setError((cause as Error).message);
   if (action==='apply') setReview(undefined);
  } finally {
   active.current=false;setBusy(false);
  }
 }

 const draft=record.state==='draft';
 const items=draft||record.state==='cancelled'?record.items:record.items.filter(item=>record.selected.includes(item.id));
 return <ControlI18n as="section" className="assistant-travel-card" aria-label="组合任务清单">
  <h3>{record.title}</h3>
  <small>{status[record.state]} · {items.length} <LabelI18n text={"项 ·"}/> {stamp(record.closedAt??record.appliedAt??record.createdAt)}</small>
  {verifying&&<p role="status"><LabelI18n text={"正在核对日程…"}/></p>}
  {items.map(item=>{
   const {title,detail}=itemText(item);
   const text=<span>{title}<small>{detail}</small>
    {!!review?.conflicts[item.id]?.length&&<small><LabelI18n text={"可能重叠 ·"}/> {review.conflicts[item.id].join('、')}</small>}</span>;
   return draft?<label className="assistant-travel-change" key={item.id}>
    <input type="checkbox" checked={selected.includes(item.id)} disabled={busy} onChange={event=>
     setSelected(previous=>event.target.checked?[...previous,item.id]:previous.filter(id=>id!==item.id))}/>
    {text}
   </label>:<div className="assistant-travel-change" key={item.id}>{text}</div>;
  })}
  {error&&<p className="assistant-error" role="alert">{error}</p>}
  {draft&&<div className="assistant-goal-actions">
   <button type="button" className="quiet" disabled={busy} onClick={()=>void run('cancel')}><LabelI18n text={"取消草稿"}/></button>
   {!review&&error&&<button type="button" disabled={busy||verifying} onClick={()=>void refresh()}><LabelI18n text={"重新核对"}/></button>}
   <button type="button" className="assistant-goal-primary" disabled={busy||verifying||!review||!selected.length}
    onClick={()=>void run('apply')}>{busy?<LabelI18n text={"正在保存…"}/>:removal?.tool==='schedule.delete'?'确认删除这条记录':'确认执行 '+selected.length+' 项'}</button>
  </div>}
  {record.state==='applied'&&<div className="assistant-goal-actions">
   {items.some(item=>item.tool==='schedule.create'||item.tool==='schedule.reschedule'||item.tool==='task.status')&&<a href="/space?section=schedule"><LabelI18n text={"查看日程"}/></a>}
   {items.some(item=>item.tool==='expense.create'||item.tool==='expense.correct')&&<a href="/space?section=finance"><LabelI18n text={"查看记账"}/></a>}
   {askUndo?<><button type="button" className="quiet" disabled={busy} onClick={()=>setAskUndo(false)}><LabelI18n text={"保留记录"}/></button>
    <button type="button" className="assistant-goal-primary" disabled={busy} onClick={()=>void run('undo')}><LabelI18n text={"确认撤销"}/> {items.length} <LabelI18n text={"项"}/></button></>
    :<button type="button" className="quiet" onClick={()=>setAskUndo(true)}><LabelI18n text={"撤销这次任务"}/></button>}
  </div>}
 </ControlI18n>;
}

function ActivityCard({row}:{row:AssistantActivity}) {
 const [busy,setBusy]=useState(false), [error,setError]=useState('');
 const undo=async()=>{
  if (busy||!row.undoable||!window.confirm('撤销这次修改？'))return;
  setBusy(true);setError('');
  try{
   const isTravel=row.kind==='travel';
   await spaceApi(isTravel?'/api/private-assistant/activity'
    :'/api/nutrition-coach?tz='+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone),{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(isTravel?{action:'undo-travel',id:row.id}:{action:'undo',id:row.id,expected:row.expected}),
   });
   window.dispatchEvent(new Event('songjian-assistant-workflow-updated'));
   if(row.kind==='travel'){
    window.dispatchEvent(new CustomEvent('songjian-travel-updated',{detail:row.tripId}));
    window.dispatchEvent(new Event('songjian-schedule-updated'));
   }else window.dispatchEvent(new Event('nutrition-goals-updated'));
  }catch(cause){setError((cause as Error).message);}
  finally{setBusy(false);}
 };
 return <details className="assistant-travel-card"><summary>{row.kind==='travel'?'行程 · '+row.title:'摄入目标调整'} · {row.undone?'撤销记录':'已执行'} · {stamp(row.createdAt)}</summary>
  {row.kind==='travel'?<>
   <p>{[row.date,row.dayTitle].filter(Boolean).join(' · ')}{row.calendarCount?' · 已同步日程 '+row.calendarCount+' 项':''}</p>
   <ul>{row.details.map((detail,index)=><li key={index}>{detail}</li>)}</ul>
   <a href={travelViewLink({trip:row.tripId})}><LabelI18n text={"打开行程"}/></a>
  </>:<dl>{([
   ['calories_kcal','热量','kcal'],['protein_g','蛋白质','g'],['carbs_g','碳水','g'],['fat_g','脂肪','g'],
  ] as const).map(([key,label,unit])=><div key={key}><dt>{label}</dt><dd>{row.before?row.before[key]+' → ':''}{row.after[key]} {unit}</dd></div>)}</dl>}
  {row.undoable&&<button type="button" className="quiet" disabled={busy} onClick={()=>void undo()}><LabelI18n text={"撤销这次修改"}/></button>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}

export function AssistantWorkflowHistory() {
 const [open,setOpen]=useState(false);
 const [rows,setRows]=useState<WorkflowRecord[]>();
 const [activity,setActivity]=useState<AssistantActivity[]>();
 const [error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const [chosen,setChosen]=useState('');
 useEffect(()=>{
  if(!open) return;
  const controller=new AbortController();
  const update=()=>{setError('');void Promise.all([
   spaceApi<WorkflowRecord[]>(path,{signal:controller.signal}),
   spaceApi<AssistantActivity[]>('/api/private-assistant/activity',{signal:controller.signal}),
  ])
   .then(([records,items])=>{if(!controller.signal.aborted){setRows(records);setActivity(items);}})
   .catch(cause=>{if(!controller.signal.aborted)setError(cause.message);});};
  update();
  window.addEventListener('songjian-assistant-workflow-updated',update);
  return()=>{controller.abort();window.removeEventListener('songjian-assistant-workflow-updated',update);};
 },[open,reload]);
 const record=rows?.find(row=>row.id===chosen);
 return <details className="assistant-travel-resume" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary><LabelI18n text={"任务记录"}/></summary>
  {open&&<>
   {!rows&&!error&&<p role="status"><LabelI18n text={"正在读取任务…"}/></p>}
   {error&&<p role="alert">{error} <button type="button" onClick={()=>setReload(value=>value+1)}><LabelI18n text={"重试"}/></button></p>}
   {rows?.length===0&&activity?.length===0&&<p><LabelI18n text={"还没有任务记录。"}/></p>}
   {activity?.map(row=><ActivityCard key={row.kind+row.id} row={row}/>)}
   {rows?.map(row=><button type="button" key={row.id} aria-pressed={row.id===chosen}
    onClick={()=>setChosen(previous=>previous===row.id?'':row.id)}>{row.title} · {status[row.state]}</button>)}
   {record&&<AssistantWorkflowCard key={record.id+record.state} initial={record}/>}
  </>}
 </details>;
}
