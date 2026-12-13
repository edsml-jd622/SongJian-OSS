'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { spaceApi } from './use-space-data';

export const organizerApi = (module:'pets'|'schedule') => '/api/life-organizer/'+module;
export const organizerError = (cause:unknown) => cause instanceof Error ? cause.message : '暂时无法完成，请重试。';
export const organizerWrite = <T,>(module:'pets'|'schedule',params:unknown) => spaceApi<T>(organizerApi(module),{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params),
});

export function OrganizerDialog({title,busy,error,onClose,onSave,children,actions}:{
 title:string;busy:boolean;error:string;onClose:()=>void;onSave:(event:FormEvent<HTMLFormElement>)=>void;
 children:ReactNode;actions?:ReactNode;
}){
 const dialog=useRef<HTMLDialogElement>(null), opener=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  opener.current=document.activeElement as HTMLElement|null;
  dialog.current?.showModal();
  return ()=>{requestAnimationFrame(()=>{if(opener.current?.isConnected) opener.current.focus();});};
 },[]);
 return <dialog ref={dialog} className="organizer-dialog" aria-labelledby="organizer-dialog-title" onCancel={event=>{event.preventDefault();if(!busy) onClose();}}>
  <form onSubmit={onSave}>
   <header><h2 id="organizer-dialog-title">{title}</h2></header>
   <fieldset className="organizer-fields" disabled={busy}>
    {children}
    {error&&<p role="alert" className="organizer-error">{error}</p>}
   </fieldset>
   <footer>{actions}<button type="button" className="secondary" onClick={onClose} disabled={busy}><LabelI18n text={"取消"}/></button>
    <button type="submit" className="primary" disabled={busy}>{busy?<LabelI18n text={"处理中…"}/>:<LabelI18n text={"保存"}/>}</button></footer>
  </form>
 </dialog>;
}
