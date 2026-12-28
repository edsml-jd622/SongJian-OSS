'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {exitCard,turnCard} from './studio-motion';
import { takeAssistantPageAction } from '@/lib/assistant-page-action';

import { useCallback,useEffect,useMemo,useRef,useState } from 'react';
import { BookOpen, Film, Gamepad2, History, ImagePlus, Music2, Search, Shuffle, Star, X } from 'lucide-react';
import ModuleNavigation from './module-navigation';
import ModuleFilter from './module-filter';
import ModuleDateInput from './module-date-input';
import { deviceToday } from '@/lib/meal-diary';
import { catalogOrigin,coverUrl,mediaKind,mediaKinds,mediaLabels,mediaStatus,readMediaDetail,type CatalogItem,type MediaKind } from '@/lib/media-library';
import { recordRevision,type LifeRecord } from '@/lib/record';
import { filterRecords } from '@/lib/record-search';
import { uploadPreview } from '@/lib/upload-preview';
import { spaceApi } from './use-space-data';
import '@/app/media-library.css';

const icons={book:BookOpen,movie:Film,music:Music2,game:Gamepad2};
type MediaTab=MediaKind|'recall';
const mediaCategories=mediaKinds.map(id=>({id,name:mediaLabels[id].section,icon:icons[id]}));
const mediaTabs=[...mediaCategories,{id:'recall',name:'回顾',icon:History}] as const;
const statuses=['计划中','进行中','已完成'] as const;
type Draft={kind:MediaKind;record?:LifeRecord;catalog?:CatalogItem};
type OpenRecord=(kind:MediaKind,record:LifeRecord,trigger:HTMLButtonElement)=>void;
type Props={records:LifeRecord[];loading:boolean;onSaved:()=>void;onRemove:(record:LifeRecord)=>void};
const categoryName=(category:CatalogItem['category'])=>({book:'图书',movie:'电影',tv:'剧集',music:'专辑',game:'游戏'}[category]);

function Cover({kind,path,imageId,preview,loading='lazy'}:{kind:MediaKind;path?:string;imageId?:string|null;preview?:string;loading?:'eager'|'lazy'}) {
 const Icon=icons[kind];
 const [failed,setFailed]=useState<string[]>([]);
 const sources=[preview,imageId?'/api/images/'+encodeURIComponent(imageId):'',path?coverUrl(path):''];
 const src=sources.find(value=>value&&!failed.includes(value));
 return <span className="media-cover" aria-hidden="true" data-kind={kind}>
  <Icon size={26} strokeWidth={1.5}/>
  {src&&<img src={src} alt="" loading={loading} decoding="async" onError={()=>setFailed(values=>[...values,src])}/>}
 </span>;
}

