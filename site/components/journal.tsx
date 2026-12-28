'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {UiText} from './language';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, NotebookPen, Search, Sparkles, Upload } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { deviceToday } from '@/lib/meal-diary';
import { takeAssistantPageAction } from '@/lib/assistant-page-action';
import type { JournalEntry, JournalSummary } from '@/lib/journal';
import { spaceApi } from './use-space-data';
import SpaceThemeIcon from './space-theme-icon';
import JournalEditor from './journal-editor';
import JournalImport from './journal-import';
import ModuleNavigation from './module-navigation';
import ModuleTools from './module-tools';
import ModuleDateInput from './module-date-input';
import '@/app/journal.css';

const journalTabs=[{id:'records',name:'记录',icon:NotebookPen},{id:'date',name:'按日期',icon:CalendarDays}] as const;
type JournalTab=typeof journalTabs[number]['id'];
type Page = {entries:JournalSummary[];more:boolean};
export default function Journal({onDirty}:{onDirty:(dirty:boolean)=>void}) {
 const [tab,setTab]=useState<JournalTab>('records');
 const [rows,setRows] = useState<JournalSummary[]>([]), [more,setMore] = useState(false);
 const [date,setDate] = useState(''), [search,setSearch] = useState(''), [selected,setSelected] = useState<JournalEntry | null>(null);
 const [opening,setOpening] = useState(false), [loading,setLoading] = useState(true), [error,setError] = useState(''), [importing,setImporting] = useState(false), [generation,setGeneration] = useState(0);
 useSetting('journal',()=>setImporting(true));
 useEffect(()=>{if(takeAssistantPageAction('journal-import'))setImporting(true);},[]);
 const listRequest = useRef<AbortController | null>(null);
 const dirty = useRef(false);
 const setDirty = useCallback((value:boolean)=>{dirty.current=value;onDirty(value);},[onDirty]);
 const refresh = useCallback(()=>setGeneration(n=>n+1),[]);
 useEffect(()=>{window.addEventListener('songjian-journal-updated',refresh);return()=>window.removeEventListener('songjian-journal-updated',refresh);},[refresh]);
 useEffect(()=>{
  const id = new URLSearchParams(window.location.search).get('entry');
  if (!id || !/^[\da-f-]{36}$/i.test(id)) return;
  const request = new AbortController();
  setOpening(true);
  void spaceApi<JournalEntry>('/api/journal/'+id,{signal:request.signal})
   .then(entry=>{if(!request.signal.aborted)setSelected(entry);})
   .catch(cause=>{if(!request.signal.aborted)setError((cause as Error).message);})
   .finally(()=>{if(!request.signal.aborted)setOpening(false);});
  return()=>request.abort();
 },[]);
 const canLeave = () => !dirty.current || confirmInterface('这篇日记有尚未保存的修改，确定离开？');
 const load = useCallback(async (before?:JournalSummary)=>{
  listRequest.current?.abort();
  const controller = new AbortController();listRequest.current=controller;
  const params = new URLSearchParams({date,q:search});
  if (before) {params.set('beforeDate',before.date);params.set('beforeId',before.id);}
  setLoading(true);setError('');
  try {
   const result = await spaceApi<Page>('/api/journal?'+params,{signal:controller.signal});
   if (!controller.signal.aborted) {
    setRows(previous=>before ? [...previous,...result.entries] : result.entries);
    setMore(result.more);
   }
  } catch(e) {if(!controller.signal.aborted)setError((e as Error).message);}
  finally {if(!controller.signal.aborted)setLoading(false);}
 },[date,search]);
 useEffect(()=>{
  setRows([]);setMore(false);setLoading(true);
  const timer=setTimeout(()=>void load(),180);
  return()=>{clearTimeout(timer);listRequest.current?.abort();};
 },[load,generation]);
 function changeTab(next:JournalTab) {
  if(next===tab||opening||!canLeave())return;
  setSelected(null);setTab(next);setDate(next==='date'?deviceToday():'');
  window.scrollTo({top:0,behavior:'instant'});
 }
 function create(day:string) {
  if (opening || !canLeave()) return;
  window.scrollTo({top:0,behavior:'instant'});
  setSelected({id:crypto.randomUUID(),title:'',date:day,content:{type:'doc',content:[{type:'paragraph'}]},revision:0});
 }
 async function open(row:JournalSummary) {
  if (opening || selected?.id===row.id || !canLeave()) return;
  setOpening(true);setError('');
  try {setSelected(await spaceApi<JournalEntry>('/api/journal/'+row.id));if(matchMedia('(max-width:700px)').matches)window.scrollTo({top:0,behavior:'instant'});}
  catch(e){setError((e as Error).message);}
  finally{setOpening(false);}
 }
 return <>
 <div className="journal" data-writing={selected ? 'true' : 'false'}>
  <ControlI18n as="section" className="journal-library" aria-label="日记列表">
   <div className="journal-controls">
    <label className="journal-search"><Search size={17}/><ControlI18n as="input" type="search" aria-label="搜索日记" placeholder="搜索日记" value={search} maxLength={200} onChange={event=>setSearch(event.target.value)}/></label>
    <ModuleTools label="日记工具"><button type="button" className="quiet" onClick={()=>setImporting(true)}><Upload size={16}/><LabelI18n text={"导入 Apple 日记"}/></button></ModuleTools>
   </div>
   {tab==='date'&&<div className="journal-date"><CalendarDays size={17}/><ModuleDateInput aria-label="按日期筛选" value={date} onChange={event=>setDate(event.target.value)}/></div>}
   {error && <p role="alert" className="journal-error">{error} <button className="quiet" onClick={()=>void load()}><LabelI18n text={"重试"}/></button></p>}
   <div className="journal-entries">
    {rows.map(row=><button key={row.id} type="button" aria-current={selected?.id===row.id ? 'true' : undefined} disabled={opening} onClick={()=>void open(row)}>
     <strong>{row.title || row.excerpt || '无标题'}</strong><time dateTime={row.date}>{row.date}</time>{row.title && row.excerpt && row.title!==row.excerpt && <small>{row.excerpt}</small>}
    </button>)}
   </div>
   {loading && <p role="status"><LabelI18n text={"正在加载日记…"}/></p>}
   {!loading && !error && !rows.length && <p className="muted"><UiText text={search || date ? '没有符合条件的日记。' : '还没有日记。'}/></p>}
   {more && <button className="secondary" type="button" disabled={loading} onClick={()=>void load(rows.at(-1))}><LabelI18n text={"加载更多"}/></button>}
  </ControlI18n>
  <div className="journal-page">
   {selected && <>
    <div className="journal-writing-nav">
    <button className="quiet journal-return" type="button" onClick={()=>{if(canLeave())setSelected(null);}}><ChevronLeft size={16}/><LabelI18n text={"日记列表"}/></button>
    <ControlI18n as="button" className="journal-assistant" type="button" aria-label="AI 助手" aria-haspopup="dialog"
     onClick={event=>window.dispatchEvent(new CustomEvent('songjian-assistant-open',{detail:{trigger:event.currentTarget}}))}>
     <SpaceThemeIcon slot="assistant" fallback={Sparkles} size={24}/>
    </ControlI18n>
    </div>
    <JournalEditor key={selected.id} entry={selected} onChange={refresh} onDelete={()=>{setSelected(null);refresh();}} onDirty={setDirty}/>
   </>}
  </div>
  {importing && <JournalImport onClose={()=>setImporting(false)} onDone={refresh}/>}
 </div>
 <ModuleNavigation portal label="日记导航" items={journalTabs} value={tab} onChange={changeTab} onAdd={()=>create(date||deviceToday())} addLabel={date&&date!==deviceToday()?'写这天':'写今天'} addDisabled={opening} addDialog={false}/>
 </>;
}

import {useSetting} from "./settings-target";
