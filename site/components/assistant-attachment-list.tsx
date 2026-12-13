'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { FileText, X } from 'lucide-react';
import type { AssistantAttachment } from '@/lib/assistant-attachments';

export default function AssistantAttachmentList({files,onRemove,disabled=false}:{files:AssistantAttachment[];onRemove?:(id:string)=>void;disabled?:boolean}) {
 if(!files.length)return null;
 return <ControlI18n as="ul" className={'assistant-attachments'+(onRemove?' assistant-attachments-draft':'')} aria-label="附件">
  {files.map(file=><li key={file.id}>
   {file.images?.[0] ? <img src={file.images[0]} width={36} height={36} alt={file.kind==='image'?'图片预览':'PDF 页面预览'}/> : <FileText size={19} aria-hidden="true"/>}
   <div className="assistant-attachment-copy">
    <strong>{file.name}</strong>
    {file.excerpt && <small><LabelI18n text={"已截取部分内容"}/></small>}
    {onRemove && file.text && <details><summary><LabelI18n text={"预览提取文字"}/></summary><p>{file.text.slice(0,600)}</p></details>}
   </div>
   {onRemove && <button type="button" aria-label={'移除附件 '+file.name} disabled={disabled} onClick={()=>onRemove(file.id)}><X size={16} aria-hidden="true"/></button>}
  </li>)}
 </ControlI18n>;
}
