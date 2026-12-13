'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {useEffect,useState} from 'react';
import {mediaKinds,mediaLabels,readMediaDetail,type CatalogItem,type MediaKind} from '@/lib/media-library';
import type {LifeRecord} from '@/lib/record';
import {spaceApi} from './use-space-data';
import {MediaEditor} from './media-library';

export default function AssistantCatalog({question}:{question:string}) {
 const [kind,setKind]=useState<MediaKind>(/游戏|玩/.test(question)?'game':/电影|剧|影视|想看/.test(question)?'movie':/音乐|专辑|听/.test(question)?'music':'book');
 const [query,setQuery]=useState(question.match(/《([^》]+)》/)?.[1]??question.match(/(?:搜索|搜|查找)\s*([^，。,“”]{1,100})/)?.[1]?.trim()??'');
 const [search,setSearch]=useState({kind,query});
 const [items,setItems]=useState<CatalogItem[]>([]),[notice,setNotice]=useState('');
 const [draft,setDraft]=useState<{kind:MediaKind;catalog:CatalogItem;record?:LifeRecord}>();
 const [records,setRecords]=useState<LifeRecord[]>([]);
 const [version,setVersion]=useState(0);
 useEffect(()=>{
  const controller=new AbortController(),options={signal:controller.signal};
  setItems([]);setNotice('');
  if(search.query.trim()){
   setNotice('正在搜索…');
   Promise.all([spaceApi<{items:CatalogItem[]}>('/api/media-catalog?'+new URLSearchParams({kind:search.kind,q:search.query.trim()}),options),spaceApi<LifeRecord[]>('/api/records',options)])
    .then(([catalog,rows])=>{if(!controller.signal.aborted){setRecords(rows);setItems(catalog.items);setNotice(catalog.items.length?'':'未找到匹配作品。');}})
    .catch(error=>{if(!controller.signal.aborted)setNotice(error.message);});
  }
  return ()=>controller.abort();
 },[search,version]);
 const initialStatus=/想[玩看听读]/.test(question)?'计划中':/在[玩看听读]/.test(question)?'进行中':undefined;
 return <ControlI18n as="section" aria-label="NeoDB 收藏">
  <form onSubmit={event=>{event.preventDefault();setSearch({kind,query});}}>
   <label><LabelI18n text={"类型"}/><select value={kind} onChange={e=>setKind(e.target.value as MediaKind)}>{mediaKinds.map(k=><option key={k} value={k}>{mediaLabels[k].section}</option>)}</select></label>
   <label><LabelI18n text={"作品名"}/><input required maxLength={100} value={query} onChange={e=>setQuery(e.target.value)}/></label><button type="submit"><LabelI18n text={"搜索 NeoDB"}/></button>
  </form>
  <p role="status">{notice}</p>
  {items.map(catalog=>{
   const record=records.find(row=>{const item=readMediaDetail(row.detail).media?.item;return row.kind===search.kind&&item?.id===catalog.id&&item.category===catalog.category;});
   return <button type="button" key={catalog.category+catalog.id} onClick={()=>setDraft({kind:search.kind,catalog,record})}>{[catalog.title,catalog.year,catalog.credit,record?'已收藏':''].filter(Boolean).join(' · ')}</button>;
  })}
  {draft&&<MediaEditor draft={draft} initialStatus={initialStatus} onClose={()=>setDraft(undefined)} onSaved={()=>{setDraft(undefined);setVersion(v=>v+1);window.dispatchEvent(new Event('songjian-records-updated'));}}/>}
 </ControlI18n>;
}