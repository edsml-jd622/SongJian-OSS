'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import type { TransitStation } from '@/lib/travel-departures';
import { routeStationNames, verifiedTransit, type JourneyResults } from '@/lib/travel-transit';
import { TravelTransitDetails } from './travel-transit-details';
import type { PlanStop } from '@/lib/travel-plan';
import { spaceApi } from './use-space-data';

function Station({ label, initial, onSelect }: { label: string; initial: string; onSelect: (value: TransitStation | null) => void }) {
 const [text, setText] = useState(initial);
 const [selected, setSelected] = useState('');
 const [rows, setRows] = useState<TransitStation[] | null>(null);
 const [state, setState] = useState('');
 const active = useRef<AbortController | null>(null);
 useEffect(() => () => active.current?.abort(), []);
 async function search() {
  active.current?.abort();
  const controller = new AbortController();
  active.current = controller;
  setRows(null); setState('正在查站点…');
  try {
   const result = await spaceApi<TransitStation[]>('/api/travel/departures?' + new URLSearchParams({ q: text.trim() }), { signal: controller.signal });
   if (!controller.signal.aborted) { setRows(result); setState(result.length ? '' : '没有找到站点'); }
  } catch (error) { if (!controller.signal.aborted) setState((error as Error).message); }
 }
 return <div className="travel-station">
  <label>{label}<input type="search" value={text} maxLength={100} onChange={event => {
   active.current?.abort(); setText(event.target.value); setSelected(''); setRows(null); setState(''); onSelect(null);
  }}/></label>
  <button type="button" className="secondary" disabled={text.trim().length < 2} onClick={() => void search()}><LabelI18n text={"查"}/>{label}<LabelI18n text={"站"}/></button>
  {state && <small role="status">{state}</small>}
  {rows?.length ? <select aria-label={'选择' + label + '站'} value={selected} onChange={event => {
   setSelected(event.target.value); onSelect(rows.find(row => row.id === event.target.value) ?? null);
  }}><option value=""><LabelI18n text={"选择站点"}/></option>{rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select> : null}
 </div>;
}

export type TransitSelection = Pick<PlanStop,'start'|'end'|'address'> & { transit: NonNullable<PlanStop['transit']> };
type TransitLookupStop = Pick<PlanStop,'transit'|'start'|'end'|'address'>;

export default function TravelTransitCheck({ stop, date, onUse, confirm = false, disabled = false }: {
 stop: TransitLookupStop; date: string | null; onUse: (fields: TransitSelection) => void; confirm?: boolean; disabled?: boolean;
}) {
 const [from, setFrom] = useState<TransitStation | null>(null);
 const [to, setTo] = useState<TransitStation | null>(null);
 const [result, setResult] = useState<JourneyResults | null>(null);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);
 const request = useRef<AbortController | null>(null);
 useEffect(() => () => request.current?.abort(), []);
 async function search() {
  if (!from || !to || !date || busy) return;
  const controller = new AbortController();
  request.current = controller;
  setBusy(true); setError(''); setResult(null);
  try {
   const result = await spaceApi<JourneyResults>('/api/travel/journey?' + new URLSearchParams({
    from: from.id, to: to.id, date, time: stop.start || '08:00',
   }), { signal: controller.signal });
   if (!controller.signal.aborted) setResult(result);
  } catch (cause) { if (!controller.signal.aborted) setError((cause as Error).message); }
  finally { if (!controller.signal.aborted) setBusy(false); }
 }
 function reset() { request.current?.abort(); setBusy(false); setError(''); setResult(null); }
 const verified = verifiedTransit(stop, date);
 const [fromName,toName] = routeStationNames(stop.address) ?? ['',''];
 return <details className="travel-transit-check" open={confirm || undefined}>
  <summary>{verified ? '已用 Entur 核对 · ' + verified.route : '用 Entur 核对挪威公共交通'}</summary>
  {verified?.legs && <TravelTransitDetails legs={verified.legs} date={verified.date}/>}
  {date ? <>
   <p>{date} <LabelI18n text={"· 按挪威当地时间查询"}/>{stop.start ? ' ' + stop.start + ' 起' : ' 08:00 起'}。</p>
   {confirm && <small><LabelI18n text={"采用后更新这项安排的起终站和起止时间。"}/></small>}
   <div className="travel-station-grid">
    <Station label="起点" initial={verified?.from ?? fromName} onSelect={value => { setFrom(value); reset(); }}/>
    <Station label="终点" initial={verified?.to ?? toName} onSelect={value => { setTo(value); reset(); }}/>
   </div>
   <button className="secondary" type="button" disabled={disabled || busy || !from || !to || from.id === to.id} onClick={() => void search()}>{busy ? '查询中…' : '查询路线'}</button>
   {error && <p role="alert">{error}</p>}
   {result && !result.options.length && <p role="status"><LabelI18n text={"当天未找到匹配班次。"}/></p>}
   {from && to && result?.options.map((option, index) => <div className="travel-transit-option" key={index}>
    <div className="travel-transit-option-header">
     <span>{option.start} – {option.end} · {option.route}</span>
     <button type="button" className="secondary" disabled={disabled} onClick={() => onUse({
     start: option.start, end: option.end, address: (from.name + ' → ' + to.name).slice(0, 240),
     transit: { source: 'Entur', checkedAt: result.checkedAt, date: result.date, from: from.name.slice(0, 120), to: to.name.slice(0, 120), ...option },
     })}>{confirm ? '确认采用这条路线' : '采用这班'}</button>
    </div>
    {option.legs && <TravelTransitDetails legs={option.legs} date={result.date}/>}
   </div>)}
  </> : <p><LabelI18n text={"先填写行程日期。"}/></p>}
 </details>;
}
