'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useRef, useState, type ReactNode } from 'react';
import type { AssistantTravelRead, TravelReading, TravelReadingDay, TravelReadingStop, TransitAdoption } from '@/lib/travel-reading';
import { planKinds } from '@/lib/travel-plan';
import { routeStationNames, transferBuffer, transitConnectionLabel } from '@/lib/travel-transit';
import TravelTransitCheck from './travel-transit-check';
import AssistantTravelBatch from './assistant-travel-batch';
import { spaceApi } from './use-space-data';

function Stop({ row, children }: { row: TravelReadingStop; children?: ReactNode }) {
 const when = [row.start,row.end].filter(Boolean).join(' – ');
 const transit = row.transport;
 return <li>
  <a href={row.href}><strong>{row.title}</strong></a>
  <small>{[planKinds[row.kind],when || '时间待定',row.arriveBy && '最晚到达 ' + row.arriveBy,row.locked && '已锁定'].filter(Boolean).join(' · ')}</small>
  {row.address && <small>{row.address}</small>}
  {transit && <div className="assistant-travel-proof">
   <small>{transit.status === 'pending' ? '班次待核对'
    : transit.status === 'local' ? '步行或接驳安排'
    : transit.status === 'flight' ? '已登记航班 · 打开安排查看状态'
     : 'Entur 时刻表 · 核对日期 ' + transit.checkedAt?.slice(0,10)}</small>
   {transit.route && <small>{transit.route}</small>}
   {transit.status === 'summary' && <small><LabelI18n text={"逐段时刻待核对"}/></small>}
   {transit.connections?.map((row,index) => <small key={index} data-tight={row.minutes < transferBuffer}>{transitConnectionLabel(row)}</small>)}
  </div>}
  {children}
 </li>;
}

export function TravelReadingCard({ reading, context, autoLookup, onAdopted }: {
 reading: TravelReading; context: AssistantTravelRead; autoLookup?: boolean; onAdopted: (revision: number) => Promise<void>;
}) {
 const [active,setActive] = useState('');
 const [busy,setBusy] = useState(false);
 const [error,setError] = useState('');
 const [notice,setNotice] = useState('');
 const [needsRefresh,setNeedsRefresh] = useState(false);
 const inFlight = useRef(false);
 const retry = useRef<{ request: string; id: string } | null>(null);
 const status = useRef<HTMLParagraphElement>(null);
 const fullTrip = reading.view === 'trip-transit';
 const eligible = reading.days.flatMap(day => day.date ? day.stops.filter(row => !row.locked &&
  (row.transport?.status === 'pending' || row.transport?.status === 'summary') && routeStationNames(row.address ?? ''),
 ).map(row => row.id) : []);
 if (!reading.days.length) return null;

 async function apply(adoptions: TransitAdoption[]): Promise<boolean> {
  if (inFlight.current || needsRefresh) return false;
  if (document.querySelector<HTMLElement>('.travel-planner[data-travel-dirty="true"]')?.dataset.travelId === context.tripId) {
   setError('请先保存旅行页上的修改。'); return false;
  }
  const body = { tripId:context.tripId,revision:context.revision,draft:context.draft,adoptions };
  const request = JSON.stringify(body);
  if (retry.current?.request !== request) retry.current = {request,id:crypto.randomUUID()};
  inFlight.current = true; setBusy(true); setError(''); setNotice('');
  try {
   const result = await spaceApi<{revision:number}>('/api/travel/plans/edit',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,writeId:retry.current.id}),
   });
   setActive('');
   const destination = context.draft ? '当前草稿' : '旅行计划';
   setNotice(adoptions.length === 1 ? '班次已写入'+destination+'。' : '已采用 '+adoptions.length+' 项路线并写入'+destination+'。');
   status.current?.focus({preventScroll:true});
   window.dispatchEvent(new CustomEvent(context.draft ? 'songjian-travel-draft-updated':'songjian-travel-updated',{detail:context.tripId}));
   try { await onAdopted(result.revision); }
   catch { setNeedsRefresh(true); setError('班次已保存。请重新查询这份行程以刷新结果。'); }
   return true;
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : '暂时无法采用班次，请重试。');
   return false;
  } finally { inFlight.current = false; setBusy(false); }
 }

 function renderDay(day: TravelReadingDay) {
  return <>
   {day.stay && <p><LabelI18n text={"住宿 ·"}/> {day.stay}</p>}
   {day.stops.length ? <ol className="assistant-travel-reading-stops">{day.stops.map(row => {
    const canLookup = day.date && !row.locked && row.transport && ['pending','summary'].includes(row.transport.status);
    return <Stop row={row} key={row.id}>
     {canLookup && <div className="assistant-travel-adopt">
      <button type="button" className="secondary" disabled={busy || needsRefresh} aria-expanded={active===row.id} onClick={() => {
       setActive(previous => previous===row.id ? '' : row.id); setError('');
      }}>{active===row.id ? '收起班次查询' : '查 Entur 班次'}</button>
      {active===row.id && <TravelTransitCheck stop={{start:row.start,end:row.end,address:row.address??''}}
       date={day.date} confirm disabled={busy} onUse={selection=>void apply([{dayId:day.id,stopId:row.id,transit:selection.transit}])}/>}
     </div>}
    </Stop>;
   })}</ol> : <p><LabelI18n text={"暂无安排"}/></p>}
   <a className="assistant-travel-reading-link" href={day.href}><LabelI18n text={"打开这一天"}/></a>
  </>;
 }

 return <section className="assistant-travel-card assistant-travel-reading" aria-label={fullTrip ? '全程交通核对' : '当天行程'}>
  <h3>{reading.title}</h3>
  <p ref={status} tabIndex={-1} role="status" className={notice ? undefined : 'assistant-sr-only'}>{notice}</p>
  {error && <p className="assistant-error" role="alert">{error}</p>}
  {fullTrip && eligible.length > 0 && <AssistantTravelBatch key={context.tripId + ':' + context.revision}
   context={context} stops={eligible} autoLookup={autoLookup} disabled={busy || needsRefresh} onApply={apply}/>}
  {fullTrip && !eligible.length && autoLookup && <p><LabelI18n text={"暂时没有可批量查的路线。可展开日期，为待核对的安排选择起终站。"}/></p>}
  {reading.days.map(day => fullTrip ? <details key={day.id}>
   <summary>{day.label} · {day.stops.length} <LabelI18n text={"项交通"}/></summary>
   {renderDay(day)}
  </details> : <div key={day.id}>
   {reading.view === 'day-transit' && <p>{day.label}</p>}{renderDay(day)}
  </div>)}
 </section>;
}