export default function MediaLibrary({records,loading,onSaved,onRemove}:Props) {
 const [tab,setTab]=useState<MediaTab>('book'),[status,setStatus]=useState('');
 const kind=tab==='recall'?'book':tab;
 const [query,setQuery]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[oldest,setOldest]=useState(false),[limit,setLimit]=useState(24);
 const [adding,setAdding]=useState(false),[draft,setDraft]=useState<Draft|null>(null);
 useEffect(()=>{
  const params=takeAssistantPageAction('catalog-search');
  if (!params) return;
  const kind=params.get('mediaKind');
  if (kind && mediaKind(kind))setTab(kind);
  setAdding(true);
 },[]);
 const [preview,setPreview]=useState<{kind:MediaKind;id:string}|null>(null);
 const previewTrigger=useRef<HTMLButtonElement>(null);
 const previewRecord=preview&&records.find(record=>record.id===preview.id);
 const [notice,setNotice]=useState('');
 const invalidRange=Boolean(from&&to&&from>to);
 const entries=records.filter(record=>record.kind===kind).map(record=>({record,...readMediaDetail(record.detail)}));
 const [recallKind,setRecallKind]=useState<MediaKind|null>(null);
 const addKind=tab==='recall'?recallKind:kind;
 const addDialog=useRef<HTMLDialogElement>(null);
 function closeAdd(){
  addDialog.current?.close();
  setAdding(false);
  setRecallKind(null);
 }
 useEffect(()=>{
  if(!adding)return;
  const dialog=addDialog.current!;
  dialog.showModal();
  return ()=>dialog.close();
 },[adding]);
 const saved=new Map((tab==='recall'&&adding?records.filter(r=>r.kind===addKind).map(record=>({record,...readMediaDetail(record.detail)})):entries).flatMap(entry=>entry.media?.item ? [[entry.media.item.category+':'+entry.media.item.id,entry.record] as const]:[]));
 const visible=filterRecords(records,{section:'library',kind,status:status||'全部',query,from,to,order:oldest?'oldest':'newest'})
  .map(record=>({record,...readMediaDetail(record.detail)}));
 function select(next:MediaTab) {
  if(next===tab)return;
  setTab(next);setStatus('');setQuery('');setFrom('');setTo('');setLimit(24);setNotice('');
  window.scrollTo({top:0,behavior:'instant'});
 }
 const openPreview:OpenRecord=(kind,record,trigger)=>{
  previewTrigger.current=trigger;
  setPreview({kind,id:record.id});
 };
 function closePreview(restoreFocus=true) {
  setPreview(null);
  const trigger=previewTrigger.current;
  previewTrigger.current=null;
  if(restoreFocus)trigger?.focus({preventScroll:true});
 }
 return <ControlI18n as="section" className="media-library" aria-label="我的文娱记录">
  {adding&&<dialog ref={addDialog} className="media-editor media-add-dialog" aria-labelledby="media-add-title"
   onCancel={event=>{event.preventDefault();closeAdd()}}>
   <header><h2 id="media-add-title">{addKind?'添加'+mediaLabels[addKind].section:<LabelI18n text={"添加作品"}/>}</h2>
    <ControlI18n as="button" type="button" className="media-close" aria-label="关闭添加作品" onClick={closeAdd}><X size={20}/></ControlI18n>
   </header>
   <div className="media-add-body">
    {tab==='recall'&&<ControlI18n as="div" className="media-recall-categories" role="group" aria-label="选择作品类型">
     {mediaCategories.map(({id,name,icon:Icon})=><button key={id} type="button" className="secondary" aria-pressed={addKind===id} onClick={()=>setRecallKind(id)}><Icon size={16}/>{name}</button>)}
    </ControlI18n>}
    {addKind&&<CatalogSearch key={addKind} kind={addKind} saved={saved} onAdd={catalog=>setDraft({kind:addKind,catalog})} onOpen={openPreview}/>}
   </div>
  </dialog>}
  {tab==='recall'?<MediaRecall records={records} loading={loading} onOpen={openPreview}/>:<>
  <div className="media-controls">
   <label className="media-query"><Search size={16}/><ControlI18n as="input" type="search" aria-label="搜索我的收藏" placeholder="搜索收藏" value={query} onChange={event=>{setQuery(event.target.value);setLimit(24);}}/></label>
   <ModuleFilter label="筛选与排序" active={Boolean(status||from||to||oldest)}>
    <label className="media-filter-wide"><LabelI18n text={"状态"}/><select value={status} onChange={event=>{setStatus(event.target.value);setLimit(24);}}>
     <option value=""><LabelI18n text={"全部状态"}/></option>{statuses.map(value=><option key={value} value={value}>{mediaStatus(kind,value)}</option>)}
    </select></label>
    <label><LabelI18n text={"开始日期"}/><ModuleDateInput aria-label="开始日期" value={from} aria-invalid={invalidRange} onChange={event=>{setFrom(event.target.value);setLimit(24);}}/></label>
    <label><LabelI18n text={"结束日期"}/><ModuleDateInput aria-label="结束日期" value={to} aria-invalid={invalidRange} onChange={event=>{setTo(event.target.value);setLimit(24);}}/></label>
    {invalidRange&&<p className="media-error media-filter-wide" role="alert"><LabelI18n text={"开始日期须早于或等于结束日期。"}/></p>}
    <label className="media-filter-wide"><LabelI18n text={"排序"}/><select value={oldest?'oldest':'newest'} onChange={event=>{setOldest(event.target.value==='oldest');setLimit(24);}}><option value="newest"><LabelI18n text={"日期从近到远"}/></option><option value="oldest"><LabelI18n text={"日期从远到近"}/></option></select></label>
   </ModuleFilter>
  </div>
  {!!notice&&<p className="media-status" role="status">{notice}</p>}
  {!visible.length&&<p className="media-status" role="status">{loading?'正在加载收藏…':entries.length?'没有符合条件的作品。':'还没有收藏。'}</p>}
  <div className="media-list">
   {visible.slice(0,limit).map(({record,notes,media})=><button type="button" className="media-card" key={record.id} aria-haspopup="dialog" onClick={event=>openPreview(kind,record,event.currentTarget)}>
    <Cover kind={kind} path={media?.item?.coverPath} imageId={record.imageId}/>
    <span className="media-card-info">
     <strong>{record.title}</strong>
     <span className="media-card-meta"><span className="collection-state">{mediaStatus(kind,record.status)}</span><time dateTime={record.date}>{record.date}</time>{media?.rating&&<span aria-label={media.rating+' 星'}><Star size={12} fill="currentColor"/>{media.rating}</span>}</span>
     {(media?.item?.credit||media?.item?.year||media?.item?.category==='tv')&&<small>{[media.item.category==='tv'?'剧集':'',media.item.credit,media.item.year].filter(Boolean).join(' · ')}</small>}
     {notes&&<span className="media-excerpt">{notes}</span>}
    </span>
   </button>)}
  </div>
  {visible.length>limit&&<button className="secondary media-more" type="button" onClick={()=>setLimit(value=>value+24)}><LabelI18n text={"加载更多"}/></button>}
  </>}
  {preview&&previewRecord&&!draft&&<MediaPreview kind={preview.kind} record={previewRecord} onClose={closePreview}
   onEdit={()=>setDraft({kind:preview.kind,record:previewRecord})}/>}
  {draft&&<MediaEditor draft={draft} onClose={()=>setDraft(null)} onSaved={()=>{setDraft(null);closePreview();closeAdd();if(tab==='recall'&&!draft.record)select(draft.kind);setNotice('已保存到你的收藏。');onSaved();}}
   onRemove={record=>{setDraft(null);closePreview(false);closeAdd();setNotice('');onRemove(record);}}/>}
 <ModuleNavigation portal label="文娱导航" items={mediaTabs} value={tab} onChange={next=>select(next)} onAdd={()=>setAdding(true)} addLabel="添加作品"/>
 </ControlI18n>;
}

