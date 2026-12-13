'use client';
import { UiText as LabelI18n } from "@/components/language";
import {lazy,Suspense,useState} from 'react';
const Finance=lazy(()=>import('./finance-import'));
const Journal=lazy(()=>import('./journal-import'));
const Items=lazy(()=>import('./possessions-dialogs').then(module=>({default:module.CsvImport})));

export function AssistantImport({action,file}:{action:string;file:File}){
 const [open,setOpen]=useState(false);
 const [notice,setNotice]=useState('');
 const close=()=>setOpen(false);
 const refresh=()=>window.dispatchEvent(new Event('songjian-records-updated'));
 return <section><button type="button" className="secondary" onClick={()=>setOpen(true)}><LabelI18n text={"预览并导入"}/></button>
 <span role="status">{notice}</span>
 {open&&<Suspense fallback={<p role="status"><LabelI18n text={"正在准备导入…"}/></p>}>
 {action==='finance-import'?<Finance initialFile={file} onClose={close} onSaved={message=>{setNotice(message);refresh();close();}}/>:
 action==='journal-import'?<Journal initialFile={file} onClose={close} onDone={refresh}/>:<Items initialFile={file} onClose={close} onImported={refresh}/>}
 </Suspense>}</section>;
}