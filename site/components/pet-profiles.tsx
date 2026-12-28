'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {UiText} from './language';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ImagePlus, PawPrint, Pencil, Plus } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { petEvent, petEventKinds, petEventLimit, petEventStatuses, petProfile, petSex, petSpecies, type PetEvent, type PetProfile } from '@/lib/life-organizer';
import { uploadPreview } from '@/lib/upload-preview';
import ModuleNavigation from './module-navigation';
import { OrganizerDialog, organizerApi, organizerError, organizerWrite } from './life-organizer-ui';
import { spaceApi } from './use-space-data';
import PrivateAttachments from './private-attachments';
import '@/app/life-organizer.css';

const dock=[{id:'pet-profiles',name:'档案',icon:PawPrint}] as const;
const fresh={name:'',species:'cat',breed:'',sex:'unknown',birthday:'',adopted:'',note:''} as const;
const photoUrl=(id:string,revision:number)=>organizerApi('pets')+'?avatar='+id+'&v='+revision;
type Draft={id:string;revision:number|null;hasPhoto:boolean;data:Omit<PetProfile,'id'|'revision'|'hasPhoto'>};
type EventDraft={profile:PetProfile;existing:boolean;item:PetEvent};
const eventName=(item:PetEvent)=>item.kind==='other'?item.title:petEventKinds[item.kind];
function profileData({name,species,breed,sex,birthday,adopted,note,events}:PetProfile):Draft['data']{
 return {name,species,breed,sex,birthday,adopted,note,events};
}