function MediaPreview({kind,record,onClose,onEdit}:{kind:MediaKind;record:LifeRecord;onClose:()=>void;onEdit:()=>void}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const {notes,media}=readMediaDetail(record.detail);
 const item=media?.item;
 const credit=item&&[categoryName(item.category),item.credit,item.year].filter(Boolean).join(' · ');
 useEffect(()=>{
  if(!dialog.current?.open)dialog.current?.showModal();
 },[]);
 function dismiss(action:()=>void) {
  const finish=()=>{dialog.current?.close();action()};
  if(action===onClose)exitCard(dialog.current,finish);else finish();
 }
 return <dialog className="media-editor media-preview" ref={dialog} aria-labelledby="media-preview-title"
  onCancel={event=>{event.preventDefault();dismiss(onClose);}}>
  <header>
   <h2 id="media-preview-title">{record.title}</h2>
   <ControlI18n as="button" className="media-close quiet" aria-label="关闭预览" type="button" autoFocus onClick={()=>dismiss(onClose)}><X size={20} aria-hidden="true"/></ControlI18n>
  </header>
  <ControlI18n as="div" className="media-preview-body" role="region" aria-label="收藏详情" tabIndex={0}>
   <div className="media-preview-summary">
    <Cover kind={kind} path={item?.coverPath} imageId={record.imageId} loading="eager"/>
    <div className="media-preview-info">
     {credit&&<span className="media-editor-credit">{credit}</span>}
     <div className="media-card-meta">
      <span className="record-tag">{mediaStatus(kind,record.status)}</span>
      <time dateTime={record.date}>{record.date}</time>
      {!!media?.rating&&<span><Star size={14} fill="currentColor" aria-hidden="true"/>{media.rating} <LabelI18n text={"星"}/></span>}
     </div>
     {item?.sourcePath&&<a className="media-source" href={catalogOrigin+item.sourcePath} target="_blank" rel="noreferrer"><LabelI18n text={"在 NeoDB 查看作品"}/></a>}
    </div>
   </div>
   {notes&&<p className="media-preview-notes">{notes}</p>}
  </ControlI18n>
  <footer><button type="button" className="secondary" onClick={()=>dismiss(onEdit)}><LabelI18n text={"编辑"}/></button></footer>
 </dialog>;
}

