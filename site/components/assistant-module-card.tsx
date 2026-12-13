'use client';
import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import { moduleInfo, moduleReview, type ModuleDraft } from '@/lib/assistant-module-actions';
import { SpaceApiError, spaceApi } from './use-space-data';
import DailyShareCard from './daily-share-card';

import type { SavedCardProps } from '@/lib/assistant-saved-card';

export default function AssistantModuleCard({ draft, scope, initial, onReceipt }: { draft: ModuleDraft; scope: string } & SavedCardProps) {
 const info = moduleInfo[draft.action.kind];
 const removing = draft.action.kind==='siteRemove';
 const sharing = draft.action.kind==='dailyShare';
 const publishing = draft.action.kind==='albumVisibility' && draft.action.published;
 const event = draft.recordEditTarget?.event ?? info.event;
 const heading = info.label + (info.label.endsWith('草稿') ? '' : '草稿');
 const reviewRows = draft.recordEditTarget?.rows ?? moduleReview(draft.action);
 const [location, setLocation] = useState(initial?.moduleReceipt?.location);
 const [sharePath,setSharePath] = useState<string>();
 const [canUndo,setCanUndo] = useState(!!initial?.moduleReceipt?.undo);
 const [restored,setRestored] = useState(!!initial?.restored);
 const [asking,setAsking]=useState(!!draft.requestedSubscription&&!initial);
 const [cancelled, setCancelled] = useState(false);
 const [pending, setPending] = useState(false);
 const [error, setError] = useState('');
 const [deadline,setDeadline]=useState(initial?.moduleReceipt?.expiresAt);
 const [expired,setExpired]=useState(()=>deadline!==undefined&&Date.now()>=deadline);
 const writing = useRef(false);
 useEffect(()=>{
  if(!canUndo||restored)return;
  if(deadline===undefined){
   const controller=new AbortController();
   spaceApi<{expiresAt:number}>('/api/private-assistant/module-actions',{
    method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json','X-Private-Space':scope},
    body:JSON.stringify({id:draft.id,action:'deadline'}),
   }).then(result=>{if(!controller.signal.aborted)setDeadline(result.expiresAt);}).catch(cause=>{
    if(!controller.signal.aborted&&cause instanceof SpaceApiError&&cause.code==='draft_expired')setDeadline(0);
   });
   return ()=>controller.abort();
  }
  let timer:ReturnType<typeof setTimeout>;
  function check(){
   clearTimeout(timer);
   const left=deadline!-Date.now();
   setExpired(left<=0);
   if(left>0)timer=setTimeout(check,Math.min(left,2147483647));
  }
  check();
  document.addEventListener('visibilitychange',check);
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',check);};
 },[scope,draft.id,canUndo,restored,deadline]);
 const confirmation = useRef<HTMLParagraphElement>(null);
 useEffect(() => {
  if (location || cancelled || restored) confirmation.current?.focus({ preventScroll: true });
 }, [location, cancelled, restored]);

 async function save(undo = false) {
  if (writing.current || cancelled || (undo ? !canUndo : !!location)) return;
  if(undo&&(expired||(deadline!==undefined&&Date.now()>=deadline))){setExpired(true);return;}
  writing.current = true;
  setPending(true);
  setError('');
  try {
   const receipt = await spaceApi<{location:string;undo?:boolean;restored?:boolean;expiresAt?:number;sharePath?:string}>('/api/private-assistant/module-actions', {
    method: 'POST',
    headers: { 'Content-Type':'application/json', 'X-Private-Space':scope },
    body: JSON.stringify({ id:draft.id,...(undo?{action:'undo'}:{}) }),
   });
   if (undo) {
    setRestored(true);
    setCanUndo(false);
   } else {
    setDeadline(receipt.expiresAt);
    setLocation(receipt.location);
    setCanUndo(!!receipt.undo);
    setRestored(!!receipt.restored);
    setSharePath(receipt.sharePath);
   }
   if (undo || receipt.undo || receipt.restored || draft.action.kind==='workoutAdd') {
    onReceipt?.({restored:undo||!!receipt.restored,moduleReceipt:{location:receipt.location??location??info.location,undo:!undo&&!!receipt.undo,expiresAt:receipt.expiresAt??deadline}});
   }
   if (event) window.dispatchEvent(new Event(event));
  } catch (cause) {
   if(undo&&cause instanceof SpaceApiError&&cause.code==='draft_expired'){
    setDeadline(0);setExpired(true);
    onReceipt?.({restored:false,moduleReceipt:{location:location??info.location,undo:true,expiresAt:0}});
    return;
   }
   setError(cause instanceof Error ? cause.message : '无法保存，请重试。');
  } finally {
   setPending(false);
   writing.current = false;
  }
 }

 return <section className="assistant-goals assistant-health-card assistant-module-card" aria-label={heading}>
  <h3>{heading}</h3>
  {cancelled && <p ref={confirmation} tabIndex={-1} role="status"><LabelI18n text={"已取消草稿。"}/></p>}
  {location && <p ref={confirmation} tabIndex={-1} role="status">{restored?(removing?'已恢复记录。':'已撤回修改。'):canUndo&&expired?'撤回已过期。':removing?'已删除。':sharing?'已创建分享。':<LabelI18n text={"已保存。"}/>}{' '}
   <a href={sharePath??location}>{sharePath?'打开分享链接':removing||expired?<LabelI18n text={"查看记录"}/>:'查看'+info.label}</a></p>}
  {location && canUndo && !expired && <div className="assistant-goal-actions"><button type="button" disabled={pending} onClick={()=>void save(true)}>{removing?'撤回删除':<LabelI18n text={"撤回修改"}/>}</button></div>}
  {error && <p role="alert" className="form-error">{error}</p>}
  {!cancelled && !location && asking && <div className="assistant-goal-actions">
   <button type="button" className="assistant-goal-primary" onClick={()=>setAsking(false)}><LabelI18n text={"是"}/></button>
   <button type="button" onClick={()=>setCancelled(true)}><LabelI18n text={"否"}/></button>
  </div>}
  {!cancelled && !location && !asking && <>
   <dl>{draft.foodTarget?.previous && <div><dt>{draft.action.kind==='foodUnit'?'原换算':'原营养（同一基准）'}</dt><dd>{draft.foodTarget.previous}</dd></div>}{draft.target?.description && <div><dt>{draft.action.kind==='subscriptionState'?'原状态':<LabelI18n text={"记录日期"}/>}</dt><dd>{draft.target.description}</dd></div>}{reviewRows.filter(([, value]) => !!value).map(([label, value],index) => <div key={index}>
    <dt>{label}</dt><dd>{value}</dd>
   </div>)}</dl>
   {draft.recordEditTarget?.sharePreview&&<div className="share-preview"><DailyShareCard snapshot={draft.recordEditTarget.sharePreview}/></div>}
   <div className="assistant-goal-actions">
    <button type="button" disabled={pending} onClick={() => setCancelled(true)}><LabelI18n text={"取消草稿"}/></button>
    <button type="button" className="assistant-goal-primary" disabled={pending} onClick={() => void save()}>{pending?<LabelI18n text={"正在处理…"}/>:removing?<LabelI18n text={"确认删除"}/>:sharing?'创建分享链接':publishing?'确认公开':draft.action.kind==='shareRevoke'?<LabelI18n text={"确认撤销"}/>:'确认保存'}</button>
   </div>
  </>}
 </section>;
}
