'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {UiText} from './language';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, ListTodo, Pencil, Sparkles } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { financeDate } from '@/lib/finance';
import { taskDay,taskChecked,changeTaskDay,daysFrom, monthGrid, occursOn, repeatLabels, scheduleFields, type ScheduleData, type ScheduleDue, type ScheduleEntry, type ScheduleInput } from '@/lib/life-organizer';
import { deviceToday } from '@/lib/meal-diary';
import ModuleNavigation from './module-navigation';
import ScheduleFields from './schedule-fields';
import { OrganizerDialog, organizerApi, organizerError, organizerWrite } from './life-organizer-ui';
import { spaceApi } from './use-space-data';
import '@/app/life-organizer.css';

const dock=[
 {id:'calendar',name:'月历',icon:CalendarDays},
 {id:'agenda',name:'近期',icon:CalendarRange},
 {id:'tasks',name:'待办',icon:ListTodo},
] as const;
type View=(typeof dock)[number]['id'];
type Draft={id:string;revision:number|null;data:ScheduleInput};
const empty:ScheduleData={entries:[],due:[]};
const shortDate=(date:string)=>date.slice(5).replace('-','月')+'日';
const monthTitle=(month:string)=>Number(month.slice(0,4))+' 年 '+Number(month.slice(5))+' 月';
const startOfDay=(a:ScheduleEntry,b:ScheduleEntry)=>(a.start||'00:00').localeCompare(b.start||'00:00')||a.title.localeCompare(b.title);

