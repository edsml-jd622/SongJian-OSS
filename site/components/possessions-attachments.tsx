'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect,useId,useRef,useState,type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Eye,FileText,Paperclip } from 'lucide-react';
import { attachmentByteLimit,attachmentCountLimit,attachmentFilename,attachmentNameParts,attachmentKinds,attachmentMimeTypes,attachmentNameLimit,possessionAttachmentName,type Possession,type PossessionAttachment } from '@/lib/possessions';

const route='/api/possessions/';
export const attachmentUrl=(itemId:string,fileId:string)=>route+itemId+'/attachment/'+fileId;
const legacyProofUrl=(itemId:string,proof:string)=>route+itemId+'/proof/'+proof;
const extensions:Record<string,PossessionAttachment['mime']>={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
export type AttachmentDraft={info:PossessionAttachment;file?:File};

export function attachmentDrafts(fileList:FileList,drafts:AttachmentDraft[]):AttachmentDraft[]{
 const files=Array.from(fileList);
 if(drafts.length+files.length>attachmentCountLimit)throw Error('每件物品最多保存 '+attachmentCountLimit+' 个附件。');
 return files.map(file=>{
  const name=file.name.trim().replace(/[\x00-\x1f\x7f/\\]/gu,'_');
  const extension=name.split('.').at(-1)?.toLowerCase()??'';
  const mime=attachmentMimeTypes.find(value=>value===file.type)??(Object.hasOwn(extensions,extension)?extensions[extension]:undefined);
  if(!name||!mime)throw Error('附件支持 PDF、JPG、PNG 和 WebP。');
  if(!file.size||file.size>attachmentByteLimit)throw Error('「'+name+'」须为 10 MB 以内的非空文件。');
  return {info:{id:crypto.randomUUID(),name:attachmentFilename(name,mime),kind:'其他',mime,size:file.size},file};
 });
}

function ImagePreview({src,name,close}:{src:string;name:string;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{dialog.current?.showModal();},[]);
 function dismiss(){
  dialog.current?.close();
  close();
 }
 return createPortal(<ControlI18n as="dialog" ref={dialog} className="possessions-dialog possession-preview-dialog" aria-label="附件预览"
  onCancel={event=>{event.preventDefault();event.stopPropagation();dismiss();}}>
  <div className="possessions-dialog-frame">
   <header><h2><LabelI18n text={"附件预览"}/></h2><button type="button" className="quiet" onClick={dismiss}><LabelI18n text={"关闭"}/></button></header>
   <div className="possessions-dialog-body">
    {failed
     ? <p role="alert"><LabelI18n text={"无法预览「"}/>{name}」。</p>
     : <figure><img src={src} alt={name} onError={()=>setFailed(true)}/><figcaption>{name}</figcaption></figure>}
   </div>
  </div>
 </ControlI18n>,document.body);
}

function PreviewControl({src,name,pdf,children}:{src:string;name:string;pdf?:boolean;children:ReactNode}){
 const [open,setOpen]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 if(pdf)return <a className="possession-preview-trigger" href={src} target="_blank" rel="noopener noreferrer" aria-label={'预览 '+name+'（新标签页）'}>{children}</a>;
 return <>
  <button ref={trigger} type="button" className="possession-preview-trigger" aria-haspopup="dialog" aria-label={'预览 '+name} onClick={()=>setOpen(true)}>{children}</button>
  {open&&<ImagePreview src={src} name={name} close={()=>{setOpen(false);trigger.current?.focus({preventScroll:true});}}/>}
 </>;
}

export function AttachmentList({item,manage,disabled}:{item:Possession;manage:()=>void;disabled:boolean}){
 const legacy=item.care?.proof;
 return <ControlI18n as="section" className="possession-attachments" aria-label="物品附件">
  <div className="possession-attachment-heading">
   <button className="secondary" type="button" onClick={manage} disabled={disabled}><Paperclip size={16}/><LabelI18n text={"管理附件"}/></button>
  </div>
  {!legacy&&!item.attachments?.length&&<p><LabelI18n text={"可以保存凭证、说明书和其他资料。"}/></p>}
  {(legacy||!!item.attachments?.length)&&<ul className="possession-attachment-list">
   {legacy&&<li><a href={legacyProofUrl(item.id,legacy)} target="_blank" rel="noreferrer"><FileText size={16}/><LabelI18n text={"查看购买凭证"}/></a><small><LabelI18n text={"凭证"}/></small></li>}
   {item.attachments?.map(file=>{
    const name=attachmentFilename(file.name,file.mime);
    return <li key={file.id}>
     <PreviewControl src={attachmentUrl(item.id,file.id)+'?preview=1'} name={name} pdf={file.mime==='application/pdf'}><FileText size={16}/><span>{name}</span></PreviewControl>
     <a className="possession-attachment-download" href={attachmentUrl(item.id,file.id)} download={name} aria-label={'下载 '+name}><LabelI18n text={"下载"}/></a>
     <small>{file.kind} · {file.size>=1048576?(file.size/1048576).toFixed(1)+' MB':Math.max(1,Math.round(file.size/1024))+' KB'}</small>
    </li>;
   })}
  </ul>}
 </ControlI18n>;
}

export function AttachmentFields({itemId,drafts,legacy,initiallyOpen,change,clearLegacy,onError}:{
 itemId:string;drafts:AttachmentDraft[];legacy?:string;initiallyOpen?:boolean;change:(drafts:AttachmentDraft[])=>void;clearLegacy:()=>void;onError:(message:string)=>void;
}){
 const picker=useRef<HTMLInputElement>(null),section=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  if(!initiallyOpen)return;
  const frame=requestAnimationFrame(()=>section.current?.scrollIntoView({block:'start'}));
  return ()=>cancelAnimationFrame(frame);
 },[initiallyOpen]);
 const pending=drafts.filter(draft=>draft.file).length;
 return <details ref={section} className="possession-form-details" open={initiallyOpen||undefined}>
  <summary><LabelI18n text={"附件"}/></summary>
  <div className="possession-attachment-picker">
   <button type="button" className="secondary" onClick={()=>picker.current?.click()}><Paperclip size={16}/><LabelI18n text={"选择文件"}/></button>
   <span role="status">{pending?'已选择 '+pending+' 个文件':'尚未选择新文件'}</span>
  </div>
  <ControlI18n as="input" ref={picker} hidden type="file" aria-label="选择附件" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={event=>{
   const files=event.currentTarget.files;
   if(!files?.length)return;
   try{change([...drafts,...attachmentDrafts(files,drafts)]);onError('');}
   catch(error){onError((error as Error).message);}
   finally{event.currentTarget.value='';}
  }}/>
  <small><LabelI18n text={"PDF、JPG、PNG 或 WebP，每个文件最多 10 MB。"}/></small>
  {drafts.length>0&&<small><LabelI18n text={"重命名后，点「保存物品」应用更改。"}/></small>}
  <ul className="possession-attachment-list">
   {legacy&&<li>
    <strong><LabelI18n text={"原购买凭证"}/></strong>
    <div className="possession-attachment-controls">
     <PreviewControl src={legacyProofUrl(itemId,legacy)} name="原购买凭证"><Eye size={16}/><LabelI18n text={"预览"}/></PreviewControl>
     <button type="button" className="quiet" onClick={clearLegacy}><LabelI18n text={"移除原购买凭证"}/></button>
    </div>
   </li>}
   {drafts.map(draft=><AttachmentRow key={draft.info.id} itemId={itemId} draft={draft}
    update={info=>change(drafts.map(entry=>entry.info.id===info.id?{...entry,info}:entry))}
    remove={()=>change(drafts.filter(entry=>entry.info.id!==draft.info.id))}/>)}
  </ul>
 </details>;
}

