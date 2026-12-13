'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ImagePlus, X } from 'lucide-react';

// Inputs stay mounted while the system camera / photo picker is open.
export default function PhotoSourcePicker({label,disabled=false,onFile,children}:{label:string;disabled?:boolean;onFile:(file:File)=>void;children?:React.ReactNode}){
 const [open,setOpen]=useState(false),dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),camera=useRef<HTMLInputElement>(null),upload=useRef<HTMLInputElement>(null),title=useId();
 useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
 function close(){dialog.current?.close();setOpen(false);trigger.current?.focus({preventScroll:true});}
 function chosen(event:React.ChangeEvent<HTMLInputElement>){const file=event.target.files?.[0];event.target.value='';close();if(file)onFile(file);}
 const accept='image/jpeg,image/png,image/webp,image/heic,image/heif';
 return <><button ref={trigger} type="button" className="photo-source-trigger" disabled={disabled} onClick={()=>setOpen(true)}>{children||label}</button>{open&&createPortal(<dialog ref={dialog} className="photo-source-dialog" aria-labelledby={title} onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget){const box=event.currentTarget.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)close();}}}><header><h2 id={title}>{<UiText text={label}/>}</h2><LocalizedControl as="button" type="button" className="icon-button" aria-label="关闭照片选择" onClick={close}><X size={20}/></LocalizedControl></header><button type="button" onClick={()=>camera.current?.click()}><Camera size={22}/><span><UiText text="拍照"/></span></button><button type="button" onClick={()=>upload.current?.click()}><ImagePlus size={22}/><span><UiText text="上传图片"/></span></button><button type="button" className="quiet" onClick={close}><UiText text="取消"/></button><LocalizedControl as="input" ref={camera} className="sr-only" tabIndex={-1} aria-hidden="true" type="file" accept={accept} capture="environment" aria-label="拍照文件" onChange={chosen}/><LocalizedControl as="input" ref={upload} className="sr-only" tabIndex={-1} aria-hidden="true" type="file" accept={accept} aria-label="上传图片文件" onChange={chosen}/></dialog>,document.body)}</>;
}
