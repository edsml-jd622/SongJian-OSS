'use client';
import { UiText as LabelI18n } from "@/components/language";
import {useEffect,useState} from 'react';
import {type SavedPlan,type PlanSummary} from '@/lib/travel-plan';
import {type PetProfile} from '@/lib/life-organizer';
import {organizerApi} from './life-organizer-ui';
import {spaceApi} from './use-space-data';
import PrivateAttachments from './private-attachments';

import TravelAttachments from './travel-attachments';

import {attachmentByteLimit,attachmentFilename} from '@/lib/possessions';
import {selectedPrivateFileMime} from '@/lib/private-files';
function BatchTickets({plan,files,lock}:{plan:SavedPlan;files:File[];lock:()=>void}){
 const [items,setItems]=useState(()=>files.map(file=>({file,id:crypto.randomUUID(),stop:'',done:false,error:''})));
 const [busy,setBusy]=useState(false);
 async function upload(){
  if(busy)return;
  setBusy(true);lock();
  for(const item of items){
   if(item.done)continue;
   const {file,id,stop}=item;
   let error='';
   try{
    const mime=selectedPrivateFileMime(file);
    if(!mime||!file.size||file.size>attachmentByteLimit)throw Error('请选择 10 MB 以内的 PDF 或图片。');
    await spaceApi('/api/travel/attachments?'+new URLSearchParams({trip:plan.id,file:id,stop}),{
     method:'PUT',headers:{'Content-Type':mime,'X-Travel-Filename':encodeURIComponent(attachmentFilename(file.name,mime))},body:file});
   }catch(e){error=(e as Error).message;}
   setItems(rows=>rows.map(row=>row.id===id?{...row,error,done:!error}:row));
  }
  setBusy(false);
 }
 return <section>{items.map(item=><div key={item.id}><label>{item.file.name}
  <select disabled={busy||item.done} value={item.stop} onChange={e=>setItems(rows=>rows.map(row=>row===item?{...row,stop:e.target.value}:row))}>
   <option value=""><LabelI18n text={"整趟旅行"}/></option>{plan.days.map((day,i)=><optgroup key={day.id} label={day.date??'第 '+(i+1)+' 天'}>{day.stops.map(stop=><option key={stop.id} value={stop.id}>{stop.start} {stop.title}</option>)}</optgroup>)}
  </select></label><span role="status">{item.done?'已上传':item.error}</span></div>)}
 {items.some(item=>!item.done)&&<button type="button" className="primary" disabled={busy} onClick={upload}>{busy?<LabelI18n text={"上传中…"}/>:items.some(i=>i.error)?'重试失败票券':'确认上传全部票券'}</button>}</section>;
}
function TripFile({id,files,lock}:{id:string;files:File[];lock:()=>void}){
 const [plan,setPlan]=useState<SavedPlan|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setError('');
  spaceApi<SavedPlan>('/api/travel/plans?id='+encodeURIComponent(id),{signal:controller.signal})
   .then(value=>{if(!controller.signal.aborted)setPlan(value);})
   .catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});
  return ()=>controller.abort();
 },[id,attempt]);
 if(error)return <p role="alert">{error} <button type="button" onClick={()=>retry(attempt+1)}><LabelI18n text={"重试"}/></button></p>;
 if(plan&&files.length>1)return <BatchTickets plan={plan} files={files} lock={lock}/>;
 return plan?<TravelAttachments trip={id} days={plan.days} saved changed={false} initialFile={files[0]}/>:<p role="status"><LabelI18n text={"正在读取旅行安排…"}/></p>;
}

export default function AssistantRecordFile({travel,files}:{travel:boolean;files:File[]}){
 const [locked,lock]=useState(false);
 const [rows,setRows]=useState<{id:string;name:string}[]>([]);
 const [id,select]=useState(''),[notice,setNotice]=useState('正在读取记录…');
 useEffect(()=>{
  const controller=new AbortController(),options={signal:controller.signal};
  const request=travel?spaceApi<PlanSummary[]>('/api/travel/plans',options).then(plans=>plans.map(plan=>({id:plan.id,name:[plan.title,plan.firstDate].filter(Boolean).join(' · ')}))):
   spaceApi<PetProfile[]>(organizerApi('pets'),options);
  request.then(items=>{if(!controller.signal.aborted){setRows(items);setNotice(items.length?'':'尚无可添加附件的记录。');}})
   .catch(reason=>{if(!controller.signal.aborted)setNotice(reason.message);});
  return ()=>controller.abort();
 },[travel]);
 const row=rows.find(item=>item.id===id);
 return <section><label>{travel?'选择旅行':'选择宠物'}<select disabled={locked} value={id} onChange={e=>select(e.target.value)}><option value=""><LabelI18n text={"请选择"}/></option>{rows.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
 {notice&&<p role="status">{notice}</p>}
 {row&&travel&&<TripFile key={id} id={id} files={files} lock={()=>lock(true)}/>}
 {row&&!travel&&<PrivateAttachments key={id} initialFile={files[0]} title={row.name} noun="附件" empty="" endpoint={organizerApi('pets')+'/files?pet='+encodeURIComponent(id)} filenameHeader="X-Attachment-Filename"/>}
 </section>;
}