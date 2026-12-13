'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { normalizePlaceName, type TravelData, type TravelVisit } from '@/lib/travel';
import { regionOptions, suggestedGeography } from '@/lib/travel-geography';
import type { PlanStop } from '@/lib/travel-plan';
import { spaceApi } from './use-space-data';

export type ArrivalCandidate = { stop: PlanStop; day: string | null; dayLabel: string };
type Choice = { date: string; country: string; city: string; latitude: string; longitude: string; existing: string };
const maximum = 100;
const emptyData: TravelData = { places: [], visits: [], plans: [] };

export default function TravelVisitConfirm({ trip, revision, candidates, single, onClose, onSaved }: {
 trip: string; revision: number; candidates: ArrivalCandidate[]; single: boolean; onClose: () => void; onSaved: (visits: TravelVisit[]) => void;
}) {
 const dialog = useRef<HTMLDialogElement>(null);
 const opener = useRef<HTMLElement | null>(null);
 const [selected, setSelected] = useState<Record<string, Choice>>({});
 const [data, setData] = useState<TravelData>(emptyData);
 const [lookupFailed, setLookupFailed] = useState(false);
 const [error, setError] = useState('');
 const [busy, setBusy] = useState(false);
 const countries = useMemo(regionOptions, []);
 const placesByName = useMemo(() => {
  const lookup = new Map<string, Set<string>>();
  for (const place of data.places) {
   const name = normalizePlaceName(place.name);
   if (!lookup.has(name)) lookup.set(name, new Set());
   lookup.get(name)!.add(place.id);
  }
  return lookup;
 }, [data.places]);

 function choose({ stop, day }: ArrivalCandidate, checked: boolean) {
  setError('');
  if (!checked) {
   setSelected(current => Object.fromEntries(Object.entries(current).filter(([id]) => id !== stop.id)));
   return;
  }
  const initial = { date: day ?? '', country: stop.country ?? '', city: stop.city ?? '',
   latitude: stop.point ? String(stop.point.latitude) : '', longitude: stop.point ? String(stop.point.longitude) : '', existing: '' };
  setSelected(current => ({ ...current, [stop.id]: initial }));
  if (stop.point && (!initial.country || !initial.city)) void suggestedGeography({ ...stop.point, country: initial.country, city: initial.city }).then(value => {
   setSelected(current => {
    const row = current[stop.id];
    if (!row || row.latitude !== initial.latitude || row.longitude !== initial.longitude || row.country !== initial.country) return current;
    return { ...current, [stop.id]: { ...row, country: row.country || value.country, city: row.city || value.city } };
   });
  });
 }
 useEffect(() => {
  opener.current = document.activeElement as HTMLElement | null;
  dialog.current?.showModal();
  if (single && candidates[0]) choose(candidates[0], true);
  const request = new AbortController();
  void spaceApi<TravelData>('/api/travel', { signal: request.signal }).then(value => { if (!request.signal.aborted) setData(value); })
   .catch(() => { if (!request.signal.aborted) setLookupFailed(true); });
  return () => { request.abort(); requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); }); };
 }, []);

 function change(id: string, entry: Partial<Choice>) {
  setSelected(current => current[id] ? { ...current, [id]: { ...current[id], ...entry } } : current);
 }
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (busy || !Object.keys(selected).length) return;
  setBusy(true);
  setError('');
  try {
   const entries = Object.entries(selected).map(([stop, choice]) => {
    if (choice.existing) {
     const visit = data.visits.find(value => value.id === choice.existing);
     if (!visit) throw Error('找不到要关联的到访，请重新打开确认。');
     return { stop, date: visit.date, existing: { id: visit.id, revision: visit.revision } };
    }
    if (!choice.latitude.trim() || !choice.longitude.trim()) throw Error('请为选中的地点补上坐标，或关联一条已有到访。');
    return { stop, date: choice.date || null, place: { latitude: Number(choice.latitude), longitude: Number(choice.longitude),
     country: choice.country, city: choice.city } };
   });
   const visits = await spaceApi<TravelVisit[]>('/api/travel/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trip, revision, entries }),
   });
   onSaved(visits);
  } catch (cause) {
   setError((cause as Error).message);
   setBusy(false);
  }
 }

 const selectedCount = Object.keys(selected).length;
 const usedExisting = new Set(Object.values(selected).map(entry => entry.existing).filter(Boolean));
 return <dialog ref={dialog} className="travel-dialog travel-confirm-dialog" aria-labelledby="travel-confirm-title"
  onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
  <form onSubmit={submit}>
   <header><h2 id="travel-confirm-title">{single ? <LabelI18n text={"记为到访"}/> : <LabelI18n text={"批量确认到访"}/>}</h2></header>
   <fieldset className="travel-dialog-body" disabled={busy}>
    {!single && <p><LabelI18n text={"勾选实际去过的安排，再核对到访日期。每次最多选择"}/> {maximum} <LabelI18n text={"项。"}/></p>}
    {lookupFailed && <p role="status"><LabelI18n text={"已有足迹暂时读不到，仍可填写新的到访。"}/></p>}
    {candidates.map(({ stop, day, dayLabel }) => {
     const choice = selected[stop.id];
     const matches = placesByName.get(normalizePlaceName(stop.title));
     const existing = matches ? data.visits.filter(row => matches.has(row.placeId) && !row.planStopId &&
      (!row.planId || row.planId === trip) && (!usedExisting.has(row.id) || choice?.existing === row.id)) : [];
     return <section className="travel-confirm-row" key={stop.id}>
      <label className="travel-confirm-choice"><input type="checkbox" checked={!!choice} disabled={!choice && selectedCount >= maximum}
       onChange={event => choose({ stop, day, dayLabel }, event.target.checked)}/>
       <span><strong>{stop.title}</strong><small>{dayLabel}{!stop.point && ' · 需要坐标或已有足迹'}</small></span>
      </label>
      {choice && <div className="travel-confirm-fields">
       {!!existing.length && <label><LabelI18n text={"已有到访"}/><select value={choice.existing} onChange={event => change(stop.id, { existing: event.target.value })}>
        <option value=""><LabelI18n text={"新增一次到访"}/></option>
        {existing.map(row => <option key={row.id} value={row.id}>{row.date ?? '日期未填'}{row.trip ? ' · ' + row.trip : ''}</option>)}
       </select></label>}
       {!choice.existing && <>
        <label><LabelI18n text={"实际到访日期（可选）"}/><input type="date" min="1000-01-01" max="9999-12-31" value={choice.date}
         onChange={event => change(stop.id, { date: event.target.value })}/></label>
        {!stop.point && <div className="travel-coordinate">
         <label><LabelI18n text={"纬度"}/><input required type="number" min={-85} max={85} step="any" inputMode="decimal" value={choice.latitude}
          onChange={event => change(stop.id, { latitude: event.target.value })}/></label>
         <label><LabelI18n text={"经度"}/><input required type="number" min={-180} max={180} step="any" inputMode="decimal" value={choice.longitude}
          onChange={event => change(stop.id, { longitude: event.target.value })}/></label>
        </div>}
        <div className="travel-coordinate">
         <label><LabelI18n text={"国家／地区（可选）"}/><select value={choice.country} onChange={event => change(stop.id, { country: event.target.value })}>
          <option value=""><LabelI18n text={"未填写"}/></option>{countries.map(region => <option key={region.code} value={region.code}>{region.name}</option>)}
         </select></label>
         <label><LabelI18n text={"城市（可选）"}/><input value={choice.city} maxLength={100} onChange={event => change(stop.id, { city: event.target.value })}/></label>
        </div>
       </>}
      </div>}
     </section>;
    })}
    {error && <p role="alert">{error}</p>}
   </fieldset>
   <footer><button type="button" className="secondary" onClick={onClose} disabled={busy}><LabelI18n text={"取消"}/></button>
    <button type="submit" className="primary" disabled={busy || !selectedCount}>{busy ? '保存中…' : '确认 ' + selectedCount + ' 处到访'}</button></footer>
  </form>
 </dialog>;
}
