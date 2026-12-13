'use client';
import { UiText, LocalizedControl } from '@/components/language';
import {useEffect,useRef,useState} from 'react';
import {Film} from 'lucide-react';
import {VIDEO_MAX_BYTES,VIDEO_PART_BYTES} from '@/lib/video-upload-contract';
type Status={state:string;archived:boolean;error?:string};
async function jsonFetch<T=unknown>(url:string,init?:RequestInit):Promise<T>{const response=await fetch(url,init);if(response.status===403)throw new Error('登录已过期，请重新登录私人空间后续传。');let result:unknown;try{result=await response.json();}catch{throw new Error('请求未完成，请稍后重试。');}if(!response.ok)throw Object.assign(new Error((result as {error?:string}).error||'请求未完成，请重试。'),{status:response.status});return result as T;}
export function VideoPicker({id,onChange,onBusy,locked=false}:{id:string|null;locked?:boolean;onChange:(id:string|null)=>void;onBusy:(busy:boolean)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState(false),[progress,setProgress]=useState(0),[status,setStatus]=useState<Status|null>(null);const abort=useRef<AbortController|null>(null);
 useEffect(()=>()=>abort.current?.abort(),[]);
 useEffect(()=>{let cancelled=false,timer:ReturnType<typeof setTimeout>;setStatus(null);if(!id)return;const poll=async()=>{try{const result=await jsonFetch<Status>('/api/photography/videos/'+id+'/status');if(cancelled)return;setStatus(result);if(!['ready','error'].includes(result.state))timer=setTimeout(poll,5000);}catch{if(!cancelled)timer=setTimeout(poll,15000);}};void poll();return()=>{cancelled=true;clearTimeout(timer);};},[id]);
 const upload=async(file:File)=>{
  setError('');if(file.size>VIDEO_MAX_BYTES){setError('单个视频最大1 GB，请选择未超过上限的原片。');return;}
  const mime=/\.mov$/i.test(file.name)?'video/quicktime':file.type||(/\.mp4$/i.test(file.name)?'video/mp4':/\.webm$/i.test(file.name)?'video/webm':'');
  if(!['video/mp4','video/webm','video/quicktime'].includes(mime)){setError('请选择MP4、MOV或WebM视频。');return;}
  setBusy(true);onBusy(true);setProgress(0);const controller=new AbortController();abort.current=controller;
  const storageKey='songjian-video-upload:'+JSON.stringify([file.name,file.size,file.lastModified]);let uploadId:string=crypto.randomUUID();try{uploadId=localStorage.getItem(storageKey)||uploadId;}catch{}
  const options={signal:controller.signal};
  try{
   const create=()=>jsonFetch('/api/photography/video-uploads',{...options,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:uploadId,bytes:file.size,mime})});try{await create();}catch(e){if((e as {status?:number}).status!==410)throw e;uploadId=crypto.randomUUID();await create();}try{localStorage.setItem(storageKey,uploadId);}catch{}
   const session=await jsonFetch<{state:string;parts:{part:number;sha:string}[]}>('/api/photography/video-uploads/'+uploadId,options);
   if(session.state!=='complete'){
    const parts=new Map<number,{sha:string}>(session.parts.map((p:{part:number;sha:string})=>[p.part,p]));
    for(let offset=0,part=1;offset<file.size;offset+=VIDEO_PART_BYTES,part++){
     controller.signal.throwIfAborted();const body=await file.slice(offset,offset+VIDEO_PART_BYTES).arrayBuffer();const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),b=>b.toString(16).padStart(2,'0')).join('');
     const old=parts.get(part);if(old&&old.sha!==digest)throw new Error('文件与续传记录不同，请使用同一原片。');
     if(!old){let failure:unknown;for(let attempt=0;attempt<3;attempt++){try{await jsonFetch('/api/photography/video-uploads/'+uploadId+'?part='+part,{...options,method:'PUT',headers:{'Content-Type':'application/octet-stream','X-Content-SHA256':digest},body});failure=null;break;}catch(e){failure=e;if(controller.signal.aborted)throw e;}}if(failure)throw failure;}
     setProgress(Math.round(Math.min(file.size,offset+body.byteLength)/file.size*100));
    }
   }
   await jsonFetch('/api/photography/video-uploads/'+uploadId,{...options,method:'POST'});onChange(uploadId);setPreview(false);try{localStorage.removeItem(storageKey);}catch{}
  }catch(e){setError(controller.signal.aborted?'上传已暂停，重新选择同一文件可续传。':(e as Error).message);}finally{setBusy(false);onBusy(false);abort.current=null;}
 };
 const pending=status&&!['ready','error'].includes(status.state);
 return <div className="portfolio-video-picker"><div><Film size={18}/><span>{<UiText text={id?'已配置视频':'未配置视频'}/>}</span></div><label className="secondary">{<UiText text={busy?'正在上传 '+progress+'%':id?'更换视频':'上传视频'}/>}<input className="sr-only" type="file" accept="video/mp4,video/webm,video/quicktime,.mov" disabled={busy||locked} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(file);}}/></label>{busy&&<><LocalizedControl as="progress" max={100} value={progress} aria-label="视频上传进度"/><button type="button" className="quiet" onClick={()=>abort.current?.abort()}><UiText text="暂停上传"/></button></>}{id&&!busy&&<>{!pending&&status?.state!=='error'&&<button type="button" className="quiet" onClick={()=>setPreview(!preview)}>{<UiText text={preview?'收起预览':'预览视频'}/>}</button>}<button type="button" className="quiet" disabled={locked} onClick={()=>{onChange(null);setPreview(false);}}><UiText text="移除视频"/></button></>}{id&&preview&&!pending&&<video key={id} src={'/api/photography/videos/'+id} controls playsInline preload="metadata"/>}<small><UiText text="MP4 / MOV / WebM · 最大1 GB · 原片归档到服务器，网页使用播放副本"/></small>{pending&&<small role="status">{<UiText text={status.archived?'原片已归档，正在准备播放副本。':'已上传，等待服务器归档和生成播放副本。'}/>}<UiText text="可以先保存配置。"/></small>}{status?.state==='ready'&&status.archived&&<small><UiText text="原片已校验归档，播放副本已就绪。"/></small>}{status?.state==='error'&&<p role="alert" className="form-error">{<UiText text={status.error||'视频处理暂未完成，原片已保留。'}/>}</p>}{error&&<p role="alert" className="form-error">{<UiText text={error}/>}</p>}</div>;
}