function AttachmentRow({itemId,draft,update,remove}:{
 itemId:string;draft:AttachmentDraft;update:(info:PossessionAttachment)=>void;remove:()=>void;
}){
 const {info,file}=draft;
 const [objectUrl,setObjectUrl]=useState('');
 const [original,setOriginal]=useState<string|null>(null),[nameInput,setNameInput]=useState(''),[invalid,setInvalid]=useState(false);
 const input=useRef<HTMLInputElement>(null),rename=useRef<HTMLButtonElement>(null);
 const errorId=useId(),suffixId=useId();
 const {stem,extension}=attachmentNameParts(original??info.name,info.mime);
 useEffect(()=>{
  if(!file)return;
  const blob=file.type===info.mime?file:new Blob([file],{type:info.mime});
  const url=URL.createObjectURL(blob);
  setObjectUrl(url);
  return ()=>URL.revokeObjectURL(url);
 },[file,info.mime]);
 useEffect(()=>{if(original!==null){input.current?.focus();input.current?.select();}},[original]);
 function endRename(cancel=false){
  const result=possessionAttachmentName.safeParse(cancel?original:info.name);
  if(!result.success){setInvalid(true);input.current?.focus();return;}
  update({...info,name:result.data});
  setOriginal(null);
  setInvalid(false);
  rename.current?.focus({preventScroll:true});
 }
 const preview=file?objectUrl:attachmentUrl(itemId,info.id)+'?preview=1';
 const label=stem+extension;
 function startRename(){
  setOriginal(info.name);
  setNameInput(stem);
  update({...info,name:label});
 }
 function changeName(value:string){
  const main=value.trim().replace(/\.(pdf|jpe?g|png|webp)$/i,'').trimEnd();
  setNameInput(value);
  update({...info,name:main?main+extension:''});
  setInvalid(false);
 }
 return <li>
  <strong>{label}</strong>{file&&<small><LabelI18n text={"待上传"}/></small>}
  <div className="possession-attachment-controls">
   <select aria-label={label+' 类型'} value={info.kind} onChange={event=>{
    update({...info,kind:event.target.value as PossessionAttachment['kind']});
   }}>{attachmentKinds.map(kind=><option key={kind}>{kind}</option>)}</select>
   {preview&&<PreviewControl src={preview} name={label} pdf={info.mime==='application/pdf'}><Eye size={16}/><LabelI18n text={"预览"}/></PreviewControl>}
   <button ref={rename} type="button" className="quiet" aria-label={'重命名 '+label} aria-expanded={original!==null}
    onClick={()=>original===null?startRename():endRename(true)}><LabelI18n text={"重命名"}/></button>
   <button type="button" className="quiet" aria-label={'移除 '+label} onClick={remove}><LabelI18n text={"移除"}/></button>
  </div>
  {original!==null&&<div className="possession-attachment-rename">
   <label><LabelI18n text={"附件名称"}/>
    <span className="possession-attachment-name">
     <input ref={input} maxLength={attachmentNameLimit-extension.length} value={nameInput}
      aria-invalid={invalid||undefined} aria-describedby={invalid?suffixId+' '+errorId:suffixId}
      onChange={event=>changeName(event.target.value)}
      onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();endRename();}}}/>
     <span id={suffixId}>{extension}</span>
    </span>
   </label>
   {invalid&&<small id={errorId} role="alert"><LabelI18n text={"请输入名称，名称不能含斜杠或控制字符。"}/></small>}
   <div className="possession-attachment-controls">
    <button type="button" className="secondary" onClick={()=>endRename()}><LabelI18n text={"完成"}/></button>
    <button type="button" className="quiet" onClick={()=>endRename(true)}><LabelI18n text={"取消"}/></button>
   </div>
  </div>}
 </li>;
}
