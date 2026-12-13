'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Footprints, NotebookPen } from 'lucide-react';
import { timelineLabels, timelineLink, type TimelineResult, type TimelineSource } from '@/lib/life-timeline';
import { spaceApi } from './use-space-data';
import ModuleFilter from './module-filter';
import '@/app/life-timeline.css';

const icons = { journal: NotebookPen, travel: Footprints, schedule: CalendarDays };
const filters: Array<['' | TimelineSource, string]> = [['', '全部'], ...Object.entries(timelineLabels) as Array<[TimelineSource, string]>];

export default function LifeTimeline({ date }: { date: string }) {
 const [month, setMonth] = useState(date.slice(0, 7));
 const [source, setSource] = useState<'' | TimelineSource>('');
 const [rows, setRows] = useState<TimelineResult['entries']>([]);
 const [limit, setLimit] = useState(30);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [reload, setReload] = useState(0);
 useEffect(()=>{
  const params=new URLSearchParams(location.search);
  const selected=params.get('timelineSource');
  const selectedMonth=params.get('timelineMonth');
  if(selected&&Object.hasOwn(timelineLabels,selected))setSource(selected as TimelineSource);
  if(selectedMonth&&/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(selectedMonth))setMonth(selectedMonth);
 },[]);
 useEffect(() => {
  const request = new AbortController();
  setLoading(true);
  setError('');
  setRows([]);
  setLimit(30);
  void spaceApi<TimelineResult>('/api/life-timeline?' + new URLSearchParams({ month, source }), { signal: request.signal })
   .then(value => { if (!request.signal.aborted) setRows(value.entries); })
   .catch(cause => { if (!request.signal.aborted) setError((cause as Error).message); })
   .finally(() => { if (!request.signal.aborted) setLoading(false); });
  return () => request.abort();
 }, [month, source, reload]);

 function shift(by: number) {
  const value = new Date(month + '-01T00:00:00Z');
  value.setUTCMonth(value.getUTCMonth() + by);
  setMonth(value.toISOString().slice(0, 7));
 }
 const groups = new Map<string, TimelineResult['entries']>();
 for (const row of rows.slice(0, limit)) {
  const group = groups.get(row.date);
  if (group) group.push(row);
  else groups.set(row.date, [row]);
 }

 return <ControlI18n as="section" className="life-timeline" aria-label="生活时间线" aria-busy={loading}>
  <div className="timeline-controls">
   <div className="timeline-month">
    <ControlI18n as="button" type="button" className="quiet" aria-label="上个月" disabled={month <= '1001-01'} onClick={() => shift(-1)}><ChevronLeft size={20}/></ControlI18n>
    <ControlI18n as="input" type="month" aria-label="时间线月份" min="1001-01" max="9998-12" value={month}
     onChange={event => { if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(event.target.value) && event.target.value >= '1001-01' && event.target.value <= '9998-12') setMonth(event.target.value); }}/>
    <ControlI18n as="button" type="button" className="quiet" aria-label="下个月" disabled={month >= '9998-12'} onClick={() => shift(1)}><ChevronRight size={20}/></ControlI18n>
   </div>
   <ModuleFilter label="筛选时间线" active={Boolean(source)}>
    <ControlI18n as="div" className="timeline-filters" role="group" aria-label="记录来源">
     {filters.map(([id, label]) => <button key={id} type="button" className="module-filter-choice" aria-pressed={source === id}
      onClick={() => setSource(id)}>{label}</button>)}
    </ControlI18n>
   </ModuleFilter>
  </div>
  {loading && <p role="status"><LabelI18n text={"正在加载生活时间线…"}/></p>}
  {error && <p role="alert">{error} <button type="button" className="quiet" onClick={() => setReload(value => value + 1)}><LabelI18n text={"重试"}/></button></p>}
  {!loading && !error && !rows.length && <p className="timeline-empty"><LabelI18n text={"这个月没有符合条件的记录。"}/></p>}
  {[...groups].map(([day, entries]) => <section key={day} className="timeline-day" aria-label={day}>
   <h3><time dateTime={day}>{Number(day.slice(5, 7))} <LabelI18n text={"月"}/> {Number(day.slice(8))} <LabelI18n text={"日"}/></time></h3>
   <ul>{entries.map(entry => {
    const Icon = icons[entry.source];
    return <li key={entry.source + entry.id}><a href={timelineLink(entry)}>
     <span className="timeline-icon"><Icon size={18} aria-hidden="true"/></span>
     <span className="timeline-copy"><small>{timelineLabels[entry.source]}{entry.time && ' · ' + entry.time}</small><strong>{entry.title}</strong>
      {entry.detail && <span>{entry.detail}</span>}</span><ArrowUpRight size={16} aria-hidden="true"/>
    </a></li>;
   })}</ul>
  </section>)}
  {rows.length > limit && <button className="secondary" type="button" onClick={() => setLimit(value => value + 30)}><LabelI18n text={"加载更多记录"}/></button>}
 </ControlI18n>;
}
