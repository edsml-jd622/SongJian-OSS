'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useState } from 'react';
import type { ScheduleConflicts } from '@/lib/schedule-conflicts';
import { spaceApi } from './use-space-data';

type Result = {state:'ready';data:ScheduleConflicts} | {state:'failed'};
export type ScheduleConflictPreview=Result&{url:string};

export async function checkScheduleConflicts(url:string,signal?:AbortSignal):Promise<ScheduleConflictPreview> {
 try {
  const timeout=AbortSignal.timeout(8000);
  const data=await spaceApi<ScheduleConflicts>(url,{signal:signal?AbortSignal.any([signal,timeout]):timeout});
  return {url,state:'ready',data};
 } catch {
  return {url,state:'failed'};
 }
}

export function useScheduleConflictPreview(url:string) {
 const [stored,setStored]=useState<ScheduleConflictPreview|null>(null);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if (!url) return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   void checkScheduleConflicts(url,controller.signal).then(value=>{
    if (!controller.signal.aborted) setStored(value);
   });
  },180);
  return ()=>{ clearTimeout(timer);controller.abort(); };
 },[url,attempt]);
 return {
  preview:stored?.url===url?stored:null,
  setPreview:setStored,
  retry:()=>{setStored(null);setAttempt(value=>value+1);},
 };
}

export function ScheduleConflictNotice({preview,retry,busy,dayLink}:{
 preview:ScheduleConflictPreview|null;retry:()=>void;busy:boolean;dayLink:string;
}) {
 if (!preview) return <p className="assistant-schedule-conflict" role="status"><LabelI18n text={"正在核对当天日程…"}/></p>;
 if (preview.state==='failed') return <div className="assistant-schedule-conflict">
  <p role="status"><LabelI18n text={"暂时无法核对时间冲突。"}/></p>
  <button type="button" className="secondary" onClick={retry} disabled={busy}><LabelI18n text={"重新核对"}/></button>
 </div>;
 const {rows,count}=preview.data;
 if (!count) return <p className="assistant-schedule-conflict" role="status"><LabelI18n text={"当天未发现时间重叠。"}/></p>;
 return <div className="assistant-schedule-conflict" data-conflicts="true">
  <p role="status">{count} <LabelI18n text={"项时间重叠"}/></p>
  <ul>{rows.map(row=><li key={row.id}><strong>{row.title}</strong><small>{
   row.start ? [row.start,row.end].filter(Boolean).join('–') : '全天'
  }</small></li>)}</ul>
  {count>rows.length&&<a href={dayLink}><LabelI18n text={"查看当天日程"}/></a>}
 </div>;
}
