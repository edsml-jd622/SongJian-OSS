'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useId, useRef, useState } from 'react';
import type { AssistantTravelRead, TransitAdoption, TransitBatchRow } from '@/lib/travel-reading';
import { transitBatchSize, transitConnectionLabel, transitConnections } from '@/lib/travel-transit';
import { TravelTransitDetails } from './travel-transit-details';
import { spaceApi } from './use-space-data';

export default function AssistantTravelBatch({context,stops,autoLookup,disabled,onApply}: {
 context: AssistantTravelRead; stops: string[]; autoLookup?: boolean; disabled: boolean; onApply: (choices: TransitAdoption[]) => Promise<boolean>;
}) {
 const id = useId();
 const started = useRef(false);
 const pending = useRef<AbortController | null>(null);
 const [offset,setOffset] = useState(0);
 const [rows,setRows] = useState<TransitBatchRow[] | null>(null);
 const [choices,setChoices] = useState<Record<string,number>>({});
 const [loading,setLoading] = useState(false);
 const [error,setError] = useState('');

 useEffect(() => () => pending.current?.abort(), []);

 async function lookup(index: number) {
  if (pending.current || disabled) return;
  const controller = new AbortController();
  pending.current = controller;
  setOffset(index); setError(''); setRows(null); setChoices({}); setLoading(true);
  try {
   const result = await spaceApi<TransitBatchRow[]>('/api/travel/plans/transit-check',{
    method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
    body:JSON.stringify({tripId:context.tripId,revision:context.revision,draft:context.draft,stops:stops.slice(index,index+transitBatchSize)}),
   });
   if (!controller.signal.aborted) setRows(result);
  } catch (cause) {
   if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '暂时无法核对班次。');
  } finally {
   if (pending.current === controller) pending.current = null;
   if (!controller.signal.aborted) setLoading(false);
  }
 }

 useEffect(() => {
  if (!autoLookup || disabled || started.current) return;
  started.current = true;
  void lookup(0);
 });

 const selected = (rows ?? []).flatMap(row => {
  const transit = row.options[choices[row.stopId]];
  return transit ? [{dayId:row.dayId,stopId:row.stopId,transit}] : [];
 });

 return <div className="assistant-travel-adopt assistant-travel-batch">
  {!rows && <button type="button" className="secondary" disabled={disabled || loading}
   onClick={() => void lookup(offset)}><LabelI18n text={"批量查 Entur 班次"}/></button>}
  {loading && <p role="status"><LabelI18n text={"正在核对班次…"}/></p>}
  {error && <p className="assistant-error" role="alert">{error}</p>}
  {rows && <>
   <p role="status"><LabelI18n text={"第"}/> {offset+1}–{offset+rows.length} <LabelI18n text={"项，共"}/> {stops.length} <LabelI18n text={"项。每项选择一条班次，再点底部的「确认采用」，将时刻写入行程。"}/></p>
   {rows.map(row => <fieldset key={row.stopId} disabled={disabled}>
    <legend>{row.date} · {row.title}</legend>
    {row.message && <p>{row.message}</p>}
    {row.options[0] && <small>{row.options[0].from} → {row.options[0].to}</small>}
    {row.options.map((option,index) => <div key={index} className="assistant-travel-batch-option">
     <label>
      <input type="radio" name={id+row.stopId} checked={choices[row.stopId]===index}
       onChange={() => setChoices(previous => ({...previous,[row.stopId]:index}))}/>
      <span><strong>{option.start}–{option.end}</strong> · {option.route}
       {choices[row.stopId]!==index && option.legs && transitConnections(option.legs).map((connection, position) =>
        <small key={position}>{transitConnectionLabel(connection)}</small>)}</span>
     </label>
     {choices[row.stopId]===index && <>
      {option.legs && <TravelTransitDetails legs={option.legs} date={option.date}/>}
      <button type="button" className="secondary" onClick={() => setChoices(previous => {
       const next = {...previous}; delete next[row.stopId]; return next;
      })}><LabelI18n text={"取消选择"}/></button>
     </>}
    </div>)}
   </fieldset>)}
   <div className="assistant-goal-actions">
    <button type="button" className="primary" disabled={disabled || selected.length===0}
     onClick={() => void onApply(selected)}><LabelI18n text={"确认采用所选"}/> {selected.length} <LabelI18n text={"项"}/></button>
    <button type="button" className="secondary" disabled={disabled} onClick={() => {
     setRows(null); setChoices({}); setOffset(0);
    }}><LabelI18n text={"收起查询"}/></button>
   </div>
   {stops.length>transitBatchSize && <div className="assistant-goal-actions">
    {offset>0 && <button type="button" className="secondary" disabled={disabled || selected.length>0}
     onClick={() => void lookup(offset-transitBatchSize)}><LabelI18n text={"上一组"}/></button>}
    {offset+transitBatchSize<stops.length && <button type="button" className="secondary" disabled={disabled || selected.length>0}
     onClick={() => void lookup(offset+transitBatchSize)}><LabelI18n text={"下一组"}/></button>}
   </div>}
  </>}
 </div>;
}