export default function Schedule(){
 const [today]=useState(deviceToday),[selected,setSelected]=useState(today),[month,setMonth]=useState(today.slice(0,7));
 const [view,setView]=useState<View>('calendar'),[data,setData]=useState<ScheduleData>(empty),[loading,setLoading]=useState(true);
 const [error,setError]=useState(''),[revision,setRevision]=useState(0),[message,setMessage]=useState(''),[includeDone,setIncludeDone]=useState(false);
 const [draft,setDraft]=useState<Draft|null>(null),[formError,setFormError]=useState(''),[busy,setBusy]=useState(false);
 const writeId=useRef<{body:string;id:string}|null>(null);
 const scheduleLock=useRef(false);
 const [linkedEvent,setLinkedEvent]=useState('');
 const scrolledLink=useRef(false);
 const grid=useMemo(()=>monthGrid(month),[month]),recent=useMemo(()=>daysFrom(today,7),[today]);
 const taskEnd=useMemo(()=>daysFrom(today,32)[31],[today]);
 const from=view==='calendar'?grid[0]:today, to=view==='calendar'?grid[41]:view==='tasks'?taskEnd:recent[6];

 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);
  if (params.get('scheduleTab')==='tasks') setView('tasks');
  setLinkedEvent(params.get('event')??'');
  const date=params.get('date');
  if(!date || !financeDate.safeParse(date).success || date<'1001-01-01' || date>'9998-12-31')return;
  setSelected(date);
  setMonth(date.slice(0,7));
 },[]);

 useEffect(()=>{
  if(!linkedEvent||loading||scrolledLink.current)return;
  const row=document.getElementById('schedule-event-'+linkedEvent);
  if(row){row.scrollIntoView({block:'nearest'});scrolledLink.current=true;}
 },[linkedEvent,loading,data]);

 useEffect(()=>{
  const refresh=()=>setRevision(value=>value+1);
  window.addEventListener('songjian-schedule-updated',refresh);
  return ()=>window.removeEventListener('songjian-schedule-updated',refresh);
 },[]);

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setError('');
  void spaceApi<ScheduleData>(organizerApi('schedule')+'?'+new URLSearchParams({from,to,past:view==='tasks'?'1':'0'}),{signal:controller.signal})
   .then(value=>{if(!controller.signal.aborted)setData(value);})
   .catch(cause=>{if(!controller.signal.aborted)setError(organizerError(cause));})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[from,to,view,revision]);
 const byDay=useMemo(()=>{
  const values=new Map<string,{entries:ScheduleEntry[];due:ScheduleDue[]}>();
  for(const date of new Set([...grid,...recent])) {
   const entries=data.entries.filter(row=>occursOn(row,date)).sort(startOfDay);
   const due=data.due.filter(row=>row.date===date);
   values.set(date,{entries,due});
  }
  return values;
 },[data,grid,recent]);
 function changeView(value:View){
  if(view===value)return;
  setView(value);setMessage('');window.scrollTo({top:0,behavior:'instant'});
 }
 function select(date:string){if(!date||date<'1001-01-01'||date>'9998-12-31')return;setSelected(date);setMonth(date.slice(0,7));}
 function moveMonth(step:number){
  const value=new Date(month+'-01T00:00:00Z');value.setUTCMonth(value.getUTCMonth()+step);
  select(value.toISOString().slice(0,10));
 }
 function open(date=selected,row?:ScheduleEntry){
  setMessage('');setFormError('');writeId.current=null;
  if(row){const {id,revision,...fields}=row;setDraft({id,revision,data:fields});}
  else setDraft({id:crypto.randomUUID(),revision:null,data:{title:'',kind:view==='tasks'?'task':'event',date:view==='tasks'?'':date,start:'',end:'',repeat:'none',place:'',note:'',done:false}});
 }
 function change(fields:Partial<ScheduleInput>){setDraft(value=>value&&({...value,data:{...value.data,...fields}}));}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!draft||busy||scheduleLock.current)return;
  const checked=scheduleFields.safeParse(draft.data);
  if(!checked.success){setFormError('请填写标题和日程日期，并核对开始及结束时间。');return;}
  scheduleLock.current=true;setBusy(true);setFormError('');
  const body={action:'save',id:draft.id,revision:draft.revision,data:checked.data};
  const encoded=JSON.stringify(body);
  if(writeId.current?.body!==encoded)writeId.current={body:encoded,id:crypto.randomUUID()};
  try{
   await organizerWrite('schedule',{...body,writeId:writeId.current.id});
   if(view==='calendar'&&checked.data.date)select(checked.data.date);
   setDraft(null);setMessage('已保存');setRevision(value=>value+1);
  }catch(cause){setFormError(organizerError(cause));}finally{scheduleLock.current=false;setBusy(false);}
 }
 async function toggle(row:ScheduleEntry,date:string){
  if(scheduleLock.current)return;
  scheduleLock.current=true;setBusy(true);setMessage('');setError('');
  try{
   const {id,revision:expected,...fields}=row;
   const patch=changeTaskDay(row,date,!taskChecked(row,date));
   const saved=await organizerWrite<{revision:number}>('schedule',{action:'save',id,revision:expected,writeId:crypto.randomUUID(),data:{...fields,...patch}});
   setData(current=>({...current,entries:current.entries.map(item=>item.id===id?{...item,...saved,...patch}:item)}));
   setRevision(value=>value+1);
  }catch(cause){setError(organizerError(cause));}finally{scheduleLock.current=false;setBusy(false);}
 }
 async function remove(){
  if(!draft||draft.revision===null||busy||!confirmInterface(draft.data.repeat==='none'?'删除这条安排？':'删除整个重复安排？'))return;
  scheduleLock.current=true;setBusy(true);setFormError('');
  try{
   await organizerWrite('schedule',{action:'remove',id:draft.id,revision:draft.revision});
   setDraft(null);setMessage('已删除');setRevision(value=>value+1);
  }catch(cause){setFormError(organizerError(cause));}finally{scheduleLock.current=false;setBusy(false);}
 }
 function renderRows(entries:ScheduleEntry[],due:ScheduleDue[],date?:string){
  if(!entries.length&&!due.length)return <p className="organizer-empty-note"><LabelI18n text={"没有安排。"}/></p>;
  return <ul className="schedule-items">
   {entries.map(row=>{
    const when=date||taskDay(row,today),done=taskChecked(row,when);
    return <li key={row.id} id={view==='agenda'?undefined:'schedule-event-'+row.id} data-deep-linked={view!=='agenda'&&row.id===linkedEvent}>
    {row.kind==='task'&&<input type="checkbox" aria-label={(done?'恢复待办 ':'完成待办 ')+row.title} checked={done} disabled={busy} onChange={()=>void toggle(row,when)}/>}
    <div className={done?'schedule-done':undefined}>
     <strong>{row.title}</strong>
     <small>{row.kind==='task'?(when?shortDate(when)+(row.repeat==='none'?'':' · '+repeatLabels[row.repeat]):'无日期'):[row.start?row.start+(row.end?' – '+row.end:''):'全天',row.repeat==='none'?'':repeatLabels[row.repeat]].filter(Boolean).join(' · ')}</small>
     {row.place&&<small>{row.place}</small>}
     {row.note&&<p className="organizer-note">{row.note}</p>}
    </div>
    <span className="schedule-item-actions">
     <button type="button" className="secondary" aria-label={'编辑 '+row.title} onClick={()=>open(selected,row)} disabled={busy}><Pencil size={16} aria-hidden="true"/></button>
     {row.kind==='event'&&row.repeat==='none'&&<button type="button" className="secondary" aria-label={'奥莉改期 '+row.title} disabled={busy}
      onClick={event=>window.dispatchEvent(new CustomEvent('songjian-assistant-open',{detail:{
       trigger:event.currentTarget,scheduleTarget:{id:row.id,revision:row.revision,title:row.title},
      }}))}><Sparkles size={15}/> <LabelI18n text={"奥莉改期"}/></button>}
    </span>
   </li>})}
   {due.map(row=><li key={row.source+row.id}>
    <div><strong>{row.title}</strong><small>{row.kind}</small></div>
    <a className="secondary" href={'/space?section='+row.source}>{row.source==='subscriptions'?'查看订阅':'查看物品'}</a>
   </li>)}
  </ul>;
 }
 const day=byDay.get(selected);
 const tasks=data.entries.filter(row=>row.kind==='task'&&(includeDone||!taskChecked(row,taskDay(row,today))));
 return <section className="organizer" aria-labelledby="schedule-title">
  <header className="organizer-head"><h2 id="schedule-title"><LabelI18n text={"日程"}/></h2>{view==="calendar"&&<label className="schedule-jump"><ControlI18n as="input" aria-label="跳到日期" type="date" min="1001-01-01" max="9998-12-31" value={selected} onChange={event=>select(event.target.value)}/></label>}</header>
  {message&&<p role="status">{message}</p>}
  {error&&<p role="alert" className="organizer-error">{error} <button type="button" className="secondary" onClick={()=>setRevision(value=>value+1)}><LabelI18n text={"重试"}/></button></p>}
  {loading&&<p role="status"><LabelI18n text={"正在读取安排…"}/></p>}
  {view==='calendar'&&<>
   <section className="organizer-card" aria-labelledby="schedule-day">
    <h3 id="schedule-day"><UiText text={selected===today?'今天的安排':shortDate(selected)+'的安排'}/></h3>{renderRows(day?.entries??[],day?.due??[],selected)}
   </section>
   <section className="organizer-card schedule-calendar" aria-labelledby="schedule-month">
    <div className="schedule-month-bar">
     <h3 id="schedule-month">{monthTitle(month)}</h3>
     <div><ControlI18n as="button" type="button" className="secondary" aria-label="上个月" onClick={()=>moveMonth(-1)}><ChevronLeft size={18}/></ControlI18n>
      <button type="button" className="secondary" onClick={()=>select(today)}><LabelI18n text={"今天"}/></button>
      <ControlI18n as="button" type="button" className="secondary" aria-label="下个月" onClick={()=>moveMonth(1)}><ChevronRight size={18}/></ControlI18n></div>
    </div>
    <div className="schedule-calendar-grid">
     {['一','二','三','四','五','六','日'].map(dayLabel=><span className="schedule-weekday" key={dayLabel}>{dayLabel}</span>)}
     {grid.map(date=>{
      const value=byDay.get(date), count=(value?.entries.length??0)+(value?.due.length??0);
      return <button type="button" key={date} data-other={date.slice(0,7)!==month} aria-current={date===today?'date':undefined}
       aria-pressed={date===selected} aria-label={shortDate(date)+(count?'，'+count+' 项安排':'')} onClick={()=>select(date)}>
       <span>{Number(date.slice(8))}</span><span className="schedule-count" aria-hidden="true">{count||'\u00a0'}</span>
      </button>;
     })}
    </div>

   </section>

  </>}
  {view==='agenda'&&<section className="organizer-card" aria-labelledby="schedule-nearby">
   <h3 id="schedule-nearby"><LabelI18n text={"未来 7 天"}/></h3>
   {recent.map(date=>{
    const items=byDay.get(date);
    if(!items||!items.entries.length&&!items.due.length)return null;
    return <section className="schedule-agenda-day" key={date}>
     <h4>{date===today?<LabelI18n text={"今天 · "}/>:''}{shortDate(date)}</h4>{renderRows(items.entries,items.due,date)}
    </section>;
   })}
   {!recent.some(date=>{const value=byDay.get(date);return !!value&&(value.entries.length>0||value.due.length>0);})&&<p className="organizer-empty-note"><LabelI18n text={"未来 7 天没有安排。"}/></p>}
  </section>}
  {view==='tasks'&&<section className="organizer-card" aria-labelledby="schedule-tasks">
   <div className="schedule-month-bar"><h3 id="schedule-tasks"><LabelI18n text={"待办"}/></h3><label className="schedule-checkbox"><input type="checkbox" checked={includeDone} onChange={event=>setIncludeDone(event.target.checked)}/> <LabelI18n text={"显示已完成"}/></label></div>
   {renderRows(tasks,[])}
  </section>}
  {draft&&<OrganizerDialog title={draft.revision===null?'新增安排':'编辑安排'} busy={busy} error={formError} onClose={()=>setDraft(null)} onSave={submit}
   actions={draft.revision!==null&&<button type="button" className="quiet organizer-delete" disabled={busy} onClick={()=>void remove()}><LabelI18n text={"删除"}/></button>}>
   <ScheduleFields data={draft.data} change={change} defaultDate={selected} autoFocus existing={draft.revision!==null}/>
  </OrganizerDialog>}
  <ModuleNavigation portal label="日程导航" items={dock} value={view} onChange={changeView} onAdd={()=>open(view==='agenda'?today:selected)} addLabel={view==='tasks'?'新增待办':'新增日程'}/>
 </section>;
}
