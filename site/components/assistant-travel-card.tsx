'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { SavedTransitDetails } from './travel-transit-details';

import { useEffect, useRef, useState } from 'react';
import type { AssistantQuestion, AssistantResult } from '@/lib/private-assistant';
import type { TravelDraft } from '@/lib/travel-ai';
import { planKinds, planTimeNotes, readPlanProposal, type PlanProposal, type PlanStop, type SavedPlan } from '@/lib/travel-plan';
import TravelExportButton from './travel-export-button';
import { travelViewLink } from '@/lib/travel';
import type { TravelEditReview } from '@/lib/travel-edit-review';
import { travelSchedulePath, type TravelScheduleRow } from '@/lib/travel-schedule';
import TravelSchedule from './travel-schedule';
import { spaceApi } from './use-space-data';

const path = '/api/travel/plans';
const post = (body: unknown) => ({ method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });
export type TravelDayReview = { context: NonNullable<AssistantQuestion['travel']>; answer: string };

export function TravelDraftCard({ draft, onSaved }: { draft: TravelDraft; onSaved: (plan: SavedPlan) => void }) {
 const { id, plan } = draft;
 const [saved, setSaved] = useState<SavedPlan | null>(null);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const active = useRef(false);
 const [calendar,setCalendar]=useState<TravelScheduleRow[]|null>(null);
 const [calendarError,setCalendarError]=useState('');
 const [recheck,setRecheck]=useState(0);
 const reviewed=!!plan.calendarReviewed;
 useEffect(()=>{
  if(!reviewed||saved)return;
  const controller=new AbortController();
  setCalendar(null);setCalendarError('');
  void spaceApi<TravelScheduleRow[]>(travelSchedulePath(id,draft.revision,true),{signal:controller.signal})
   .then(rows=>{if(!controller.signal.aborted)setCalendar(rows);})
   .catch(cause=>{if(!controller.signal.aborted)setCalendarError(cause.message);});
  return ()=>controller.abort();
 },[reviewed,saved,id,draft.revision,recheck]);
 const conflicts=new Map(calendar?.filter(row=>row.conflicts.length).map(row=>[row.stopId,row.conflicts]));
 useEffect(() => {
  const controller = new AbortController();
  function refresh() {
   void spaceApi<SavedPlan>(path + '?id=' + id, { signal: controller.signal })
    .then(result => { if (!controller.signal.aborted) { setSaved(result); onSaved(result); } }).catch(() => {});
  }
  function updated(event: Event) { if ((event as CustomEvent<string>).detail === id) refresh(); }
  refresh();
  window.addEventListener('songjian-travel-updated', updated);
  return () => { controller.abort(); window.removeEventListener('songjian-travel-updated', updated); };
 }, [id, onSaved]);
 async function save() {
  if (active.current) return;
  active.current = true; setBusy(true); setError('');
  try {
   const result = await spaceApi<{ revision: number }>(path, post({ id, writeId: id, revision: null, draftRevision: draft.revision, plan }));
   const savedPlan = { ...plan, id, revision: result.revision };
   setSaved(savedPlan);
   onSaved(savedPlan);
   window.dispatchEvent(new CustomEvent('songjian-travel-updated', { detail: id }));
  } catch (cause) { setError((cause as Error).message); }
  finally { active.current = false; setBusy(false); }
 }
 return <ControlI18n as="section" className="assistant-travel-card" aria-label="多日行程草稿">
  <h3>{plan.title}</h3>
  <small>{plan.days.length} <LabelI18n text={"天 ·"}/> {plan.days.reduce((total, day) => total + day.stops.length, 0)} <LabelI18n text={"项安排"}/></small>
  {plan.calendarReviewed&&<div className="assistant-travel-calendar">
   <p><LabelI18n text={"已核对行程日期内的日程"}/>{plan.calendarReviewed.locked?' · 保留 '+plan.calendarReviewed.locked+' 项已锁定安排':''}</p>
   {(plan.calendarReviewed.moved>0||plan.calendarReviewed.pending>0)&&<small>
    {[plan.calendarReviewed.moved>0&&'已调整 '+plan.calendarReviewed.moved+' 项建议时段',
     plan.calendarReviewed.pending>0&&plan.calendarReviewed.pending+' 项时间待核实'].filter(Boolean).join(' · ')}
   </small>}
   {!saved&&!calendar&&!calendarError&&<small role="status"><LabelI18n text={"正在重新核对时间冲突…"}/></small>}
   {!saved&&calendarError&&<p className="assistant-error" role="alert">{calendarError}
    <button type="button" onClick={()=>setRecheck(value=>value+1)}><LabelI18n text={"重新核对"}/></button></p>}
   {!saved&&calendar&&<small role="status">{conflicts.size?'仍有 '+conflicts.size+' 项时间重叠，已标在当天安排下。':'有时间的安排未发现日程重叠。'}</small>}
  </div>}
  <div className="assistant-trip-days">{plan.days.map((day, index) => <details key={day.id} open={index === 0 ? true : undefined}>
   <summary><LabelI18n text={"第"}/> {index + 1} <LabelI18n text={"天"}/>{day.date ? ' · ' + day.date : ''} · {day.title}</summary>
   {day.stay && <p><LabelI18n text={"住宿 ·"}/> {day.stay}</p>}
   {day.note && <p>{day.note}</p>}
   <ol>{day.stops.map(stop => <li key={stop.id}><strong>{[stop.start, planKinds[stop.kind], stop.title].filter(Boolean).join(' · ')}</strong>
    {stop.kind === 'transport' && <SavedTransitDetails stop={stop} date={day.date}/>}
    {stop.locked&&<small><LabelI18n text={"已锁定"}/></small>}
    {stop.timeNeedsReview&&<small><LabelI18n text={"时间待确认"}/></small>}
    {!!conflicts.get(stop.id)?.length&&<small className="assistant-travel-conflict"><LabelI18n text={"日程重叠 ·"}/> {conflicts.get(stop.id)?.join('、')}</small>}
    {stop.arriveBy && <small><LabelI18n text={"最晚到达"}/> {stop.arriveBy}</small>}
    {stop.address && <small>{stop.address}</small>}{stop.note && <p>{stop.note}</p>}</li>)}</ol>
   {planTimeNotes(day).map(note => <small key={note}>{note}</small>)}
  </details>)}</div>
  {plan.budget && <details><summary><LabelI18n text={"预算"}/></summary><p>{plan.budget}</p></details>}
  {plan.reminders && <details><summary><LabelI18n text={"行前提醒"}/></summary><p>{plan.reminders}</p></details>}
  {error && <p className="assistant-error" role="alert">{error}</p>}
  {saved && <p role="status"><LabelI18n text={"已保存到旅行计划"}/></p>}
  <div className="assistant-goal-actions">
   {!saved ? <>
    <a href={travelViewLink({ travelTab: 'plan', travelDraft: id })}><LabelI18n text={"在旅行里核对与编辑"}/></a>
    <TravelExportButton plan={plan}/>
    <button type="button" className="assistant-goal-primary" disabled={busy || reviewed && !calendar} onClick={() => void save()}>{busy ? '保存中…' : '确认保存行程'}</button>
   </> : <>
    <a href={travelViewLink({ trip: id })}><LabelI18n text={"打开行程编辑与核对"}/></a>
    <TravelExportButton plan={saved} trip={saved.id}/>
    <TravelSchedule trip={id} revision={saved.revision}/>
   </>}
  </div>
 </ControlI18n>;
}

