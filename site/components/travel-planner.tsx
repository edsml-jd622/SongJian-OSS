'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, Footprints, MapPin, Plus, Upload } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { takeAssistantPageAction } from '@/lib/assistant-page-action';
import type { AssistantResult } from '@/lib/private-assistant';
import TravelExportButton from './travel-export-button';
import TravelTicketPreview from './travel-ticket-preview';
import type { PrivateFile } from '@/lib/private-files';
import TravelSchedule from './travel-schedule';
import TravelTransitCheck from './travel-transit-check';
import { SavedTransitDetails } from './travel-transit-details';
import { travelViewLink, type TravelPlace, type TravelVisit } from '@/lib/travel';
import { regionOptions } from '@/lib/travel-geography';
import { newPlanDay, newPlanStop, planKinds, planTimeNotes, travelPlan,
 type Plan, type PlanDay, type PlanPoint, type PlanStop, type PlanSummary, type SavedPlan } from '@/lib/travel-plan';
import { importItinerary, mapLink } from '@/lib/travel-plan-import';
import { spaceApi } from './use-space-data';
import TravelMap from './travel-map';
import TravelAttachments from './travel-attachments';
import TravelFlightCard, { TravelFlightFields } from './travel-flight';
import { flightReference } from '@/lib/travel-flight';
import TravelVisitConfirm, { type ArrivalCandidate } from './travel-visit-confirm';
import type { ModuleNavigationAdd } from './module-navigation';
import '@/app/travel-planner.css';

function TravelReferenceLinks({ sources, title }: { sources: Plan['publicSources']; title: string }) {
 if (!sources?.length) return null;
 return <details className="travel-plan-card travel-plan-notes">
  <summary>{title}</summary>
  <ul>{sources.map(source => <li key={source.url}>
   <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
  </li>)}</ul>
 </details>;
}

type Draft = Plan & { id: string; revision: number | null; draftRevision?: number };
const endpoint = '/api/travel/plans';
const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const errorMessage = (error: unknown) => error instanceof Error ? error.message : '暂时无法完成，请重试。';
const planDraft = (imported?: Plan): Draft => ({
 ...(imported ?? { title: '', budget: '', reminders: '', days: [newPlanDay()] }), id: crypto.randomUUID(), revision: null,
});
function planLink(trip: string | null) {
 const url = new URL(window.location.href);
 if (url.searchParams.get('trip') !== trip) {
  url.searchParams.delete('stop');
  url.searchParams.delete('day');
 }
 url.searchParams.delete('newTrip');
 url.searchParams.delete('travelDraft');
 if (trip) url.searchParams.set('trip', trip);
 else url.searchParams.delete('trip');
 window.history.replaceState(window.history.state, '', url);
}