function MediaRecall({records,loading,onOpen}:{records:LifeRecord[];loading:boolean;onOpen:OpenRecord}){
 const entries=useMemo(()=>records.flatMap(record=>{
  const {kind}=record;
  return mediaKind(kind)&&record.status==='已完成'?[{kind,record}]:[];
 }),[records]);
 const [draw,setDraw]=useState<{id:string;seen:string[]}|null>(null);
 const current=entries.find(({record})=>record.id===draw?.id);
 const next=useCallback(()=>{
  if(!entries.length)return;
  const seen=new Set(draw?.seen);
  const fresh=entries.filter(({record})=>!seen.has(record.id));
  const unseen=fresh.length>0;
  const pool=unseen?fresh:entries.filter(({record})=>record.id!==draw?.id);
  if(!pool.length)return;
  const {id}=pool[Math.floor(Math.random()*pool.length)].record;
  setDraw({id,seen:unseen?[...(draw?.seen??[]),id]:[id]});
 },[entries,draw]);
 useEffect(()=>{if(!current&&entries.length)next();},[current,entries.length,next]);
 if(!current)return <p className="media-recall-empty" role="status">{loading||entries.length?'正在翻找回顾…':'读过、看过、听过和玩过的作品都会出现在这里。'}</p>;
 const {kind,record}=current;
 const {notes,media}=readMediaDetail(record.detail);
 const item=media?.item;
 const verb=({book:'读完了',movie:'看完了',music:'听完了',game:'玩过'} as const)[kind];
 return <ControlI18n as="section" className="media-recall" aria-label="随机回顾">
  <div className="media-recall-deck" aria-live="polite" aria-atomic="true">
   <article key={record.id} className="media-recall-card" data-kind={kind}>
    <div className="media-recall-art">
     <Cover kind={kind} path={item?.coverPath} imageId={record.imageId} loading="eager"/>
    </div>
    <div className="media-recall-copy">
     <p className="media-recall-date"><time dateTime={record.date}>{record.date.replaceAll('-','.')}</time> · {verb}</p>
     <h2>{record.title}</h2>
     {(item||media?.rating)&&<div className="media-card-meta">
      {item&&<span>{[categoryName(item.category),item.credit,item.year].filter(Boolean).join(' · ')}</span>}
      {!!media?.rating&&<span aria-label={media.rating+' 星'}><Star size={13} fill="currentColor"/>{media.rating}</span>}
     </div>}
     {notes&&<p className="media-recall-notes">{notes}</p>}
    </div>
   </article>
  </div>
  <div className="media-recall-actions">
   <button type="button" className="primary" disabled={entries.length<2} onClick={e=>turnCard(e.currentTarget,next)}><Shuffle size={16}/><LabelI18n text={"换一张"}/></button>
   <button type="button" className="quiet" aria-haspopup="dialog" onClick={event=>onOpen(kind,record,event.currentTarget)}><LabelI18n text={"查看记录"}/></button>
  </div>
 </ControlI18n>;
}