export function TripActionsCard({ plan }: { plan: SavedPlan }) {
 return <ControlI18n as="section" className="assistant-travel-card" aria-label="行程操作">
  <h3>{plan.title}</h3>
  <div className="assistant-goal-actions">
   <TravelExportButton plan={plan} trip={plan.id}/>
   <TravelSchedule trip={plan.id} revision={plan.revision}/>
   <a href={travelViewLink({ trip: plan.id })}><LabelI18n text={"打开行程"}/></a>
  </div>
 </ControlI18n>;
}

export function TravelDayCard({ review, id, onSaved }: { review: TravelDayReview; id: string; onSaved: () => void }) {
 const { tripId, dayId, revision, draft } = review.context;
 const answer = review.answer;
 const [proposal, setProposal] = useState<PlanProposal | null>(null);
 const [prior, setPrior] = useState<Record<string, PlanStop>>({});
 const [selected, setSelected] = useState<number[]>([]);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);
 const [savedRevision, setSavedRevision] = useState<number | null>(null);
 const [inspection, setInspection] = useState<{ key: string; result?: TravelEditReview; error?: string }>();
 const [recheck, setRecheck] = useState(0);
 const [sync, setSync] = useState<{key:string;indices:number[]}>();
 const [synced, setSynced] = useState(0);
 const saved = savedRevision !== null;
 const changes = proposal?.changes.filter((_, index) => selected.includes(index)) ?? [];
 const payload = changes.length ? JSON.stringify({ tripId, dayId, revision, draft, writeId: id, changes }) : '';
 const checked = inspection?.key === payload ? inspection : undefined;
 const selectedCalendar = sync?.key === payload ? sync.indices : [];
 const writing = useRef(false);
 useEffect(() => {
  const controller = new AbortController();
  const signal = controller.signal;
  const load = draft ? spaceApi<AssistantResult>('/api/private-assistant?id=' + tripId, { signal }).then(result =>
   result.state === 'done' && result.travelDraft ? { ...result.travelDraft.plan, revision: result.travelDraft.revision } : null)
   : spaceApi<SavedPlan>(path + '?id=' + tripId, { signal });
  void load.then(plan => {
   if (controller.signal.aborted) return;
   const day = plan?.days.find(row => row.id === dayId);
   if (!plan || plan.revision !== revision || !day) throw Error('行程已更新，请重新生成修改草稿。');
   const value = readPlanProposal(answer, day);
   setProposal(value);
   setPrior(Object.fromEntries(day.stops.map(stop => [stop.id, stop])));
   setSelected(value.changes.flatMap((change, index) => change.action === 'remove' ? [] : [index]));
  }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error && !/json|syntax|zod/i.test(error.message)
   ? error.message : '这次没有生成可用的修改草稿，请重试。'); });
  return () => controller.abort();
 }, [answer, tripId, dayId, revision, draft]);

 useEffect(() => {
  if (!payload || saved) return;
  const controller = new AbortController();
  const signal = controller.signal;
  void spaceApi<TravelEditReview>(path + '/edit', {
   ...post({ ...JSON.parse(payload), review: true }), signal,
  }).then(result => {
   if (!signal.aborted) setInspection({ key: payload, result });
  }).catch(cause => {
   if (!signal.aborted) setInspection({ key: payload, error: (cause as Error).message });
  });
  return () => controller.abort();
 }, [payload, recheck, saved]);

 function inspectAgain() {
  setError('');
  setInspection(undefined);
  setRecheck(value => value + 1);
 }

 async function apply() {
  if (!checked?.result || !selected.length || writing.current) return;
  if (document.querySelector<HTMLElement>('.travel-planner[data-travel-dirty="true"]')?.dataset.travelId === tripId) {
   setError('请先保存旅行页面里的修改。'); return;
  }
  writing.current = true; setBusy(true); setError('');
  try {
   const receipt = await spaceApi<{ revision: number; synced?:number }>(path + '/edit', post({
    ...JSON.parse(payload), expected: checked.result.signature, ...(!draft&&selectedCalendar.length?{sync:selectedCalendar}:{}),
   }));
   setSavedRevision(receipt.revision);
   setSynced(receipt.synced??0);
   if(receipt.synced)window.dispatchEvent(new Event('songjian-schedule-updated'));
   if(!draft)window.dispatchEvent(new Event('songjian-assistant-workflow-updated'));
   onSaved();
   window.dispatchEvent(new CustomEvent(draft ? 'songjian-travel-draft-updated' : 'songjian-travel-updated', { detail: tripId }));
  } catch (error) { setError((error as Error).message); }
  finally { writing.current = false; setBusy(false); }
 }

 return <ControlI18n as="section" className="assistant-travel-card" aria-label="单日行程修改草稿">
  {error && <p className="assistant-error" role="alert">{error}</p>}
  {!error && !proposal && <p role="status"><LabelI18n text={"正在核对行程版本…"}/></p>}
  {proposal && <><h3><LabelI18n text={"单日修改草稿"}/></h3><p>{proposal.summary}</p></>}
  {!saved && proposal?.changes.map((change, index) => <label className="assistant-travel-change" key={index}>
   <input type="checkbox" disabled={busy} checked={selected.includes(index)} onChange={event =>
    setSelected(items => event.target.checked ? [...items,index] : items.filter(item => item !== index))}/>
   <span>{change.action === 'add' ? <LabelI18n text={"新增"}/> : change.action === 'edit' ? '修改' : <LabelI18n text={"删除"}/>} · {change.id ? prior[change.id]?.title : change.title}
    {change.action !== 'remove' && (
     [['title','标题'],['start','开始'],['end','结束'],['arriveBy','最晚到达'],['address','地点'],['note','备注'],['kind','类型']] as const
    ).map(([key,label]) => {
     if (change[key] === undefined) return null;
     const before = change.id ? prior[change.id]?.[key] : undefined;
     const after = change[key];
     const name = (value: string | undefined) => key === 'kind' && value ? planKinds[value as PlanStop['kind']] : value || '未填';
     return <small key={key}>{label} · {change.id ? name(before) + ' → ' : ''}{name(after)}</small>;
    })}
   </span>
  </label>)}
  {!saved && !!changes.length && <div className="assistant-travel-calendar">
   {!checked && <p role="status"><LabelI18n text={"正在核对选中的修改和日程…"}/></p>}
   {checked?.error && <p role="alert">{checked.error} <button type="button" onClick={inspectAgain}><LabelI18n text={"重新核对"}/></button></p>}
   {checked?.result && <>
    <small>{[checked.result.date, checked.result.dayTitle].filter(Boolean).join(' · ')}</small>
    {checked.result.warnings.length
     ? <ul>{checked.result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
     : <p role="status"><LabelI18n text={"选中的修改未发现新的时间重叠。"}/></p>}
    {!!checked.result.calendar?.length&&<>
     <p><LabelI18n text={"同步到日程"}/></p>
     {checked.result.calendar.map(option=><label key={option.index} className="assistant-travel-change">
      <input type="checkbox" checked={selectedCalendar.includes(option.index)} disabled={busy} onChange={event=>
       setSync({key:payload,indices:event.target.checked?[...selectedCalendar,option.index]:selectedCalendar.filter(value=>value!==option.index)})}/>
      <span>{option.previous?'更新日程':<LabelI18n text={"新增日程"}/>} · {option.title}
       <small>{option.previous&&[option.previous.title,option.previous.date,option.previous.start,option.previous.end].filter(Boolean).join(' ')+' → '}
        {[option.date,option.start,option.end&&'– '+option.end].filter(Boolean).join(' ')}</small>
      </span>
     </label>)}
    </>}
   </>}
   {error && checked?.result && <button type="button" onClick={inspectAgain}><LabelI18n text={"重新核对"}/></button>}
  </div>}
  {saved ? <>
   <p role="status">{draft ? '已更新同一份行程草稿。' : '已保存所选修改。'} <a href={travelViewLink(draft ? { travelDraft: tripId, travelTab: 'plan', day: dayId } : { trip: tripId, day: dayId })}>{draft ? '打开草稿' : <LabelI18n text={"打开行程"}/>}</a></p>
   {synced>0&&<p role="status"><LabelI18n text={"已同步"}/> {synced} <LabelI18n text={"项到日程。"}/> <a href="/space?section=schedule"><LabelI18n text={"查看日程"}/></a></p>}
   {!draft && !synced && savedRevision !== null && <TravelSchedule trip={tripId} revision={savedRevision}/>}
  </>
   : !!proposal?.changes.length && <div className="assistant-goal-actions"><button type="button" className="assistant-goal-primary" disabled={busy || !selected.length || !checked?.result || !!error} onClick={() => void apply()}>{draft ? '更新草稿 · ' + selected.length + ' 项' : '确认保存 ' + selected.length + ' 项修改'}</button></div>}
 </ControlI18n>;
}
