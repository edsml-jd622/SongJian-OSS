'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { travelSchedulePath, type TravelScheduleRow } from '@/lib/travel-schedule';
import { FoodSheet } from './food-ui';
import { spaceApi } from './use-space-data';

export default function TravelSchedule({ trip, revision, disabled = false }: { trip: string; revision: number; disabled?: boolean }) {
 const [opened, setOpened] = useState(false);
 const [rows, setRows] = useState<TravelScheduleRow[] | null>(null);
 const [selected, setSelected] = useState<string[]>([]);
 const [notice, setNotice] = useState('');
 const [error, setError] = useState('');
 const [saving, setSaving] = useState(false);
 const active = useRef(false);
 useEffect(() => {
  if (!opened) return;
  const controller = new AbortController();
  setRows(null); setSelected([]); setError(''); setNotice('');
  void spaceApi<TravelScheduleRow[]>(travelSchedulePath(trip, revision), { signal: controller.signal })
   .then(data => { if (!controller.signal.aborted) setRows(data); })
   .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
  return () => controller.abort();
 }, [opened, trip, revision]);

 async function save() {
  if (!selected.length || active.current) return;
  active.current = true; setSaving(true); setError('');
  try {
   const result = await spaceApi<{ added: number; existing: number }>('/api/travel/plans/schedule', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trip, revision, stops: selected,
     expected:Object.fromEntries((rows??[]).filter(row=>selected.includes(row.stopId)&&row.conflictSignature)
      .map(row=>[row.stopId,row.conflictSignature])),
    }),
   });
   setRows(current => current?.map(row => selected.includes(row.stopId) ? { ...row, added: true } : row) ?? null);
   setSelected([]);
   setNotice('已加入 ' + result.added + ' 项' + (result.existing ? '，已有 ' + result.existing + ' 项' : ''));
  } catch (cause) { setError((cause as Error).message); }
  finally { active.current = false; setSaving(false); }
 }

 return <>
  <button type="button" className="secondary travel-action" disabled={disabled} onClick={() => setOpened(true)}><CalendarPlus size={16}/> <LabelI18n text={"加入日程"}/></button>
  {opened && <FoodSheet title="选择要加入日程的安排" busy={saving} className="travel-schedule-sheet" onClose={() => setOpened(false)}>
   <div className="form-content">
    {!rows && !error && <p role="status"><LabelI18n text={"正在读取行程和日程…"}/></p>}
    {rows?.length === 0 && <p><LabelI18n text={"先为行程安排日期再加入日程。"}/></p>}
    {!!rows?.length && <p><LabelI18n text={"日程使用行程当地日期和时刻。"}/></p>}
    {rows?.map(row => <label className="travel-check travel-schedule-row" key={row.stopId}>
     <input type="checkbox" checked={selected.includes(row.stopId)} disabled={saving || row.added || selected.length >= 40 && !selected.includes(row.stopId)} onChange={event =>
      setSelected(items => event.target.checked ? [...items, row.stopId] : items.filter(id => id !== row.stopId))}/>
     <span><strong>{row.title}</strong><small>{[row.date, row.start, row.end && '– ' + row.end, row.added && '已加入'].filter(Boolean).join(' ')}</small>
      {!!row.conflicts.length && !row.added && <small><LabelI18n text={"可能重叠 ·"}/> {row.conflicts.join('、')}</small>}</span>
    </label>)}
    {error && <p role="alert">{error} <button type="button" className="quiet" disabled={saving} onClick={()=>setOpened(false)}><LabelI18n text={"关闭后重新核对"}/></button></p>}
    {notice && <p role="status">{notice}。 <a href="/space?section=schedule"><LabelI18n text={"查看日程"}/></a></p>}
   </div>
   <div className="meal-composer-footer">
    <button type="button" className="secondary" disabled={saving} onClick={() => setOpened(false)}><LabelI18n text={"关闭"}/></button>
    <button type="button" className="primary" disabled={saving || !selected.length} onClick={() => void save()}>{saving ? '加入中…' : '确认加入' + (selected.length ? ' ' + selected.length + ' 项' : '')}</button>
   </div>
  </FoodSheet>}
 </>;
}
