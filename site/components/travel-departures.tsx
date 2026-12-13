'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Clock, RefreshCw, Search } from 'lucide-react';
import { norwayClock, transitModes, type DepartureBoard, type TransitStation } from '@/lib/travel-departures';
import { spaceApi } from './use-space-data';

const endpoint = '/api/travel/departures?';
export default function TravelDepartures() {
 const [query, setQuery] = useState('');
 const [stations, setStations] = useState<TransitStation[] | null>(null);
 const [station, setStation] = useState<TransitStation | null>(null);
 const [board, setBoard] = useState<DepartureBoard | null>(null);
 const [match, setMatch] = useState('');
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState('');
 const request = useRef<AbortController | null>(null);
 useEffect(() => () => request.current?.abort(), []);

 async function load<T>(params: URLSearchParams, receive: (value: T) => void) {
  request.current?.abort();
  const controller = new AbortController();
  request.current = controller;
  setLoading(true);
  setError('');
  try {
   const result = await spaceApi<T>(endpoint + params, { signal: controller.signal });
   if (!controller.signal.aborted) receive(result);
  } catch (cause) {
   if (!controller.signal.aborted) setError((cause as Error).message);
  } finally {
   if (!controller.signal.aborted) setLoading(false);
  }
 }
 function search(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (query.trim().length < 2) return;
  setStation(null);
  setBoard(null);
  setMatch('');
  setStations(null);
  void load<TransitStation[]>(new URLSearchParams({ q: query.trim() }), setStations);
 }
 function read(next: TransitStation) {
  if (next.id !== station?.id) { setBoard(null); setMatch(''); }
  setStation(next);
  void load<DepartureBoard>(new URLSearchParams({ station: next.id }), setBoard);
 }
 const filter = match.trim().toLocaleLowerCase();
 const departures = board?.departures.filter(row => !filter || (row.line + ' ' + row.destination + ' ' + (transitModes[row.mode] ?? '')).toLocaleLowerCase().includes(filter)) ?? [];

 return <section className="travel-plan-card travel-tools" aria-labelledby="travel-departures-title">
  <h3 id="travel-departures-title"><Clock size={19} aria-hidden="true"/> <LabelI18n text={"实时班次"}/></h3>
  <form className="travel-tool-search" onSubmit={search}>
   <label><LabelI18n text={"挪威站名"}/><ControlI18n as="input" type="search" placeholder="例如 Oslo S、Bergen stasjon" value={query} maxLength={100} required minLength={2} onChange={event => setQuery(event.target.value)}/></label>
   <button className="primary" type="submit" disabled={loading || query.trim().length < 2}><Search size={16}/> <LabelI18n text={"搜索站点"}/></button>
  </form>
  {stations?.length === 0 && <p role="status"><LabelI18n text={"没有找到站点。试试当地站名。"}/></p>}
  {!!stations?.length && <ControlI18n as="ul" className="travel-tool-stations" aria-label="站点结果">
   {stations.map(row => <li key={row.id}><button className="secondary" type="button" aria-pressed={station?.id === row.id} onClick={() => read(row)}>{row.name}</button></li>)}
  </ControlI18n>}
  {loading && <p role="status"><LabelI18n text={"正在查询班次…"}/></p>}
  {error && <p role="alert">{error}</p>}
  {station && <div className="travel-tool-board-head">
   <div><h4>{board?.station ?? station.name}</h4>
    {board && <small><LabelI18n text={"查询于"}/> <time dateTime={board.refreshedAt}>{norwayClock.format(new Date(board.refreshedAt))}</time><LabelI18n text={"（挪威时间）"}/></small>}</div>
   <button className="secondary" type="button" disabled={loading} onClick={() => read(station)}><RefreshCw size={16}/> <LabelI18n text={"刷新班次"}/></button>
  </div>}
  {!!board?.departures.length && <label><LabelI18n text={"筛选线路或目的地"}/><input type="search" value={match} onChange={event => setMatch(event.target.value)}/></label>}
  {board && !departures.length && <p role="status">{filter ? '没有匹配的班次。' : '这个站点近期没有返回发车信息。'}</p>}
  {!!departures.length && <ul className="travel-tool-results">
   {departures.map((row, index) => {
    const aimed = norwayClock.format(new Date(row.planned));
    const expected = norwayClock.format(new Date(row.expected));
    const delay = Math.round((Date.parse(row.expected) - Date.parse(row.planned)) / 60000);
    return <li key={row.id + '/' + index}>
     <div><strong>{[row.line, row.destination].filter(Boolean).join(' · ') || '目的地待公布'}</strong>
      <small>{[transitModes[row.mode], row.platform && '站台 ' + row.platform].filter(Boolean).join(' · ')}</small></div>
     <div><strong>{row.cancelled ? aimed : row.realtime ? expected : aimed}</strong>
      <small data-cancelled={row.cancelled}>{row.cancelled ? '已取消' : row.realtime ? (delay > 0 ? '晚点 ' + delay + ' 分钟 · 原定 ' + aimed : delay < 0 ? '预计提前 · 原定 ' + aimed : '实时') : '时刻表'}</small></div>
    </li>;
   })}
  </ul>}
  <p className="travel-tool-credit"><LabelI18n text={"数据来自 Entur。"}/><a href="https://data.norge.no/nlod/en/2.0" target="_blank" rel="noreferrer"><LabelI18n text={"开放数据许可"}/></a></p>
 </section>;
}