function CatalogSearch({kind,saved,onAdd,onOpen}:{kind:MediaKind;saved:Map<string,LifeRecord>;onAdd:(item?:CatalogItem)=>void;onOpen:OpenRecord}) {
 const [query,setQuery]=useState(''),[results,setResults]=useState<CatalogItem[]>([]);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 async function search(event:React.FormEvent) {
  event.preventDefault();
  if(!query.trim())return;
  pending.current?.abort();
  const controller=new AbortController();pending.current=controller;
  setBusy(true);setNotice('');setError('');setResults([]);
  try {
   const data=await spaceApi<{items:CatalogItem[];partial:boolean}>('/api/media-catalog?'+new URLSearchParams({kind,q:query.trim()}),{signal:controller.signal});
   if(controller.signal.aborted)return;
   setResults(data.items);
   setNotice(data.partial?'部分影视目录暂不可用，可以手动添加。':data.items.length?'':'未找到匹配的作品，可以手动添加。');
  } catch(e){if(!controller.signal.aborted)setError((e as Error).message);}
  finally{if(!controller.signal.aborted)setBusy(false);}
 }
 return <ControlI18n as="section" className="media-catalog" aria-label="添加作品">
  <form className="media-catalog-form" onSubmit={search}>
   <label className="media-query"><Search size={16}/><ControlI18n as="input" type="search" aria-label="搜索 NeoDB 作品" placeholder={'搜索'+mediaLabels[kind].section+'名称'} required maxLength={100} value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <button type="submit" className="secondary" disabled={busy||!query.trim()}><LabelI18n text={"搜索 NeoDB"}/></button>
   <button type="button" className="quiet" onClick={()=>onAdd()}><LabelI18n text={"手动添加"}/></button>
  </form>
  {busy&&<p className="media-status" role="status"><LabelI18n text={"正在搜索 NeoDB…"}/></p>}
  {error&&<p className="media-error" role="alert">{error}</p>}
  {notice&&<p className="media-status" role="status">{notice}</p>}
  {!!results.length&&<>
   <ul className="media-catalog-results">
    {results.map(item=>{
     const existing=saved.get(item.category+':'+item.id);
     return <li key={item.category+':'+item.id}>
      <button type="button" className="media-result" aria-haspopup="dialog" onClick={event=>existing?onOpen(kind,existing,event.currentTarget):onAdd(item)}>
       <Cover kind={kind} path={item.coverPath}/>
       <span className="media-card-info"><strong>{item.title}</strong><small>{[categoryName(item.category),item.credit,item.year].filter(Boolean).join(' · ')}</small></span>
       <span className="media-choice">{existing?<LabelI18n text={"已收藏"}/>:'选择'}</span>
      </button>
     </li>;
    })}
   </ul>
   <a className="media-source" href="https://neodb.social/" target="_blank" rel="noreferrer"><LabelI18n text={"作品资料来自 NeoDB"}/></a>
  </>}
 </ControlI18n>;
}

