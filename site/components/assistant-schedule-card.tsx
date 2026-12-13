'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useRef, useState } from 'react';
import type { AssistantScheduleDraft } from '@/lib/assistant-schedule';
import { repeatLabels, scheduleFields, type ScheduleInput } from '@/lib/life-organizer';
import { organizerError, organizerWrite } from './life-organizer-ui';
import { checkScheduleConflicts, ScheduleConflictNotice, useScheduleConflictPreview } from './assistant-schedule-conflicts';
import ScheduleFields, { ScheduleTimingFields } from './schedule-fields';
import '@/app/life-organizer.css';

function timingText(data:ScheduleInput) {
 return [data.date,[data.start,data.end].filter(Boolean).join('–')||'全天'].filter(Boolean).join(' · ');
}

import type { SavedCardProps } from '@/lib/assistant-saved-card';
export default function AssistantScheduleCard({draft,initial,onReceipt}:{draft:AssistantScheduleDraft}&SavedCardProps) {
 const [data,setData]=useState(initial?.timing??draft.data);
 const [phase,setPhase]=useState<'draft'|'saving'|'saved'|'undoing'|'restored'|'canceled'>(initial?(initial.restored?'restored':'saved'):'draft');
 const [error,setError]=useState('');
 const write=useRef<{data:string;id:string}|null>(initial?.writeId?{data:JSON.stringify(data),id:initial.writeId}:null);
 const undoId=useRef(initial?.undoId??crypto.randomUUID());
 const lock=useRef(false);
 const status=useRef<HTMLParagraphElement>(null);
 const valid=scheduleFields.safeParse(data);
 const dateInRange=!data.date || data.date>='1001-01-01' && data.date<='9998-12-31';
 const before=draft.before;
 const sameTiming=!!before&&before.date===data.date&&before.start===data.start&&before.end===data.end;
 const canSave=valid.success&&dateInRange&&!sameTiming;
 const task=data.kind==='task';
 const reviewing=phase==='draft'||phase==='saving';
 const conflictUrl=reviewing&&!task&&valid.success&&dateInRange
  ? '/api/life-organizer/schedule/conflicts?'+new URLSearchParams({
   date:data.date,start:data.start,end:data.end,exclude:draft.id,
  }) : '';
 const {preview,setPreview,retry}=useScheduleConflictPreview(conflictUrl);
 const allowConfirmation=canSave&&(!conflictUrl||!!preview);
 const uncertain=preview?.state==='failed';
 const hasConflicts=preview?.state==='ready'&&preview.data.count>0;
 const heading=before?'日程改期草稿':task?'待办草稿':'日程草稿';
 const href='/space?'+new URLSearchParams({
  section:'schedule',event:draft.id,...(task?{scheduleTab:'tasks'}:{date:phase==='restored'&&before?before.date:data.date}),
 });

 async function save() {
  if (phase!=='draft'||lock.current||!valid.success||!allowConfirmation) return;
  const serialized=JSON.stringify(valid.data);
  if (write.current?.data!==serialized) write.current={data:serialized,id:crypto.randomUUID()};
  lock.current=true;setError('');setPhase('saving');
  status.current?.focus({preventScroll:true});
  try {
   if (conflictUrl) {
    const latest=await checkScheduleConflicts(conflictUrl);
    setPreview(latest);
    if (preview?.state!==latest.state || latest.state==='ready' &&
        (preview?.state!=='ready'||preview.data.signature!==latest.data.signature)) {
     setError('核对结果已变化，请查看最新提示后再确认。');
     setPhase('draft');
     return;
    }
   }
   const common={id:draft.id,writeId:write.current.id};
   const {date,start,end}=valid.data;
   await organizerWrite('schedule',before
    ? {...common,action:'reschedule',revision:draft.revision,timing:{date,start,end}}
    : {...common,action:'save',revision:null,data:valid.data});
   if(before)onReceipt?.({restored:false,writeId:common.writeId,undoId:undoId.current,timing:valid.data});
   setPhase('saved');
   window.dispatchEvent(new Event('songjian-schedule-updated'));
  } catch (cause) {
   if (before) window.dispatchEvent(new Event('songjian-schedule-updated'));
   setError(organizerError(cause));setPhase('draft');
  } finally { lock.current=false; }
 }

 async function undo(){
  if(!before||phase!=='saved'||lock.current||!write.current)return;
  lock.current=true;setPhase('undoing');setError('');status.current?.focus({preventScroll:true});
  try{
   const {date,start,end}=before;
   await organizerWrite('schedule',{action:'reschedule',id:draft.id,revision:draft.revision+1,expectedWriteId:write.current.id,
    writeId:undoId.current,timing:{date,start,end}});
   onReceipt?.({restored:true,writeId:write.current.id,undoId:undoId.current,timing:data});
   setPhase('restored');
   window.dispatchEvent(new Event('songjian-schedule-updated'));
  }catch(cause){setError(organizerError(cause));setPhase('saved');}
  finally{lock.current=false;}
 }

 function change(fields:Partial<ScheduleInput>) {
  setData(previous=>({...previous,...fields}));
  setError('');
 }
 return <section className="assistant-goals assistant-schedule-card" aria-label={heading}>
  <h3>{heading}</h3>
  <strong>{data.title}</strong>
  {reviewing && <>
   {before ? <>
    <dl>
     <div><dt><LabelI18n text={"原安排"}/></dt><dd>{timingText(before)}</dd></div>
     <div><dt><LabelI18n text={"改期后"}/></dt><dd>{timingText(data)}</dd></div>
    </dl>
    <small>{draft.timeZone}</small>
   </> : <p>{[data.date || (task?'无日期':'请选择日期'),!task && (data.start ? [data.start,data.end].filter(Boolean).join('–') : data.end ? '请补选开始时间' : '全天'),
    !task && draft.timeZone,data.repeat!=='none'&&repeatLabels[data.repeat],data.place].filter(Boolean).join(' · ')}</p>}
   <details>
    <summary><LabelI18n text={"编辑明细"}/></summary>
    <fieldset className="organizer-fields" disabled={phase==='saving'}>
     {before
      ? <ScheduleTimingFields data={data} change={change}/>
      : <ScheduleFields data={data} change={change}/>}
    </fieldset>
   </details>
   {conflictUrl && <>
    <ScheduleConflictNotice preview={preview} retry={retry} busy={phase==='saving'}
     dayLink={'/space?section=schedule&date='+encodeURIComponent(data.date)}/>
    {data.repeat!=='none'&&<small><LabelI18n text={"已选重复安排，仅核对首次日期。"}/></small>}
   </>}
  </>}
  <p ref={status} role="status" tabIndex={-1} className={phase==='draft'&&canSave?'assistant-sr-only':undefined}>
   {phase==='undoing'?'正在撤回…':phase==='restored'?<><LabelI18n text={"已撤回改期。"}/> <a href={href}><LabelI18n text={"打开日程"}/></a></>:phase==='saved' ? <><LabelI18n text={"已保存。"}/> <a href={href}><LabelI18n text={"打开"}/>{task?<LabelI18n text={"待办"}/>:<LabelI18n text={"日程"}/>}</a></>
    : phase==='canceled' ? <LabelI18n text={"已取消草稿。"}/>
     : phase==='saving' ? <LabelI18n text={"正在保存…"}/>
      : canSave ? '等待确认。' : sameTiming ? '修改日期或时间后即可确认。' : '请编辑明细，核对标题、日期和时间。'}
  </p>
  {error && <p role="alert" className="assistant-error">{error}</p>}
  {before&&(phase==='saved'||phase==='undoing')&&<div className="assistant-goal-actions"><button type="button" disabled={phase==='undoing'} onClick={()=>void undo()}><LabelI18n text={"撤回修改"}/></button></div>}
  {reviewing && <div className="assistant-goal-actions">
   <button type="button" disabled={phase==='saving'} onClick={()=>{setPhase('canceled');setError('');status.current?.focus({preventScroll:true});}}><LabelI18n text={"取消草稿"}/></button>
   <button type="button" className="assistant-goal-primary" disabled={phase==='saving'||!allowConfirmation}
    onClick={()=>void save()}>{hasConflicts?'仍然保存':uncertain?'未核对，仍保存':before?'确认改期':task?'确认保存待办':'确认保存日程'}</button>
  </div>}
 </section>;
}
