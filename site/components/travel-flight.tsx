'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useState } from 'react';
import { Plane, RefreshCw } from 'lucide-react';
import type { FlightReference, FlightState, FlightStatusResult } from '@/lib/travel-flight';
import { spaceApi } from './use-space-data';

const statusLabels: Record<FlightState, string> = {
 scheduled: '计划时刻', updated: '时间已更新', departed: '已出发', landed: '已抵达',
 cancelled: '已取消', diverted: '已改降', incident: '航班异常', unknown: '状态待确认',
};
const providerLabels = { avinor: 'Avinor', aviationstack: 'Aviationstack' };
const emptyState = {
 'no-match': '数据源暂未返回这班航班，请核对航班号、出发日期和机场。',
 'outside-window': '该日期超出实时查询范围。',
 unconfigured: '全球航班数据服务尚未配置，可向承运航空公司查询。',
 unavailable: '航班数据暂时无法获取，请稍后刷新。',
};

function departureTime(value: string | null, zone: string | null) {
 if (!value) return '';
 const options: Intl.DateTimeFormatOptions = {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZoneName: 'short', timeZone: zone ?? 'UTC',
 };
 try { return new Intl.DateTimeFormat('zh-CN', options).format(new Date(value)); }
 catch { return new Intl.DateTimeFormat('zh-CN', { ...options, timeZone: 'UTC' }).format(new Date(value)); }
}

export function TravelFlightFields({ value, date, onChange }: {
 value?: FlightReference; date: string | null; onChange: (value: FlightReference | undefined) => void;
}) {
 function field(key: keyof FlightReference, text: string) {
  if (value) onChange({ ...value, [key]: text });
 }
 return <div className="travel-flight-fields">
  <label className="travel-check"><input type="checkbox" checked={!!value}
   onChange={event => onChange(event.target.checked ? { number: '', date: date ?? '', departure: '' } : undefined)}/> <LabelI18n text={"跟踪航班状态"}/></label>
  {value && <div className="travel-flight-inputs">
   <label><LabelI18n text={"航班号"}/><ControlI18n as="input" required maxLength={10} placeholder="例如 SK1471" autoCapitalize="characters" value={value.number}
    onChange={event => field('number', event.target.value)} /></label>
   <label><LabelI18n text={"出发日期"}/><input required type="date" value={value.date} onChange={event => field('date', event.target.value)}/></label>
   <label><LabelI18n text={"出发机场代码"}/><ControlI18n as="input" required maxLength={3} placeholder="例如 OSL" autoCapitalize="characters" value={value.departure}
    onChange={event => field('departure', event.target.value.toUpperCase())}/></label>
  </div>}
 </div>;
}

export default function TravelFlightCard({ flight, trip, stop, enabled }: {
 flight: FlightReference; trip: string; stop: string; enabled: boolean;
}) {
 const [result, setResult] = useState<FlightStatusResult | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState(false);
 const [retry, setRetry] = useState(0);
 useEffect(() => {
  if (!enabled) return;
  const controller = new AbortController();
  setLoading(true);
  setError(false);
  void spaceApi<FlightStatusResult>('/api/travel/flight-status?' + new URLSearchParams({ trip, stop }), { signal: controller.signal })
   .then(value => { if (!controller.signal.aborted) setResult(value); })
   .catch(() => { if (!controller.signal.aborted) setError(true); })
   .finally(() => { if (!controller.signal.aborted) setLoading(false); });
  return () => controller.abort();
 }, [trip, stop, enabled, retry]);

 const status = result?.status;
 const flightLabel = flight.number + ' · ' + flight.departure + (status?.destination ? ' → ' + status.destination : '');
 return <section className="travel-flight-card" aria-label={flight.number + ' 航班状态'}>
  <div className="travel-flight-heading"><strong><Plane size={16} aria-hidden="true"/>{flightLabel}</strong>
   {enabled && <button className="quiet" type="button" disabled={loading} onClick={() => setRetry(value => value + 1)} aria-label={'刷新 ' + flight.number + ' 航班状态'}><RefreshCw size={16} aria-hidden="true"/><LabelI18n text={"刷新"}/></button>}
  </div>
  <div aria-live="polite" aria-busy={enabled && loading}>
   <small><LabelI18n text={"出发日期"}/> {flight.date}</small>
   {!enabled ? <p><LabelI18n text={"保存计划后可查航班状态。"}/></p> : <>
    {error && <p role="alert"><LabelI18n text={"航班状态暂时无法更新。"}/></p>}
    {loading && !result && <p role="status"><LabelI18n text={"正在查询航班…"}/></p>}
    {status && <div className="travel-flight-status">
     <strong data-state={status.state}>{statusLabels[status.state]}</strong>
     {status.delayMinutes !== null && status.delayMinutes > 0 && status.state !== 'cancelled' && <span><LabelI18n text={"晚点"}/> {status.delayMinutes} <LabelI18n text={"分钟"}/></span>}
     {(status.terminal || status.gate) && <span>{[status.terminal && '航站楼 ' + status.terminal, status.gate && '登机口 ' + status.gate].filter(Boolean).join(' · ')}</span>}
     {status.scheduled && <small><LabelI18n text={"计划出发"}/> {departureTime(status.scheduled, status.timeZone)}</small>}
     {(status.actual || status.estimated) && status.state !== 'cancelled' && <small>{status.actual ? '实际出发 ' : '预计出发 '}
      {departureTime(status.actual ?? status.estimated, status.timeZone)}</small>}
    </div>}
    {result && result.kind !== 'found' && <p>{emptyState[result.kind]}</p>}
    {result?.checkedAt && <small className="travel-flight-credit">
     {result.provider === 'avinor' ? <a href="https://www.avinor.no" target="_blank" rel="noreferrer">Flight data from Avinor</a> : providerLabels[result.provider]}
     {' · 查询于 '}<time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time>
    </small>}
   </>}
  </div>
 </section>;
}
