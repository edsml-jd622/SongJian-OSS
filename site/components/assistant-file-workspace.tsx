'use client';
import { useEffect, useRef, useState } from 'react';

// Original bytes stay in the sending tab. Only the corresponding private-space
// document may adopt them, after the user selects the destination control.
type FileOffer = { scope:string; files:File[]; token:string };
type WorkspaceWindow = Window & { assistantFileOffer?: FileOffer };

export function AssistantFileWorkspace({href,scope,files,title}:{href:string;scope:string;files:File[];title:string}) {
 const frame=useRef<HTMLIFrameElement>(null);
 const [open,setOpen]=useState(false),[started,setStarted]=useState(false);
 const [token]=useState(()=>crypto.randomUUID());
 const url=new URL(href,window.location.origin);
 url.searchParams.set('assistantWorkspace',token);
 return <section aria-label={title}>
  <button type="button" className="secondary" aria-expanded={open} onClick={()=>{setStarted(true);setOpen(!open);}}>{open?'收起操作面板':title}</button>
  {started&&<iframe ref={frame} title={title} src={url.pathname+url.search} style={{display:open?'block':'none',width:'100%',height:'min(66dvh,620px)',border:0}} onLoad={()=>{
   const child=frame.current?.contentWindow as WorkspaceWindow|null;
   if(!child)return;
   const deliver=()=>{
    try {
    if(child.location.origin!==location.origin||child.location.pathname!=='/space'||new URL(child.location.href).searchParams.get('assistantWorkspace')!==token)return;
    if(child.document.querySelector<HTMLElement>('[data-assistant-file-scope]')?.dataset.assistantFileScope!==scope)return;
    child.assistantFileOffer={scope,files,token};
    child.dispatchEvent(new Event('songjian-file-offer'));
    }catch { /* A navigation outside the workspace ends the handoff. */ }
   };
   try {child.addEventListener('songjian-workspace-ready',deliver,{once:true});deliver();}catch { /* Only same-origin workspaces receive files. */ }
  }}/>}
 </section>;
}

function accepts(input:HTMLInputElement,file:File) {
 const mime=file.type.toLowerCase(),name=file.name.toLowerCase();
 return !input.accept||input.accept.toLowerCase().split(',').some(value=>{
  const rule=value.trim();
  if(rule.startsWith('.'))return name.endsWith(rule);
  return rule.endsWith('/*')?mime.startsWith(rule.slice(0,-1)):mime===rule;
 });
}
export function useWorkspaceFiles(scope:string) {
 useEffect(()=>{
  const child=window as WorkspaceWindow;
  const token=new URL(location.href).searchParams.get('assistantWorkspace');
  if(!token||window.parent===window)return;
  const offer=()=>child.assistantFileOffer?.scope===scope&&child.assistantFileOffer.token===token?child.assistantFileOffer:null;
  const adopt=(input:HTMLInputElement)=>{
   const files=offer()?.files;
   if(!files?.length||input.disabled||(!input.multiple&&files.length!==1)||files.some(file=>!accepts(input,file)))return false;
   const transfer=new DataTransfer();
   files.forEach(file=>transfer.items.add(file));
   input.files=transfer.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
   return true;
  };
  let imported=false;
  const checkImport=()=>{
   if(imported)return;
   const input=document.querySelector<HTMLInputElement>('input[data-assistant-import]');
   if(input&&offer()){imported=true;if(!adopt(input))imported=false;}
  };
  const click=(event:MouseEvent)=>{
   const input=event.target;
   if(input instanceof HTMLInputElement&&input.type==='file'&&offer()?.files.length){
    event.preventDefault();
    if(!adopt(input))window.alert('附件数量或格式与所选位置不符，请返回对话调整。');
   }
  };
  document.addEventListener('click',click,true);
  window.addEventListener('songjian-file-offer',checkImport);
  const observer=new MutationObserver(checkImport);
  observer.observe(document.body,{subtree:true,childList:true});checkImport();
  return ()=>{observer.disconnect();window.removeEventListener('songjian-file-offer',checkImport);document.removeEventListener('click',click,true);};
 },[scope]);
}