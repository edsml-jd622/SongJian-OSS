'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {useEffect,useRef,useState} from 'react';

type Pending={id:string,expires_at:number};
type List={available:number,pending:Pending[]};
async function request<T=List>(data?:object):Promise<T>{
 const response=await fetch('/auth/invitations',data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
 const result=await response.json() as T & {error?:string};
 if(!response.ok) throw Error(result.error||'请重新登录后再试。');
 return result;
}

export default function Invitations({onClose}:{onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [list,setList]=useState<List>(),[issued,setIssued]=useState<{code:string,id:string}>(),[copied,setCopied]=useState(false);
 async function update(data?:{create:true}|{revoke:string}){
  setBusy(true);setError('');
  try{
   if(data){
    const result=await request<{code:string,id:string}>(data);
    if('create' in data){setIssued(result);setCopied(false)}
    else if(data.revoke===issued?.id) setIssued(undefined);
   }
   setList(await request());
  }catch(e){setError(e instanceof Error?e.message:'请求失败，请重试。')}
  finally{setBusy(false)}
 }
 useEffect(()=>{dialog.current?.showModal();void update()},[]);
 return <dialog ref={dialog} className="space-nav-settings invite-dialog" aria-labelledby="invite-title" onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
  <form onSubmit={e=>{e.preventDefault();if(!busy&&list?.available)void update({create:true})}}>
   <header><h2 id="invite-title"><LabelI18n text={"私人空间邀请码"}/></h2></header>
   <div className="space-nav-settings-body">
    {error&&<div role="alert">{error} <button type="button" disabled={busy} onClick={()=>void update()}><LabelI18n text={"刷新"}/></button></div>}
    {issued&&<fieldset><legend><LabelI18n text={"已生成 · 仅显示一次"}/></legend>
     <div><LabelI18n text={"编号"}/> {issued.id.slice(0,8)}</div>
     <ControlI18n as="input" aria-label="新邀请码" readOnly value={issued.code} onFocus={e=>e.target.select()}/>
     <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(issued.code);setCopied(true)}catch{setError('请选中邀请码手动复制。')}}}>{copied?<LabelI18n text={"已复制"}/>:<LabelI18n text={"复制邀请码"}/>}</button>
    </fieldset>}
    {list&&list.available>0&&<fieldset><legend><LabelI18n text={"邀请新用户"}/></legend>
     <p><LabelI18n text={"不绑定邮箱，7 天内有效，首次注册后失效。剩余"}/> {list.available} <LabelI18n text={"个名额。"}/></p>
     <button type="submit" disabled={busy}><LabelI18n text={"生成邀请码"}/></button>
    </fieldset>}
    {list&&!list.available&&<div><LabelI18n text={"没有剩余名额。"}/></div>}
    {list&&list.pending.length>0&&<fieldset><legend><LabelI18n text={"待注册"}/></legend>
     {list.pending.map(item=><div className="invite-row" key={item.id}><span><LabelI18n text={"编号"}/> {item.id.slice(0,8)}<br/><small>{new Date(item.expires_at).toLocaleDateString('zh-CN')} <LabelI18n text={"到期"}/></small></span>
      <button type="button" disabled={busy} onClick={()=>void update({revoke:item.id})}><LabelI18n text={"撤销"}/></button></div>)}
    </fieldset>}
   </div>
   <footer><button type="button" disabled={busy} onClick={onClose}>{busy?<LabelI18n text={"处理中…"}/>:<LabelI18n text={"关闭"}/>}</button></footer>
  </form>
 </dialog>
}