export function MediaEditor({draft,initialStatus,onClose,onSaved,onRemove}:{draft:Draft;initialStatus?:string;onClose:()=>void;onSaved:()=>void;onRemove?:(record:LifeRecord)=>void}) {
 const {kind,record,catalog}=draft;
 const existing=record?readMediaDetail(record.detail):undefined;
 const item=catalog??existing?.media?.item;
 const [title,setTitle]=useState(record?.title??catalog?.title??''),[date,setDate]=useState(record?.date??deviceToday());
 const [status,setStatus]=useState(initialStatus??record?.status??(kind==='game'?'已完成':'计划中')),[rating,setRating]=useState(existing?.media?.rating??0);
 const [notes,setNotes]=useState(existing?.notes??''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [cover,setCover]=useState<{blob:Blob;url:string}|null>(null);
 const [clearCover,setClearCover]=useState(false),[preparing,setPreparing]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),writing=useRef(false),requestId=useRef<string|null>(null);
 const picker=useRef<HTMLInputElement>(null),active=useRef(false);
 const uploaded=useRef<{blob:Blob;id:string}|null>(null);
 const imageId=clearCover?null:record?.imageId;
 useEffect(()=>{
  active.current=true;
  return ()=>{active.current=false;};
 },[]);
 useEffect(()=>()=>{if(cover)URL.revokeObjectURL(cover.url);},[cover]);
 async function chooseCover(file:File) {
  setPreparing(true);
  setError('');
  try {
   if(file.size>20*1024*1024)throw new Error('请选择 20 MB 以内的封面图片。');
   const blob=await uploadPreview(file);
   if(active.current)setCover({blob,url:URL.createObjectURL(blob)});
  } catch {
   if(active.current)setError(file.size>20*1024*1024?'请选择 20 MB 以内的封面图片。':'无法读取这张图片，请试试 JPG、PNG 或 WebP。');
  } finally {
   if(active.current)setPreparing(false);
  }
 }
 useEffect(()=>{dialog.current?.showModal();},[]);
 async function save(event:React.FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if(writing.current||preparing||!title.trim())return;
  writing.current=true;setBusy(true);setError('');
  try {
   const fields={title:title.trim(),date,status};
   const metadata=catalog&&{id:catalog.id,category:catalog.category,coverPath:catalog.coverPath,sourcePath:catalog.sourcePath,credit:catalog.credit,year:catalog.year};
   let savedImageId=imageId;
   if(cover){
    if(uploaded.current?.blob!==cover.blob){
     const form=new FormData();
     form.append('file',cover.blob,'cover.jpg');
     const {id}=await spaceApi<{id:string}>('/api/upload',{method:'POST',body:form});
     uploaded.current={blob:cover.blob,id};
    }
    savedImageId=uploaded.current.id;
   }
   const body=record
    ? {...fields,notes,mediaRating:rating||null,expected:await recordRevision(record),expectedImageId:record.imageId,...(savedImageId!==record.imageId?{imageId:savedImageId}:{})}
    : {...fields,kind,imageId:savedImageId,mediaRequestId:requestId.current??=crypto.randomUUID(),detail:{notes,media:{rating:rating||null,item:metadata}}};
   await spaceApi('/api/records'+(record?'/'+record.id:''),{method:record?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   dialog.current?.close();
   onSaved();
  }catch(e){setError((e as Error).message);}
  finally{writing.current=false;setBusy(false);}
 }
 return <dialog className="media-editor" ref={dialog} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} aria-labelledby="media-editor-title">
  <header>
   <h2 id="media-editor-title">{record?'编辑收藏':'添加'+mediaLabels[kind].section}</h2>
   <ControlI18n as="button" className="media-close quiet" aria-label="关闭" type="button" disabled={busy} onClick={onClose}><X size={20}/></ControlI18n>
  </header>
  <form onSubmit={save}>
   <fieldset disabled={busy}>
    <div className="media-editor-top">
     <Cover kind={kind} path={item?.coverPath} imageId={imageId} preview={cover?.url} loading="eager"/>
     <div className="media-editor-identity">
      <label><LabelI18n text={"作品名"}/><input required maxLength={200} value={title} onChange={event=>setTitle(event.target.value)}/></label>
      {item&&<span className="media-editor-credit">{[categoryName(item.category),item.credit,item.year].filter(Boolean).join(' · ')}{item.sourcePath&&<> · <ControlI18n as="a" className="media-source" aria-label="在 NeoDB 查看作品" href={catalogOrigin+item.sourcePath} target="_blank" rel="noreferrer">NeoDB</ControlI18n></>}</span>}
      <ControlI18n as="input" hidden type="file" ref={picker} accept="image/*" aria-label="封面图片" onChange={event=>{
       const file=event.currentTarget.files?.[0];
       event.currentTarget.value='';
       if(file)void chooseCover(file);
      }}/>
      <div className="media-cover-actions">
       <button className="secondary" type="button" disabled={preparing} onClick={()=>picker.current?.click()}><ImagePlus size={16}/>{preparing?<LabelI18n text={"读取中…"}/>:cover||imageId||item?.coverPath?<LabelI18n text={"更换封面"}/>:<LabelI18n text={"添加封面"}/>}</button>
       {(cover||imageId)&&<button className="quiet" type="button" disabled={preparing} onClick={()=>{
        if(cover)setCover(null);
        else setClearCover(true);
        setError('');
       }}><LabelI18n text={"移除"}/></button>}
      </div>
     </div>
    </div>
    <div className="media-edit-fields">
     <label><LabelI18n text={"日期"}/><input type="date" required value={date} onChange={event=>setDate(event.target.value)}/></label>
     <label><LabelI18n text={"状态"}/><select value={status} onChange={event=>setStatus(event.target.value)}>{statuses.map(value=><option key={value} value={value}>{mediaStatus(kind,value)}</option>)}</select></label>
     <label><LabelI18n text={"评分"}/><select value={rating} onChange={event=>setRating(Number(event.target.value))}><option value={0}><LabelI18n text={"未评分"}/></option>{[1,2,3,4,5].map(value=><option key={value} value={value}>{value} <LabelI18n text={"星"}/></option>)}</select></label>
    </div>
    <label><LabelI18n text={"短评"}/><textarea rows={3} maxLength={10000} value={notes} onChange={event=>setNotes(event.target.value)}/></label>
   </fieldset>
   {error&&<p className="media-error" role="alert">{error}</p>}
   <footer>
    {record&&onRemove&&<button type="button" className="quiet media-delete" disabled={busy} onClick={()=>onRemove(record)}><LabelI18n text={"删除收藏"}/></button>}
    <button className="primary" type="submit" disabled={busy||preparing||!title.trim()}>{busy?<LabelI18n text={"正在保存…"}/>:'保存到我的收藏'}</button>
   </footer>
  </form>
 </dialog>;
}