export default function PetProfiles(){
 const [expanded,setExpanded]=useState<string[]>([]);
 const [rows,setRows]=useState<PetProfile[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[photoBusy,setPhotoBusy]=useState(false);
 const [eventDraft,setEventDraft]=useState<EventDraft|null>(null);
 const [avatar,setAvatar]=useState<string|null|undefined>(),[formError,setFormError]=useState(''),[message,setMessage]=useState('');
 const request=useRef<{body:string;id:string}|null>(null);
 const reload=useCallback(async(signal?:AbortSignal)=>{
  setLoading(true);setError('');
  try{setRows(await spaceApi<PetProfile[]>(organizerApi('pets'),{signal}));}
  catch(cause){if(!signal?.aborted)setError(organizerError(cause));}
  finally{if(!signal?.aborted)setLoading(false);}
 },[]);
 useEffect(()=>{const controller=new AbortController();const update=()=>void reload(controller.signal);update();window.addEventListener('songjian-pets-updated',update);return()=>{window.removeEventListener('songjian-pets-updated',update);controller.abort();};},[reload]);
 function open(row?:PetProfile){
  setAvatar(undefined);setFormError('');setMessage('');request.current=null;
  if(row){const {id,revision,hasPhoto}=row;setDraft({id,revision,hasPhoto,data:profileData(row)});}
  else setDraft({id:crypto.randomUUID(),revision:null,hasPhoto:false,data:{...fresh,events:[]}});
 }
 function change(fields:Partial<Draft['data']>){setDraft(value=>value&&({...value,data:{...value.data,...fields}}));}
 function openEvent(profile:PetProfile,item?:PetEvent){
  setFormError('');setMessage('');request.current=null;
  setEventDraft({profile,existing:!!item,item:item??{id:crypto.randomUUID(),kind:'deworming',status:'planned',date:'',title:'',note:''}});
 }
 function changeEvent(fields:Partial<PetEvent>){setEventDraft(value=>value&&({...value,item:{...value.item,...fields}}));}
 async function choosePhoto(file?:File){
  if(!file)return;
  setPhotoBusy(true);setFormError('');
  try{
   if(file.size>20*1024*1024)throw Error('请选择 20 MB 以内的图片。');
   const photo=await uploadPreview(file,{maxSide:320,maxBytes:48*1024});
   const data=await photo.arrayBuffer();
   setAvatar(btoa(Array.from(new Uint8Array(data),code=>String.fromCharCode(code)).join('')));
  }catch(cause){setFormError(organizerError(cause));}
  finally{setPhotoBusy(false);}
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!draft||busy||photoBusy)return;
  const checked=petProfile.safeParse(draft.data);
  if(!checked.success){setFormError('请检查名字和档案日期，到家日应晚于或等于生日。');return;}
  if(await saveProfile(draft,checked.data,avatar)){
   setDraft(null);setMessage('宠物档案已保存');
  }
 }
 async function saveProfile({id,revision}:Pick<Draft,'id'|'revision'>,data:Draft['data'],photo?:string|null){
  setBusy(true);setFormError('');
  const body={action:'save',id,revision,data,avatar:photo};
  const encoded=JSON.stringify(body);
  if(request.current?.body!==encoded)request.current={body:encoded,id:crypto.randomUUID()};
  try{
   const saved=await organizerWrite<{revision:number;hasPhoto:boolean}>('pets',{...body,writeId:request.current.id});
   const profile={...data,id,...saved};
   setRows(items=>items.some(item=>item.id===id)?items.map(item=>item.id===id?profile:item):[...items,profile]);
   return true;
  }catch(cause){setFormError(organizerError(cause));return false;}
  finally{setBusy(false);}
 }
 async function saveEvent(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!eventDraft||busy)return;
  const {profile,item,existing}=eventDraft;
  const checked=petEvent.safeParse({...item,title:item.kind==='other'?item.title:''});
  if(!checked.success){setFormError('请核对事件名称和日期。');return;}
  const events=existing?profile.events.map(record=>record.id===item.id?checked.data:record):[...profile.events,checked.data];
  if(await saveProfile(profile,{...profileData(profile),events})){
   setEventDraft(null);setMessage('宠物事件已保存');
  }
 }
 async function removeEvent(){
  if(!eventDraft||busy||!confirmInterface('删除这条宠物事件？'))return;
  const {profile,item}=eventDraft;
  if(await saveProfile(profile,{...profileData(profile),events:profile.events.filter(record=>record.id!==item.id)})){
   setEventDraft(null);setMessage('宠物事件已删除');
  }
 }
 async function remove(){
  if(!draft||draft.revision===null||!confirmInterface('删除'+draft.data.name+'的档案、事件、照片和附件？'))return;
  setBusy(true);setFormError('');
  try{
   await organizerWrite('pets',{action:'remove',id:draft.id,revision:draft.revision});
   setRows(items=>items.filter(item=>item.id!==draft.id));setDraft(null);setMessage('档案已删除');
  }catch(cause){setFormError(organizerError(cause));}
  finally{setBusy(false);}
 }
 const preview=avatar===undefined?(draft?.hasPhoto&&photoUrl(draft.id,draft.revision!)):avatar&&'data:image/jpeg;base64,'+avatar;
 return <section className="organizer" aria-labelledby="pets-title">
  <header className="organizer-head"><h2 id="pets-title"><LabelI18n text={"宠物档案"}/></h2></header>
  {message&&<p role="status">{message}</p>}
  {loading&&<p role="status"><LabelI18n text={"正在读取档案…"}/></p>}
  {error&&<p role="alert" className="organizer-error">{error} <button type="button" className="secondary" onClick={()=>void reload()}><LabelI18n text={"重试"}/></button></p>}
  {!loading&&!error&&!rows.length&&<div className="organizer-card organizer-empty">
   <PawPrint aria-hidden="true" size={28}/><p><LabelI18n text={"还没有宠物档案。"}/></p>
  </div>}
  <div className="pet-grid">
   {rows.map(row=><article key={row.id} className="organizer-card pet-card">
    <div className="pet-portrait">{row.hasPhoto?<img src={photoUrl(row.id,row.revision)} alt={row.name+'的照片'} loading="lazy"/>:<PawPrint aria-hidden="true" size={38}/>}</div>
    <div className="pet-card-title"><h3>{row.name}</h3><button type="button" className="secondary" aria-label={'编辑 '+row.name} onClick={()=>open(row)}><Pencil size={17} aria-hidden="true"/></button></div>
    <p>{[petSpecies[row.species],row.breed,row.sex==='unknown'?'':petSex[row.sex]].filter(Boolean).join(' · ')}</p>

    <section className="pet-events" aria-labelledby={'pet-events-'+row.id}>
     <div className="pet-card-title"><h4 id={'pet-events-'+row.id}><LabelI18n text={"护理与事件"}/></h4>
      <button type="button" className="secondary" onClick={()=>openEvent(row)} disabled={row.events.length>=petEventLimit}><Plus size={15} aria-hidden="true"/> <LabelI18n text={"新增事件"}/></button>
     </div>
     {row.events.length>=petEventLimit&&<p><LabelI18n text={"此档案最多保存"}/> {petEventLimit} <LabelI18n text={"条事件。"}/></p>}
     {row.events.length>0&&<ul className="pet-event-list care-list">{[...row.events].sort((a,b)=>
      a.status!==b.status?(a.status==='planned'?-1:1):a.status==='planned'?a.date.localeCompare(b.date):b.date.localeCompare(a.date)
     ).slice(0,expanded.includes(row.id)?undefined:3).map(item=><li key={item.id}>
      <div><strong>{eventName(item)}</strong><small><time dateTime={item.date}>{item.date}</time> · {petEventStatuses[item.status]}</small>
       {item.note&&<p className="organizer-note">{item.note}</p>}</div>
      <button type="button" className="secondary" aria-label={'编辑事件 '+eventName(item)+' '+item.date} onClick={()=>openEvent(row,item)}><Pencil size={16} aria-hidden="true"/></button>
     </li>)}</ul>}
     {row.events.length>3&&<button type="button" className="quiet" aria-expanded={expanded.includes(row.id)} onClick={()=>setExpanded(ids=>ids.includes(row.id)?ids.filter(id=>id!==row.id):[...ids,row.id])}>{expanded.includes(row.id)?<UiText text='收起'/>:<><UiText text='全部事件'/> · {row.events.length}</>}</button>}
    </section>
    {(row.birthday||row.adopted||row.note)&&<details className="pet-profile-more"><summary><LabelI18n text={"档案详情"}/></summary>
    {(row.birthday||row.adopted)&&<dl>
     {row.birthday&&<div><dt><LabelI18n text={"生日"}/></dt><dd>{row.birthday}</dd></div>}
     {row.adopted&&<div><dt><LabelI18n text={"到家日"}/></dt><dd>{row.adopted}</dd></div>}
    </dl>}
    {row.note&&<p className="organizer-note">{row.note}</p>}
    </details>}
    <PrivateAttachments title="档案附件" noun="附件" empty="暂无附件"
     className="pet-attachments" endpoint={organizerApi('pets')+'/files?pet='+row.id}/>
   </article>)}
  </div>
  {draft&&<OrganizerDialog title={draft.revision===null?'新建宠物档案':'编辑宠物档案'} busy={busy||photoBusy} error={formError} onClose={()=>setDraft(null)} onSave={save}
   actions={draft.revision!==null&&<button type="button" className="quiet organizer-delete" onClick={()=>void remove()} disabled={busy||photoBusy}><LabelI18n text={"删除档案"}/></button>}>
   <div className="pet-photo-editor">
    {preview&&<img src={preview} alt="宠物照片预览"/>}
    <label><span><ImagePlus size={16}/> <LabelI18n text={"宠物照片"}/></span><input type="file" accept="image/*" onChange={event=>{void choosePhoto(event.currentTarget.files?.[0]);event.currentTarget.value='';}}/></label>
    {preview&&<button className="quiet" type="button" onClick={()=>setAvatar(null)}><LabelI18n text={"移除照片"}/></button>}
   </div>
   <label><LabelI18n text={"名字"}/><input autoFocus required maxLength={100} value={draft.data.name} onChange={event=>change({name:event.target.value})}/></label>
   <label><LabelI18n text={"物种"}/><select value={draft.data.species} onChange={event=>change({species:event.target.value as Draft['data']['species']})}>{Object.entries(petSpecies).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <div className="pet-form-pair">
    <label><LabelI18n text={"性别"}/><ControlI18n as="select" aria-label="性别" value={draft.data.sex} onChange={event=>change({sex:event.target.value as Draft['data']['sex']})}>{Object.entries(petSex).map(([value,label])=><option key={value} value={value}>{label}</option>)}</ControlI18n></label>
    <label><LabelI18n text={"品种"}/><input maxLength={100} value={draft.data.breed} onChange={event=>change({breed:event.target.value})}/></label>
   </div>
   <div className="organizer-form-row">
    <label><LabelI18n text={"生日"}/><input type="date" value={draft.data.birthday} onChange={event=>change({birthday:event.target.value})}/></label>
    <label><LabelI18n text={"到家日"}/><input type="date" value={draft.data.adopted} onChange={event=>change({adopted:event.target.value})}/></label>
   </div>
   <label><LabelI18n text={"备注"}/><textarea rows={3} maxLength={1500} value={draft.data.note} onChange={event=>change({note:event.target.value})}/></label>
  </OrganizerDialog>}
  {eventDraft&&<OrganizerDialog title={eventDraft.existing?'编辑宠物事件':'新增宠物事件'} busy={busy} error={formError} onClose={()=>setEventDraft(null)} onSave={saveEvent}
   actions={eventDraft.existing&&<button type="button" className="quiet organizer-delete" onClick={()=>void removeEvent()} disabled={busy}><LabelI18n text={"删除事件"}/></button>}>
   <div className="pet-form-pair">
    <label><LabelI18n text={"类型"}/><select value={eventDraft.item.kind} onChange={event=>changeEvent({kind:event.target.value as PetEvent['kind']})}>{Object.entries(petEventKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label><LabelI18n text={"状态"}/><select value={eventDraft.item.status} onChange={event=>changeEvent({status:event.target.value as PetEvent['status']})}>{Object.entries(petEventStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   </div>
   {eventDraft.item.kind==='other'&&<label><LabelI18n text={"事件名称"}/><input required maxLength={100} value={eventDraft.item.title} onChange={event=>changeEvent({title:event.target.value})}/></label>}
   <label><LabelI18n text={"日期"}/><input type="date" required value={eventDraft.item.date} onChange={event=>changeEvent({date:event.target.value})}/></label>
   <label><LabelI18n text={"备注"}/><textarea rows={3} maxLength={500} value={eventDraft.item.note} onChange={event=>changeEvent({note:event.target.value})}/></label>
  </OrganizerDialog>}
  <ModuleNavigation portal label="宠物导航" items={dock} value="pet-profiles" onChange={()=>window.scrollTo({top:0,behavior:'instant'})} onAdd={()=>open()} addLabel="新增宠物档案"/>
 </section>;
}
