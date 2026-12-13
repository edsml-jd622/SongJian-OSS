'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ScanLine } from 'lucide-react';
import PhotoSourcePicker from './photo-source-picker';
import type { FoodLabelValues } from '@/lib/food-label';
import { recognizeFoodLabel } from '@/lib/food-label-client';

export default function FoodLabelScanner({onApply,onBusy,disabled=false}:{onApply:(value:FoodLabelValues)=>void;onBusy:(busy:boolean)=>void;disabled?:boolean}){
 const [photo,setPhoto]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const controller=useRef<AbortController|null>(null),photoUrl=useRef(''),preview=useRef<HTMLImageElement>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();URL.revokeObjectURL(photoUrl.current);};},[]);
 async function scan(file?:File){
  if(!file || controller.current || disabled)return;
  setError('');if(file.size>20*1024*1024){setError('照片请小于20 MB。');return;}
  if(!preview.current)return;
  URL.revokeObjectURL(photoUrl.current);photoUrl.current=URL.createObjectURL(file);
  // Commit the new src before decode(); a later React src assignment would
  // otherwise cancel the browser's pending decode promise.
  flushSync(()=>setPhoto(photoUrl.current));
  setBusy(true);onBusy(true);setStatus('正在处理照片…');
  const abort=new AbortController();controller.current=abort;
  try{
   const value=await recognizeFoodLabel(preview.current,abort.signal,message=>{if(mounted.current)setStatus(message);},file);
   if(mounted.current && !abort.signal.aborted){onApply(value);setStatus((value.ai?(value.ai.estimated?'AI 估算，保存前请核对。':'AI 已识别。')+value.ai.reason+' ':'')+`已填入${value.basis.unit==='份'?'每份':`每${value.basis.amount}${value.basis.unit}`}的营养信息。`);}
  }catch(reason){if(mounted.current){setStatus('');setError((reason as Error).message);}}
  finally{if(mounted.current){setBusy(false);onBusy(false);}controller.current=null;}
 }
 return <section className="food-label-scanner">
  <div className="label-scanner-card"><span className="label-scanner-icon"><ScanLine size={27}/></span><div><strong><UiText text="识别营养表"/></strong><p><UiText text="本地识别优先，失败后由 AI 补充，核对后保存"/></p></div><LocalizedControl as={PhotoSourcePicker} label="识别营养表" disabled={busy||disabled} onFile={file=>void scan(file)}><UiText text="开始识别"/></LocalizedControl></div>
  <LocalizedControl as="img" ref={preview} src={photo||undefined} hidden={!photo} className="label-photo-preview" alt="本次识别的营养标签"/>
  {status&&<p role="status" aria-live="polite">{<UiText text={status}/>}</p>}{busy&&<button type="button" className="secondary" onClick={()=>controller.current?.abort()}><UiText text="取消识别"/></button>}
  {error&&<p role="alert" className="form-error">{<UiText text={error}/>}</p>}
 </section>;
}