export default function TravelPlanner({ onDirty, navigation }: {
 onDirty: (dirty: boolean) => void; navigation: (add: ModuleNavigationAdd) => ReactNode;
}) {
 const [list, setList] = useState<PlanSummary[]>([]);
 const [draft, setDraft] = useState<Draft | null>(null);
 const [dayId, setDayId] = useState('');
 const [dirty, setDirty] = useState(false);
 const [editingPlan, setEditingPlan] = useState(false);
 const editOrigin = useRef<Draft | null>(null);
 const [tickets, setTickets] = useState<PrivateFile[]>([]);
 const [editingStop, setEditingStop] = useState(false);
 const hasChanges = dirty || editingStop;
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [showImport, setShowImport] = useState(false);
 useEffect(()=>{if(takeAssistantPageAction('travel-import'))setShowImport(true);},[]);
 const [importYear, setImportYear] = useState(() => new Date().getFullYear());
 const [imported, setImported] = useState<Plan | null>(null);
 const [visits, setVisits] = useState<TravelVisit[] | null>(null);
 const [linkError, setLinkError] = useState('');
 const [linkRetry, setLinkRetry] = useState(0);
 const [confirming, setConfirming] = useState<ArrivalCandidate[] | null>(null);
 const [linkedStop, setLinkedStop] = useState('');
 const openRequest = useRef<AbortController | null>(null);
 const saveId = useRef<{ body: string; id: string } | null>(null);
 const titleInput = useRef<HTMLInputElement>(null);
 const focusNewTitle = useRef(false);
 const day = draft?.days.find(candidate => candidate.id === dayId) ?? draft?.days[0];
 const savedTrip = draft?.revision != null ? draft.id : null;
 const workingId = draft?.draftRevision !== undefined ? draft.id : null;
 const marked = useMemo(() => new Map((visits ?? []).flatMap(row => row.planStopId ? [[row.planStopId, row] as const] : [])), [visits]);
 const pending = useMemo(() => draft?.days.flatMap((row, index) => row.stops.filter(stop => !marked.has(stop.id)).map(stop => ({
  stop, day: row.date, dayLabel: row.date ?? '第 ' + (index + 1) + ' 天',
 }))) ?? [], [draft, marked]);
 const canMark = !!savedTrip && !hasChanges && !busy && visits !== null;

 useEffect(() => {
  const controller = new AbortController();
  void spaceApi<PlanSummary[]>(endpoint, { signal: controller.signal }).then(setList)
   .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
  const params = new URLSearchParams(location.search);
  const linked = params.get('trip');
  const stop = params.get('stop') ?? '';
  const requestedDay = params.get('day') ?? '';
  const chooseDay = (plan: Plan) => (
   plan.days.find(day => day.stops.some(item => item.id === stop)) ?? plan.days.find(day => day.id === requestedDay) ?? plan.days[0]
  ).id;
  if (linked) void spaceApi<SavedPlan>(endpoint + '?id=' + encodeURIComponent(linked), { signal: controller.signal })
   .then(value => { setDraft(value); setDayId(chooseDay(value)); setLinkedStop(stop); })
   .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
  else if (params.has('travelDraft')) {
   const id = params.get('travelDraft')!;
   void spaceApi<AssistantResult>('/api/private-assistant?id=' + encodeURIComponent(id), { signal: controller.signal }).then(result => {
    if (result.state !== 'done' || !result.travelDraft) throw Error('暂时找不到已完成的行程草稿。');
    if (!controller.signal.aborted) {
     setDraft({ ...result.travelDraft.plan, id, revision: null, draftRevision: result.travelDraft.revision }); setDayId(chooseDay(result.travelDraft.plan)); setLinkedStop(stop); setDirty(false);
    }
   }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
  }
  else if (params.has('newTrip')) {
   setDraft(planDraft()); setEditingPlan(true); setDirty(true); planLink(null);
  }
  return () => { controller.abort(); openRequest.current?.abort(); };
 }, []);
 useEffect(() => {
  setVisits(null);
  setLinkError('');
  if (!savedTrip) return;
  const controller = new AbortController();
  void spaceApi<TravelVisit[]>('/api/travel/links?' + new URLSearchParams({ trip: savedTrip }), { signal: controller.signal })
   .then(rows => { if (!controller.signal.aborted) setVisits(rows); })
   .catch(cause => { if (!controller.signal.aborted) setLinkError(errorMessage(cause)); });
  return () => controller.abort();
 }, [savedTrip, linkRetry]);
 useEffect(() => {
  setTickets([]);
  if (!savedTrip) return;
  const controller = new AbortController();
  void spaceApi<PrivateFile[]>('/api/travel/attachments?trip=' + savedTrip, { signal: controller.signal })
   .then(rows => { if (!controller.signal.aborted) setTickets(rows); }).catch(() => {});
  return () => controller.abort();
 }, [savedTrip]);
 useEffect(() => {
  if (linkedStop && day) document.getElementById('travel-stop-' + linkedStop)?.scrollIntoView({ block: 'nearest' });
 }, [linkedStop, day?.id]);
 useEffect(() => {
  if (focusNewTitle.current && titleInput.current) {
   focusNewTitle.current = false;
   titleInput.current.focus();
  }
 }, [draft?.id, editingPlan]);
 useEffect(() => { onDirty(hasChanges); }, [hasChanges, onDirty]);
 useEffect(() => {
  if (!hasChanges) return;
  const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
  window.addEventListener('beforeunload', warn);
  return () => window.removeEventListener('beforeunload', warn);
 }, [hasChanges]);

 useEffect(() => {
  if (!savedTrip || hasChanges || busy || editingPlan) return;
  const controller = new AbortController();
  function updated(event: Event) {
   if ((event as CustomEvent<string>).detail !== savedTrip) return;
   void spaceApi<SavedPlan>(endpoint + '?id=' + savedTrip, { signal: controller.signal }).then(value => {
    if (!controller.signal.aborted) { setDraft(value); setNotice('旅行计划已更新'); }
   }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
  }
  window.addEventListener('songjian-travel-updated', updated);
  return () => { controller.abort(); window.removeEventListener('songjian-travel-updated', updated); };
 }, [savedTrip, hasChanges, busy, editingPlan]);

 useEffect(() => {
  if (!workingId || hasChanges || busy || editingPlan) return;
  const controller = new AbortController();
  function updated(event: Event) {
   if ((event as CustomEvent<string>).detail !== workingId) return;
   void spaceApi<AssistantResult>('/api/private-assistant?id=' + workingId, { signal: controller.signal }).then(result => {
    if (controller.signal.aborted || result.state !== 'done' || !result.travelDraft) return;
    const { plan, revision } = result.travelDraft;
    setDraft(current => current?.id === workingId && current.revision === null && (current.draftRevision ?? 0) <= revision
     ? { ...plan, id: workingId, revision: null, draftRevision: revision } : current);
    setNotice('已更新同一份行程草稿');
   }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
  }
  window.addEventListener('songjian-travel-draft-updated', updated);
  return () => { controller.abort(); window.removeEventListener('songjian-travel-draft-updated', updated); };
 }, [workingId, hasChanges, busy, editingPlan]);

 function maySwitch() { return !busy && (!hasChanges || confirmInterface('这份旅行计划有未保存的修改，确定离开？')); }
 function openDraft(value: Draft, changed = false) {
  if (value.id !== draft?.id) { setVisits(null); setLinkedStop(''); }
  editOrigin.current = null; setEditingPlan(changed);
  setEditingStop(false); setDraft(value); setDayId(value.days[0].id); setDirty(changed); setError(''); setNotice('');
  planLink(value.revision === null ? null : value.id);
 }
 function beginEdit() {
  if (!draft || busy) return;
  editOrigin.current = draft;
  focusNewTitle.current = true;
  setEditingPlan(true);
 }
 function leavePlan() {
  if (!maySwitch()) return;
  const previous = editOrigin.current;
  setEditingPlan(false); setDirty(false); setEditingStop(false); setError(''); setNotice('');
  setDraft(editingPlan ? previous : null);
  if (!editingPlan || !previous) planLink(null);
  editOrigin.current = null;
  requestAnimationFrame(() => document.getElementById('travel-planner-title')?.focus());
 }
 async function openSaved(id: string) {
  if (id === draft?.id || !maySwitch()) return;
  openRequest.current?.abort();
  const controller = new AbortController();
  openRequest.current = controller;
  setError('');
  setBusy(true);
  try {
   openDraft(await spaceApi<SavedPlan>(endpoint + '?id=' + id, { signal: controller.signal }));
   requestAnimationFrame(() => document.getElementById('travel-planner-title')?.focus());
  }
  catch (cause) { if (!controller.signal.aborted) setError(errorMessage(cause)); }
  finally { if (openRequest.current === controller && !controller.signal.aborted) setBusy(false); }
 }
 function change(update: (previous: Draft) => Draft) {
  setDraft(previous => previous && update(previous)); setDirty(true); setNotice('');
 }
 function updateDay(value: PlanDay) {
  change(previous => ({ ...previous, days: previous.days.map(item => item.id === value.id ? value : item) }));
 }
 async function save(onlyDraft = false) {
  if (!draft || busy || editingStop) return;
  const checked = travelPlan.safeParse(draft);
  if (!checked.success) { setError('请补全行程名称和安排标题，并核对日期、网址及时间。每个日期只能使用一次。'); return; }
  const body = { id: draft.id, revision: onlyDraft ? draft.draftRevision : draft.revision, plan: checked.data,
   ...(onlyDraft ? {} : { draftRevision: draft.draftRevision }) };
  const encoded = JSON.stringify(body);
  if (new TextEncoder().encode(encoded).length > 210000) { setError('这份行程内容过长，请缩短备注或分成两份行程。'); return; }
  if (saveId.current?.body !== encoded) saveId.current = { body: encoded, id: crypto.randomUUID() };
  setBusy(true); setError(''); setNotice('');
  try {
   const { revision } = await spaceApi<{ revision: number }>(onlyDraft ? endpoint + '/draft' : endpoint, json({ ...body, writeId: saveId.current.id }));
   if (onlyDraft) {
    const saved = { ...checked.data, id: draft.id, revision: null, draftRevision: revision };
    editOrigin.current = saved;
    setDraft(saved);
    setDirty(false); setNotice('已保存草稿，可以继续让奥莉调整');
    window.dispatchEvent(new CustomEvent('songjian-travel-draft-updated', { detail: draft.id }));
    return;
   }
   setDraft({ ...checked.data, id: draft.id, revision });
   editOrigin.current = null; setEditingPlan(false);
   setDirty(false); setNotice('旅行计划已保存');
   requestAnimationFrame(() => document.getElementById('travel-planner-title')?.focus());
   planLink(draft.id);
   const dates = checked.data.days.flatMap(item => item.date ?? []).sort();
   setList(previous => [{ id: draft.id, title: checked.data.title, updatedAt: new Date().toISOString(),
    dayCount: checked.data.days.length, firstDate: dates[0] ?? null, lastDate: dates.at(-1) ?? null,
   }, ...previous.filter(item => item.id !== draft.id)]);
  } catch (cause) { setError(errorMessage(cause)); }
  finally { setBusy(false); }
 }
 function addDay() {
  if (!draft || draft.days.length >= 31) return;
  const next = newPlanDay();
  const last = draft.days.at(-1)?.date;
  if (last) {
   const date = new Date(last + 'T00:00:00Z');
   date.setUTCDate(date.getUTCDate() + 1);
   next.date = date.toISOString().slice(0, 10);
  }
  change(previous => ({ ...previous, days: [...previous.days, next] }));
  setDayId(next.id);
 }
 function removeDay() {
  if (!draft || !day || draft.days.length === 1 || day.stops.some(stop => stop.locked) || !confirmInterface('删除这一天和其中的安排？')) return;
  const days = draft.days.filter(item => item.id !== day.id);
  change(previous => ({ ...previous, days }));
  setDayId(days[Math.max(0, draft.days.indexOf(day) - 1)].id);
 }
 async function readFile(file: File | undefined) {
  if (!file) return;
  setImported(null); setError('');
  try {
   if (file.size > 5 * 1024 * 1024) throw Error('请选择 5 MB 以内的 HTML 行程。');
   const html = await file.text();
   setImported(importItinerary(html, importYear));
  } catch (cause) { setError(cause instanceof SyntaxError ? '无法解析这份 HTML 行程。' : errorMessage(cause)); }
 }

 return <section className="travel-planner" aria-labelledby="travel-planner-title"
  data-travel-id={savedTrip ?? workingId ?? undefined} data-travel-revision={draft?.revision ?? draft?.draftRevision}
  data-travel-working={!!workingId}
  data-travel-day={day?.id} data-travel-dirty={hasChanges || busy}>
  {draft && <button type="button" className="quiet travel-plan-back" disabled={busy} onClick={leavePlan}><ArrowLeft size={16}/>
   {editingPlan && editOrigin.current ? '返回详情' : '返回旅行计划'}</button>}
  <div className="travel-plan-head"><h2 id="travel-planner-title" tabIndex={-1}>{editingPlan ? (editOrigin.current ? '编辑计划' : '新建旅行计划') : draft?.title ?? '旅行计划'}</h2>
  {draft && !editingPlan && <button type="button" className="secondary" onClick={beginEdit}><LabelI18n text={"编辑计划"}/></button>}
  {!draft && <div className="travel-plan-actions">
   <button type="button" className="secondary" disabled={busy} aria-expanded={showImport} onClick={() => setShowImport(value => !value)}><Upload size={16}/> <LabelI18n text={"导入 HTML"}/></button>
  </div>}</div>
  {!draft && list.length > 0 && <ControlI18n as="ul" className="travel-plan-list" aria-label="已保存的旅行计划">{list.map(item => <li key={item.id}>
   <button type="button" className="travel-plan-card" disabled={busy} onClick={() => void openSaved(item.id)}>
    <strong>{item.title}</strong><small><CalendarDays size={15} aria-hidden="true"/> {item.dayCount} <LabelI18n text={"天"}/>
     {item.firstDate && ' · ' + item.firstDate}{item.lastDate && item.lastDate !== item.firstDate && ' 至 ' + item.lastDate}</small>
   </button></li>)}</ControlI18n>}
  {!draft && showImport && <ControlI18n as="section" className="travel-plan-card travel-import" aria-label="导入预览">
   <p><LabelI18n text={"选择挪威行程同类格式的 HTML，预览日期、安排、住宿和地图链接。带坐标的链接可直接在地图上显示。"}/></p>
   <label><LabelI18n text={"行程年份"}/><input type="number" min={1900} max={2200} value={importYear || ''} onChange={event => { setImportYear(Number(event.target.value)); setImported(null); }}/></label>
   <label><LabelI18n text={"行程 HTML"}/><input type="file" data-assistant-import accept=".html,.htm,text/html" onChange={event => { void readFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }}/></label>
   {imported && <div>
    <strong>{imported.title} · {imported.days.length} <LabelI18n text={"天 ·"}/> {imported.days.reduce((count, item) => count + item.stops.length, 0)} <LabelI18n text={"项安排"}/></strong>
    <ol>{imported.days.map(item => <li key={item.id}>{item.date} {item.title} · {item.stops.length} <LabelI18n text={"项"}/></li>)}</ol>
    <button type="button" className="primary" disabled={busy} onClick={() => {
     if (maySwitch()) { openDraft(planDraft(imported), true); setImported(null); setShowImport(false); }
    }}><LabelI18n text={"作为草稿打开"}/></button>
   </div>}
  </ControlI18n>}
  {error && <p role="alert" className="travel-plan-alert">{error}</p>}
  {notice && <p role="status" className="travel-plan-status">{notice}</p>}
  {!draft || !day ? !list.length && !busy && <p><LabelI18n text={"新建旅行，或导入一份已有的行程。"}/></p> : <>
   {editingPlan && <fieldset disabled={busy} className="travel-plan-card travel-plan-meta">
    <label><LabelI18n text={"行程名称"}/><input ref={titleInput} required value={draft.title} maxLength={120} onChange={event => change(previous => ({ ...previous, title: event.target.value }))}/></label>
    <details><summary><LabelI18n text={"预算与提醒"}/></summary>
     <label><LabelI18n text={"预算"}/><textarea rows={3} value={draft.budget} maxLength={2000} onChange={event => change(previous => ({ ...previous, budget: event.target.value }))}/></label>
     <label><LabelI18n text={"提醒"}/><textarea rows={3} value={draft.reminders} maxLength={2000} onChange={event => change(previous => ({ ...previous, reminders: event.target.value }))}/></label>
    </details>
   </fieldset>}
   {!editingPlan && (draft.budget || draft.reminders) && <details className="travel-plan-card travel-plan-notes"><summary><LabelI18n text={"预算与提醒"}/></summary>
    {draft.budget && <p>{draft.budget}</p>}{draft.reminders && <p>{draft.reminders}</p>}
   </details>}
   {!editingPlan && <TravelReferenceLinks sources={draft.publicSources} title="旅行参考来源"/>}
   {!editingPlan && savedTrip && <TravelAttachments key={draft.id} trip={draft.id} days={draft.days} saved changed={busy} onFiles={setTickets}/>}
   {!editingPlan && savedTrip && <div className="travel-trip-actions">
    <a className="secondary" href={travelViewLink({ footprintTrip: draft.id })}>
     <Footprints size={16}/> <LabelI18n text={"查看这趟足迹"}/>
    </a>
    <TravelExportButton plan={draft} trip={savedTrip} disabled={busy} className="secondary travel-action"/>
    <TravelSchedule trip={draft.id} revision={draft.revision!} disabled={hasChanges || busy}/>
    <button type="button" className="secondary" disabled={!canMark || !pending.length} onClick={() => setConfirming(pending)}><LabelI18n text={"批量确认到访"}/></button>
    {(visits?.length ?? 0) > 0 && <small><LabelI18n text={"已记录"}/> {visits!.length} <LabelI18n text={"次到访"}/></small>}
    {linkError && <p role="alert">{linkError} <button type="button" className="quiet" onClick={() => setLinkRetry(value => value + 1)}><LabelI18n text={"重试"}/></button></p>}
   </div>}
   <ControlI18n as="div" className="travel-day-toolbar" aria-label="行程日期">
    <div className="travel-day-list">{draft.days.map((item, index) => <button type="button" key={item.id} className={day.id === item.id ? 'primary' : 'secondary'}
     aria-pressed={day.id === item.id} data-travel-day-option={item.id} data-travel-day-date={item.date ?? undefined} disabled={editingStop || busy} onClick={() => setDayId(item.id)}><LabelI18n text={"第"}/> {index + 1} <LabelI18n text={"天"}/> {item.date ? ' · ' + item.date.slice(5) : ''}</button>)}</div>
    {editingPlan && <button type="button" className="secondary" disabled={busy || editingStop || draft.days.length >= 31} onClick={addDay}><Plus size={16}/> <LabelI18n text={"添加一天"}/></button>}
   </ControlI18n>
   <PlanDayEditor key={draft.id + day.id} day={day} trip={draft.id} editable={editingPlan} tickets={savedTrip ? tickets : []} flightEnabled={draft.revision !== null && !dirty && !busy} disabled={busy} onChange={updateDay} onEditing={setEditingStop}
    marked={marked} linkedStop={linkedStop} canMark={canMark} onMark={stop => {
     const item = pending.find(row => row.stop.id === stop);
     if (item) setConfirming([item]);
    }}
    onRemove={!editingStop && draft.days.length > 1 && !day.stops.some(item => item.locked) ? removeDay : undefined}/>
   {confirming && typeof draft.revision === 'number' && <TravelVisitConfirm trip={draft.id} revision={draft.revision} candidates={confirming}
    single={confirming.length === 1} onClose={() => setConfirming(null)} onSaved={rows => {
     setVisits(previous => [...(previous ?? []).filter(visit => !rows.some(row => row.id === visit.id)), ...rows]);
     setConfirming(null); setNotice('已记录 ' + rows.length + ' 处到访');
    }}/>}
   {(editingPlan || workingId) && <div className="travel-plan-save"><span>{editingStop ? '请先应用或取消当前安排' : dirty ? '有未保存修改' : workingId ? '行程草稿' : '已保存到私人空间'}</span>
    {workingId && <button type="button" className="secondary" disabled={busy || editingStop || !dirty} onClick={() => void save(true)}><LabelI18n text={"保存草稿"}/></button>}
    <button type="button" className="primary" disabled={busy || editingStop || !dirty && !workingId} onClick={() => void save()}>{busy ? <LabelI18n text={"处理中…"}/> : <LabelI18n text={"保存计划"}/>}</button>
   </div>}
  </>}
  {navigation({ addLabel: '新建旅行', addDialog: false, addDisabled: busy, onAdd: () => {
   if (!maySwitch()) return;
   focusNewTitle.current = true;
   openDraft(planDraft(), true);
  } })}
 </section>;
}

function PlanDayEditor({ day, trip, editable, tickets, flightEnabled, disabled, onChange, onEditing, onRemove, marked, linkedStop, canMark, onMark }: {
 day: PlanDay; trip: string; editable: boolean; tickets: PrivateFile[]; flightEnabled: boolean; disabled: boolean;
 onChange: (day: PlanDay) => void; onEditing: (value: boolean) => void; onRemove?: () => void;
 marked: Map<string, TravelVisit>; linkedStop: string; canMark: boolean; onMark: (id: string) => void;
}) {
 const [selectedId, setSelectedId] = useState('');
 const [editing, setEditing] = useState<PlanStop | null>(null);
 const [picking, setPicking] = useState(false);
 const [writingError, setWritingError] = useState('');
 const mapTarget = useRef<HTMLDivElement>(null);
 const addButton = useRef<HTMLButtonElement>(null);
 const editorOpener = useRef<HTMLButtonElement>(null);
 const rows = useMemo<TravelPlace[]>(() => day.stops.flatMap(stop => stop.point ? [{
  id: stop.id, name: stop.title, ...stop.point, city: '', country: '',
 }] : []), [day.stops]);
 const selected = rows.find(stop => stop.id === selectedId) ?? null;
 const timeNotes = planTimeNotes(day);
 const countries = useMemo(regionOptions, []);

 function start(value: PlanStop, opener: HTMLButtonElement) {
  editorOpener.current = opener;
  setEditing(value); onEditing(true); setSelectedId(value.id); setWritingError('');
 }
 const focusEditorHeading = useCallback((node: HTMLHeadingElement | null) => { node?.focus(); }, []);
 function editStop(fields: Partial<PlanStop>) {
  const changesTransport = ['address','start','end','kind','flight'].some(key => key in fields);
  setEditing(current => current && { ...current, ...(changesTransport ? { transit: undefined } : {}), ...('start' in fields && fields.start ? {timeNeedsReview:undefined} : {}), ...fields });
 }
 function closeStop() {
  setEditing(null); onEditing(false); setPicking(false);
  requestAnimationFrame(() => {
   const button = editorOpener.current;
   (button?.isConnected ? button : addButton.current)?.focus();
  });
 }
 function updateStop(stop: PlanStop) {
  onChange({ ...day, stops: day.stops.some(value => value.id === stop.id) ? day.stops.map(value => value.id === stop.id ? stop : value) : [...day.stops, stop] });
 }
 function saveStop(event: FormEvent) {
  event.preventDefault();
  if (!editing || disabled) return;
  if (!editing.title.trim() || (editing.mapUrl && !mapLink(editing.mapUrl).mapUrl)) {
   setWritingError('填写安排标题，地图链接使用有效的 HTTPS 网址。'); return;
  }
  const flight = flightReference.safeParse(editing.flight);
  if (editing.flight && !flight.success) {
   setWritingError('请核对航班号、出发日期和三字母出发机场代码。'); return;
  }
  updateStop({ ...editing, flight: flight.data }); closeStop(); setWritingError('');
 }
 function move(index: number, delta: number) {
  const stops = day.stops.slice();
  [stops[index], stops[index + delta]] = [stops[index + delta], stops[index]];
  onChange({ ...day, stops });
 }
 function pointPicked(point: PlanPoint & { country?: string }) {
  if (!editing) return;
  editStop({ point: { latitude: point.latitude, longitude: point.longitude }, ...(point.country ? { country: point.country } : {}) });
  setPicking(false);
  document.getElementById('travel-stop-editor-title')?.scrollIntoView({ block: 'nearest' });
 }

 return <div className="travel-day">
  {editable ? <fieldset disabled={disabled} className="travel-plan-card travel-day-fields">
   <label><LabelI18n text={"日期"}/><input type="date" value={day.date ?? ''} onChange={event => onChange({ ...day, date: event.target.value || null })}/></label>
   <label><LabelI18n text={"当天标题"}/><input value={day.title} maxLength={120} onChange={event => onChange({ ...day, title: event.target.value })}/></label>
   <label><LabelI18n text={"住宿"}/><input value={day.stay} maxLength={500} onChange={event => onChange({ ...day, stay: event.target.value })}/></label>
   <label><LabelI18n text={"当天提醒"}/><textarea rows={2} value={day.note} maxLength={1500} onChange={event => onChange({ ...day, note: event.target.value })}/></label>
   {onRemove && <button type="button" className="quiet" onClick={onRemove}><LabelI18n text={"删除这一天"}/></button>}
  </fieldset> : <header className="travel-plan-card travel-plan-notes">
   <h3>{day.title || day.date || '当天安排'}</h3>
   {day.date && day.title && <time dateTime={day.date}>{day.date}</time>}
   {day.stay && <p><LabelI18n text={"住宿 ·"}/> {day.stay}</p>}
   {day.note && <p>{day.note}</p>}
  </header>}
  {!editable && <TravelReferenceLinks sources={day.publicSources} title="当天参考来源"/>}
  <div className="travel-day-workspace">
   <section className="travel-plan-card travel-timeline" aria-labelledby="travel-day-timeline">
    <div className="travel-plan-head"><h3 id="travel-day-timeline"><LabelI18n text={"当天安排"}/></h3>
     {editable && <button ref={addButton} type="button" className="secondary" disabled={disabled || !!editing || day.stops.length >= 30}
      onClick={event => start(newPlanStop(), event.currentTarget)}><Plus size={16}/> <LabelI18n text={"添加安排"}/></button>}</div>
    {!!day.stops.length && <ol>{day.stops.map((stop, index) => <li key={stop.id} id={'travel-stop-' + stop.id} data-deep-linked={stop.id === linkedStop} data-selected={stop.id === selectedId}>
     <span className="travel-stop-clock">{[stop.start, stop.end].filter(Boolean).join('–') || '时间待定'}</span>
     <div>
      <h4><button type="button" className="quiet travel-stop-name" onClick={() => setSelectedId(stop.id)}>{stop.title}</button></h4>
      <small>{planKinds[stop.kind]}{stop.locked && ' · 已锁定'}{stop.arriveBy && ' · ' + stop.arriveBy + ' 前到'}</small>
      {stop.address && <p>{stop.address}</p>}
      {stop.kind === 'transport' && !stop.flight && <SavedTransitDetails stop={stop} date={day.date}/>} 
      {stop.note && <p className="travel-stop-note">{stop.note}</p>}
      {!editable && <div className="travel-stop-tickets">
       {tickets.filter(file => file.stop === stop.id).map(file => <TravelTicketPreview key={file.id} trip={trip} file={file}/>)}
      </div>}
      {stop.flight && <TravelFlightCard key={[stop.flight.number, stop.flight.date, stop.flight.departure].join('/')}
       flight={stop.flight} trip={trip} stop={stop.id} enabled={flightEnabled}/>}
      <div className="travel-plan-actions">
       {!editable && (marked.has(stop.id) ? <a className="quiet travel-recorded" href={travelViewLink({ footprintTrip: trip, visit: marked.get(stop.id)!.id })}>
        <LabelI18n text={"已记为到访"}/> <ArrowUpRight size={14}/></a> :
        <button type="button" className="quiet" disabled={!canMark} onClick={() => onMark(stop.id)}><Footprints size={15}/> <LabelI18n text={"记为到访"}/></button>)}
       {stop.mapUrl && <a className="quiet" href={stop.mapUrl} target="_blank" rel="noreferrer"><LabelI18n text={"打开地图"}/></a>}
       {stop.extraLinks.map((link, position) => <a key={link} className="quiet" href={link} target="_blank" rel="noreferrer"><LabelI18n text={"地点地图"}/> {position + 2}</a>)}
       {editable && <>
       <button type="button" className="quiet" disabled={disabled || !!editing} onClick={event => start(stop, event.currentTarget)}><LabelI18n text={"编辑"}/></button>
       <button type="button" className="quiet" disabled={disabled || !!editing || stop.locked || index === 0 || day.stops[index - 1]?.locked} onClick={() => move(index, -1)} aria-label={'上移 ' + stop.title}><LabelI18n text={"上移"}/></button>
       <button type="button" className="quiet" disabled={disabled || !!editing || stop.locked || index === day.stops.length - 1 || day.stops[index + 1]?.locked} onClick={() => move(index, 1)} aria-label={'下移 ' + stop.title}><LabelI18n text={"下移"}/></button></>}
      </div>
     </div>
    </li>)}</ol>}
    {!day.stops.length && !editing && <p>{editable ? '添加景点、交通、住宿或其他安排。' : '当天暂无安排。'}</p>}
    {editing && <form className="travel-stop-editor" onSubmit={saveStop}>
     <fieldset disabled={disabled}>
      <h4 id="travel-stop-editor-title" tabIndex={-1} ref={focusEditorHeading}><LabelI18n text={"编辑安排"}/></h4>
      <label><LabelI18n text={"安排标题"}/><input required maxLength={120} value={editing.title} onChange={event => editStop({ title: event.target.value })}/></label>
      <label><LabelI18n text={"类型"}/><select value={editing.kind} onChange={event => editStop({ kind: event.target.value as PlanStop['kind'] })}>
       {Object.entries(planKinds).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
      </select></label>
      {editing.kind === 'transport' && !editing.flight && <TravelTransitCheck stop={editing} date={day.date} onUse={editStop}/>}
      {(editing.kind === 'transport' || editing.flight) && <TravelFlightFields value={editing.flight} date={day.date}
       onChange={flight => editStop({ flight })}/>}
      <div className="travel-stop-times">
       <label><LabelI18n text={"开始时间"}/><input type="time" value={editing.start} onChange={event => editStop({ start: event.target.value })}/></label>
       <label><LabelI18n text={"结束时间"}/><input type="time" value={editing.end} onChange={event => editStop({ end: event.target.value })}/></label>
       <label><LabelI18n text={"最晚到达"}/><input type="time" value={editing.arriveBy} onChange={event => editStop({ arriveBy: event.target.value })}/></label>
      </div>
      <label><LabelI18n text={"地址或站点"}/><input maxLength={240} value={editing.address} onChange={event => editStop({ address: event.target.value })}/></label>
      <div className="travel-coordinate">
       <label><LabelI18n text={"国家／地区（可选）"}/><select value={editing.country ?? ''} onChange={event => editStop({ country: event.target.value })}>
        <option value=""><LabelI18n text={"未填写"}/></option>{countries.map(region => <option key={region.code} value={region.code}>{region.name}</option>)}
       </select></label>
       <label><LabelI18n text={"城市（可选）"}/><input value={editing.city ?? ''} maxLength={100} onChange={event => editStop({ city: event.target.value })}/></label>
      </div>
      <label><LabelI18n text={"地图链接"}/><input maxLength={1200} value={editing.mapUrl} onChange={event => editStop({ mapUrl: event.target.value })}
       onBlur={() => {
        const point = mapLink(editing.mapUrl).point;
        if (point) editStop({ point });
       }}/></label>
      <div className="travel-plan-actions">
       <button type="button" className="secondary" aria-pressed={picking} onClick={() => {
        setPicking(!picking); if (!picking) mapTarget.current?.scrollIntoView({ block: 'nearest' });
       }}><MapPin size={16}/>{picking ? <LabelI18n text={"取消选点"}/> : '在地图上选点'}</button>
       {editing.point && <button type="button" className="quiet" onClick={() => editStop({ point: null })}><LabelI18n text={"清除地图点"}/></button>}
      </div>
      {editing.point && <p role="status"><LabelI18n text={"地图点已定位 ·"}/> {editing.point.latitude.toFixed(4)}, {editing.point.longitude.toFixed(4)}</p>}
      <label><LabelI18n text={"备注"}/><textarea rows={3} value={editing.note} maxLength={1500} onChange={event => editStop({ note: event.target.value })}/></label>
      <label className="travel-check"><input type="checkbox" checked={editing.locked} onChange={event => editStop({ locked: event.target.checked })}/> <LabelI18n text={"锁定已订安排"}/></label>
      {writingError && <p role="alert" className="travel-plan-alert">{writingError}</p>}
      <div className="travel-plan-actions">
       <button className="primary" type="submit"><LabelI18n text={"应用安排"}/></button>
       <button className="secondary" type="button" onClick={closeStop}><LabelI18n text={"取消编辑"}/></button>
       {!editing.locked && day.stops.some(item => item.id === editing.id) && <button className="quiet" type="button" onClick={() => {
        if (!confirmInterface('删除这项安排？')) return;
        onChange({ ...day, stops: day.stops.filter(item => item.id !== editing.id) }); closeStop();
       }}><LabelI18n text={"删除安排"}/></button>}
      </div>
     </fieldset>
    </form>}
    {!!timeNotes.length && <ControlI18n as="ul" className="travel-time-notes" aria-label="时间核对">{timeNotes.map((note, index) => <li key={index}>{note}</li>)}</ControlI18n>}
   </section>
   <div ref={mapTarget} className="travel-day-map">
    {picking && <p role="status"><LabelI18n text={"在地图上点一下来设置这项安排的位置。"}/></p>}
    <TravelMap itinerary places={rows} selected={selected} picking={picking} onSelect={setSelectedId} onPick={pointPicked}/>
    <p>{rows.length ? '虚线表示停靠顺序。' : '为当天的安排添加地图点，查看停靠顺序。'}</p>
   </div>
  </div>
 </div>;
}

