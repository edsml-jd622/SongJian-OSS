'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import { getSchema } from '@tiptap/core';
import { importAppleEntry, previewAppleJournal, type ApplePreview } from '@/lib/apple-journal-import';
import { journalDate } from '@/lib/journal';
import { journalExtensions } from './journal-editor';
import ModuleDateInput from './module-date-input';

export default function JournalImport({initialFile,onDone,onClose}:{initialFile?:File;onDone:()=>void;onClose:()=>void}) {
 const [preview,setPreview] = useState<ApplePreview | null>(null), [error,setError] = useState('');
 const [working,setWorking] = useState(false), [dates,setDates] = useState<Record<string,string>>({});
 const [done,setDone] = useState<Record<string,'imported'|'duplicate'>>({}), [failures,setFailures] = useState<Record<string,string>>({});
 const [limit,setLimit] = useState(20);
 const dialog = useRef<HTMLDialogElement>(null), uploaded = useRef(new Map<string,string>());
 const latest = useRef<ApplePreview | null>(null), active = useRef(false);
 useEffect(()=>{
  const node=dialog.current;
  const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
  active.current=true;
  node?.showModal();
  return ()=>{
   active.current=false;
   node?.close();
   requestAnimationFrame(()=>{if(opener?.isConnected)opener.focus({preventScroll:true});});
   void latest.current?.close();
  };
 },[]);
 useEffect(()=>{
  if (!working) return;
  const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',protect);
  return ()=>window.removeEventListener('beforeunload',protect);
 },[working]);

 const adopted=useRef<File|null>(null);
 useEffect(()=>{if(initialFile&&initialFile!==adopted.current){adopted.current=initialFile;void read(initialFile);}},[initialFile]);
 async function read(file: File) {
  setWorking(true);setError('');setPreview(null);setDone({});setFailures({});setLimit(20);setDates({});
  uploaded.current.clear();
  try {
   await latest.current?.close();latest.current=null;
   const result = await previewAppleJournal(file,getSchema(journalExtensions));
   if (!active.current) {await result.close();return;}
   latest.current=result;setPreview(result);
  } catch(e) {setError((e as Error).message);}
  finally {setWorking(false);}
 }
 const ready = preview?.entries.filter(item=>!done[item.id] && journalDate(dates[item.id] ?? item.date)) ?? [];
 const dated = preview?.entries.map(item=>dates[item.id] ?? item.date).filter(journalDate).sort() ?? [];
 const incomplete = preview?.entries.filter(item=>!journalDate(dates[item.id] ?? item.date)) ?? [];
 const review = preview?.entries.filter(item=>item.warnings.length || failures[item.id] || !journalDate(dates[item.id] ?? item.date)) ?? [];
 const reviewIds = new Set(review.map(item=>item.id));
 async function run() {
  setWorking(true);setError('');
  try {
   for (const entry of ready) {
    try {
     const result = await importAppleEntry({...entry,date:dates[entry.id] ?? entry.date},uploaded.current);
     setDone(old=>({...old,[entry.id]:result.duplicate?'duplicate':'imported'}));
     setFailures(old=>{const next={...old};delete next[entry.id];return next;});
    } catch(e) {
     setFailures(old=>({...old,[entry.id]:(e as Error).message}));
     if (!navigator.onLine) break;
    }
   }
  } finally {setWorking(false);onDone();}
 }
 return <ControlI18n as="dialog" className="journal-import" aria-label="导入 Apple 日记" ref={dialog} onCancel={event=>{event.preventDefault();if(!working)onClose();}}>
  <header><h2><LabelI18n text={"导入 Apple 日记"}/></h2><button type="button" className="quiet" onClick={onClose} disabled={working}><LabelI18n text={"关闭"}/></button></header>
  <p><LabelI18n text={"在 iPhone 的「设置 → App → 日记」导出所有日记条目，再选择 ZIP。"}/></p>
  <label className="journal-upload"><LabelI18n text={"选择 ZIP"}/><input type="file" data-assistant-import accept=".zip,application/zip" disabled={working} onChange={event=>{const file=event.target.files?.[0];if(file)void read(file);event.target.value='';}}/></label>
  {error && <p className="journal-error" role="alert">{error}</p>}
  {working&&!preview && <p role="status"><LabelI18n text={"正在解析日记…"}/></p>}
  {preview && <>
   <p>{preview.entries.length} <LabelI18n text={"篇"}/>{dated.length ? ' · '+dated[0]+' 至 '+dated.at(-1) : ''} · {preview.entries.reduce((n,row)=>n+row.photos.size,0)} <LabelI18n text={"张照片"}/></p>
   {!!preview.skipped && <p className="journal-error">{preview.skipped} <LabelI18n text={"篇格式无法识别，已跳过。"}/></p>}
   {!!incomplete.length && <p className="journal-error">{incomplete.length} <LabelI18n text={"篇需确认日期，未填写的条目将跳过。"}/></p>}
   <ul className="journal-import-list">
    {[...review,...preview.entries.filter(entry=>!reviewIds.has(entry.id))].slice(0,limit).map(entry=><li key={entry.id}>
     <strong>{entry.title || entry.excerpt || '无标题'}</strong>
     {journalDate(entry.date) ? <time>{entry.date}</time> : <ModuleDateInput aria-label={'为「'+(entry.title || entry.excerpt || '无标题')+'」填写日期'} value={dates[entry.id] ?? ''} disabled={working||!!done[entry.id]} onChange={event=>setDates(old=>({...old,[entry.id]:event.target.value}))}/>}
     {entry.warnings.map(warning=><small key={warning}>{warning}</small>)}
     {failures[entry.id] && <small className="journal-error">{failures[entry.id]}</small>}
    </li>)}
   </ul>
   {limit < preview.entries.length && <button type="button" className="quiet" onClick={()=>setLimit(n=>n+50)}><LabelI18n text={"显示更多"}/></button>}
   <footer><span role="status"><LabelI18n text={"已导入"}/> {Object.values(done).filter(x=>x==='imported').length} <LabelI18n text={"· 已存在"}/> {Object.values(done).filter(x=>x==='duplicate').length} <LabelI18n text={"· 失败"}/> {Object.keys(failures).length}</span>
   <button className="primary" type="button" disabled={working || !ready.length} onClick={()=>void run()}>{working ? '正在导入…' : (Object.keys(failures).length ? '重试剩余 ' : '确认导入 ')+ready.length+' 篇'}</button></footer>
  </>}
 </ControlI18n>;
}

