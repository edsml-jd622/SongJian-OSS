'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, CalendarDays, Clock, Footprints, LocateFixed, MapPin, Plus, Search } from 'lucide-react';
import { countryName, normalizePlaceName as normal, travelViewLink, type FootprintTrip, type TravelData, type TravelPlace, type TravelVisit, type VisitInput } from '@/lib/travel';
import { footprintLabels, groupFootprints, loadCityIndex, loadTravelCities, regionOptions, type City, type FootprintLevel, type FootprintMode, type PlaceGroup } from '@/lib/travel-geography';
import { confirmInterface } from '@/lib/language';
import { spaceApi } from './use-space-data';
import ModuleNavigation, { type ModuleNavigationAdd } from './module-navigation';
import ModuleFilter from './module-filter';
import ModuleDateInput from './module-date-input';
import TravelPlanner from './travel-planner';
import TravelDepartures from './travel-departures';
import TravelMap, { type PickLocation } from './travel-map';
import '@/app/travel.css';
import '@/app/space/travel-island.css';

const emptyData: TravelData = { places: [], visits: [], plans: [] };
const emptyVisit: VisitInput = { date: null, trip: '', note: '' };
const placeLabel = (place: TravelPlace) => [...new Set([place.city, countryName(place.country)].filter(label => label && label !== place.name))].join(' · ');

const views = [
 { id: 'map', name: '足迹', icon: Footprints },
 { id: 'plan', name: '计划', icon: CalendarDays },
 { id: 'departures', name: '班次', icon: Clock },
] as const;
type TravelView = (typeof views)[number]['id'];
type TravelNavigation = (add?: ModuleNavigationAdd) => ReactNode;

type Editor = { place: TravelPlace; editing?: TravelVisit; custom?: boolean };
export default function Travel({onDirty}: {onDirty: (value: boolean) => void}) {
 const [view, setView] = useState<TravelView>('map');
 const [dirty, setDirty] = useState(false);
 const reportDirty = useCallback((value: boolean) => { setDirty(value); onDirty(value); }, [onDirty]);
 useEffect(() => {
  const params = new URLSearchParams(window.location.search);
  if (params.get('travelTab') === 'departures') setView('departures');
  else if (params.get('travelTab') === 'plan' || params.has('trip') || params.has('newTrip') || params.has('travelDraft')) setView('plan');
 }, []);
 function choose(next: TravelView) {
  if (view === next) return;
  if (dirty && !confirmInterface('这份旅行计划有未保存的修改，确定离开？')) return;
  setDirty(false);
  onDirty(false);
  const url = new URL(window.location.href);
  if (next === 'map') {
   const trip = url.searchParams.get('trip');
   if (trip) url.searchParams.set('footprintTrip', trip);
   for (const key of ['trip', 'stop', 'day', 'newTrip', 'travelDraft']) url.searchParams.delete(key);
  }
  if (next === 'plan' && !url.searchParams.has('trip')) {
   const trip = url.searchParams.get('footprintTrip');
   if (trip) url.searchParams.set('trip', trip);
  }
  if (next !== 'map') url.searchParams.set('travelTab', next);
  else url.searchParams.delete('travelTab');
  if (next !== 'map') url.searchParams.delete('visit');
  window.history.replaceState(window.history.state, '', url);
  setView(next);
  window.scrollTo({ top: 0, behavior: 'instant' });
 }
 const dock = { portal: true, label: '旅行导航', items: views, value: view, onChange: choose };
 const navigation: TravelNavigation = add => add ? <ModuleNavigation {...dock} {...add}/> : <ModuleNavigation {...dock}/>;
 if (view === 'map') return <TravelFootprints navigation={navigation}/>;
 if (view === 'plan') return <TravelPlanner onDirty={reportDirty} navigation={navigation}/>;
 return <><TravelDepartures/>{navigation()}</>;
}

function TravelFootprints({ navigation }: { navigation: TravelNavigation }) {
 const [data, setData] = useState(emptyData);
 const [loadError, setLoadError] = useState('');
 const [loading, setLoading] = useState(true);
 const [query, setQuery] = useState('');
 const [results, setResults] = useState<TravelPlace[] | null>(null);
 const [searchStatus, setSearchStatus] = useState('');
 const [year, setYear] = useState('');
 const [trip, setTrip] = useState('');
 const [selectedId, setSelectedId] = useState('');
 const [picking, setPicking] = useState(false);
 const [editor, setEditor] = useState<Editor | null>(null);
 const [notice, setNotice] = useState('');
 const [actionError, setActionError] = useState('');
 const searchRun = useRef(0);
 const opener = useRef<HTMLElement | null>(null);
 const mapPickButton = useRef<HTMLButtonElement>(null);
 const detail = useRef<HTMLElement>(null);
 const [linkedVisit, setLinkedVisit] = useState('');
 const [mode, setMode] = useState<FootprintMode>('auto');
 const [mapLevel, setMapLevel] = useState<FootprintLevel>('country');
 const [aliases, setAliases] = useState<Map<string, City | null> | null>();
 const [focus, setFocus] = useState<{ group: PlaceGroup; next: 'city' | 'place' } | null>(null);
 useEffect(() => {
  const params = new URLSearchParams(window.location.search);
  setLinkedVisit(params.get('visit') ?? '');
  const linkedTrip = params.get('footprintTrip');
  if (linkedTrip) setTrip('plan:' + linkedTrip);
 }, []);
 useEffect(() => {
  const visit = data.visits.find(item => item.id === linkedVisit);
  if (visit) setSelectedId(visit.placeId);
 }, [data.visits, linkedVisit]);
 useEffect(() => {
  if (!linkedVisit || !selectedId) return;
  document.getElementById('travel-visit-' + linkedVisit)?.scrollIntoView({ block: 'nearest' });
 }, [linkedVisit, selectedId]);

 const reload = useCallback(async (signal?: AbortSignal) => {
  setLoadError('');
  try { setData(await spaceApi<TravelData>('/api/travel', { signal })); }
  catch (error) { if (!signal?.aborted) setLoadError((error as Error).message); }
  finally { if (!signal?.aborted) setLoading(false); }
 }, []);
 useEffect(() => {
  const controller = new AbortController();
  void reload(controller.signal);
  return () => controller.abort();
 }, [reload]);

 const trips = useMemo(() => [...new Set(data.visits.filter(visit => !visit.planId).map(visit => visit.trip).filter(Boolean))].sort(), [data.visits]);
 const years = useMemo(() => [...new Set(data.visits.flatMap(visit => visit.date ? [visit.date.slice(0, 4)] : []))].sort().reverse(), [data.visits]);
 const grouped = useMemo(() => {
  const visits = new Map<string, TravelVisit[]>();
  for (const visit of data.visits) {
   if (year && (year === 'undated' ? visit.date !== null : visit.date?.slice(0, 4) !== year)) continue;
   if (trip && (trip.startsWith('plan:') ? visit.planId !== trip.slice(5) : visit.planId || trip !== visit.trip)) continue;
   const group = visits.get(visit.placeId);
   if (group) group.push(visit);
   else visits.set(visit.placeId, [visit]);
  }
  return visits;
 }, [data.visits, year, trip]);
 const visible = useMemo(() => data.places.filter(place => grouped.has(place.id)), [data.places, grouped]);
 const selected = visible.find(place => place.id === selectedId) ?? null;
 const level = mode === 'auto' ? mapLevel : mode;
 const hasCities = visible.some(place => !!place.city);
 useEffect(() => {
  if (!hasCities) return;
  let active = true;
  void loadCityIndex().then(index => { if (active) setAliases(index); }).catch(() => { if (active) setAliases(null); });
  return () => { active = false; };
 }, [hasCities]);
 const aggregatingCities = hasCities && aliases === undefined;
 const aggregation = useMemo(() => groupFootprints(visible, new Map([...grouped].map(([id, visits]) => [id, visits.length])), aliases ?? undefined),
  [visible, grouped, aliases]);
 const activeGroup = focus?.next === level ? focus.group : null;
 const listed = level === 'place' ? visible.filter(place => !activeGroup || activeGroup.places.some(member => member.id === place.id)) :
  visible.filter(place => (level === 'country' ? !place.country : !place.city) && (!activeGroup || place.country === activeGroup.country));
 const listedGroups = level === 'place' ? [] : aggregation[level].filter(group => !activeGroup || group.country === activeGroup.country);
 const planFilter = data.plans.find(plan => trip === 'plan:' + plan.id);

 function changeTrip(value: string) {
  setTrip(value); setFocus(null);
  const url = new URL(window.location.href);
  if (value.startsWith('plan:')) url.searchParams.set('footprintTrip', value.slice(5));
  else url.searchParams.delete('footprintTrip');
  window.history.replaceState(window.history.state, '', url);
 }
 function selectGroup(id: string) {
  if (level === 'place') return;
  const group = aggregation[level].find(candidate => candidate.id === id);
  if (!group) return;
  const next = level === 'country' ? 'city' : 'place';
  setFocus({ group, next });
  setSelectedId('');
  if (mode === 'auto') setMapLevel(next);
  else setMode(next);
 }

 function begin(next: Editor) {
  opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  setNotice('');
  setActionError('');
  setEditor(next);
 }
 function custom(location?: PickLocation) {
  const place = { id: crypto.randomUUID(), name: '', city: '', country: '', latitude: NaN, longitude: NaN, ...location };
  begin({ place, custom: true });
 }
 function choose(place: TravelPlace) {
  setResults(null);
  setQuery('');
  setSearchStatus('');
  setPicking(false);
  begin({ place });
 }
 async function search(event: FormEvent) {
  event.preventDefault();
  const value = normal(query);
  if (!value) return;
  const key = ++searchRun.current;
  setSearchStatus('正在搜索城市…');
  setResults(null);
  const matches = data.places.filter(place => normal([place.name, place.city, countryName(place.country)].join(' ')).includes(value));
  try {
   const rows = await loadTravelCities();
   if (key !== searchRun.current) return;
   const ranked: { row: City; score: number }[] = [];
   for (const row of rows) {
    const names = [row[1], row[5], ...row[6].split('|')].filter(Boolean).map(normal);
    const score = names.some(name => name === value) ? 3 : names.some(name => name.startsWith(value)) ? 2 :
     names.some(name => name.includes(value)) ? 1 : 0;
    if (score) ranked.push({ row, score });
   }
   ranked.sort((a, b) => b.score - a.score);
   const existing = new Set(matches.map(place => place.id));
   const found = ranked.filter(({ row }) => !existing.has('geo-' + row[0])).slice(0, 9).map(({ row }) => {
    const [id, name, latitude, longitude, country, zh, aliases] = row;
    const display = /\p{Script=Han}/u.test(value) ? [zh, ...aliases.split('|')].find(alias => normal(alias) === value) || zh || name : name;
    return data.places.find(place => place.id === 'geo-' + id) ?? { id: 'geo-' + id, name: display, latitude, longitude, country, city: display };
   });
   const next = [...matches, ...found].slice(0, 10);
   setResults(next);
   setSearchStatus(next.length ? '' : '找不到这座城市，可以在地图上选点。');
  } catch {
   if (key !== searchRun.current) return;
   setResults(matches);
   setSearchStatus('城市索引暂不可用，可以在地图上选点。');
  }
 }
 async function remove(visit: TravelVisit) {
  if (!confirmInterface('删除这次到访？这是该地点最后一次到访时，地图上的标记也会移除。')) return;
  setActionError('');
  try {
   await post({ action: 'remove', id: visit.id, revision: visit.revision, writeId: crypto.randomUUID() });
   setData(previous => ({ ...previous, visits: previous.visits.filter(item => item.id !== visit.id) }));
   setNotice('已删除到访');
   await reload();
  } catch (error) { setActionError((error as Error).message); }
 }
 function restoreOpenerFocus() {
  requestAnimationFrame(() => {
   if (opener.current?.isConnected && opener.current !== document.body) opener.current.focus();
   else document.getElementById('travel-search')?.focus();
  });
 }
 function closeEditor(restoreFocus = true) {
  setEditor(null);
  if (restoreFocus) restoreOpenerFocus();
 }
 async function saved(placeId: string, visit: VisitInput) {
  if (year && (year === 'undated' ? visit.date !== null : visit.date?.slice(0, 4) !== year)) setYear('');
  if (trip && trip !== (visit.planId ? 'plan:' + visit.planId : visit.trip)) changeTrip(visit.planId ? 'plan:' + visit.planId : visit.trip);
  setFocus(null);
  setSelectedId(placeId);
  setNotice('已保存到访');
  await reload();
 }

 return <section className="travel-module" aria-labelledby="travel-title">
  <header className="travel-heading">
   <h2 id="travel-title"><LabelI18n text={"旅行足迹"}/></h2>
   <ControlI18n as="ul" aria-label="足迹统计">
    <li><strong>{aggregation.country.length}</strong><span><LabelI18n text={"国家"}/><span className="sr-only"><LabelI18n text={"或地区"}/></span></span></li>
    <li><strong>{aggregatingCities ? '…' : aggregation.city.length}</strong><span><LabelI18n text={"城市"}/></span></li>
    <li><strong>{visible.length}</strong><span><LabelI18n text={"地点"}/></span></li>
   </ControlI18n>
  </header>
  <div className="travel-searchbox">
   <ControlI18n as="form" className="travel-search" role="search" aria-label="搜索城市" onSubmit={search}>
    <label className="sr-only" htmlFor="travel-search"><LabelI18n text={"搜城市或已记录的地点"}/></label>
    <ControlI18n as="input" id="travel-search" placeholder="搜索城市或地点" maxLength={120} value={query} onChange={event => {
     ++searchRun.current;
     setQuery(event.target.value); setResults(null); setSearchStatus('');
    }} />
    <ControlI18n as="button" type="submit" className="primary" aria-label="搜索" title="搜索" disabled={!query.trim()}><Search size={17} aria-hidden="true"/></ControlI18n>
   </ControlI18n>
   <ModuleFilter label="筛选足迹" active={Boolean(year || trip || mode !== 'auto')}>
    <label><LabelI18n text={"年份"}/><select value={year} onChange={event => { setYear(event.target.value); setFocus(null); }}>
     <option value=""><LabelI18n text={"全部年份"}/></option>{years.map(value => <option key={value}>{value}</option>)}
     {data.visits.some(visit => !visit.date) && <option value="undated"><LabelI18n text={"日期未填"}/></option>}
    </select></label>
    <label><LabelI18n text={"所属旅行"}/><select value={trip} onChange={event => changeTrip(event.target.value)}>
     <option value=""><LabelI18n text={"全部旅行"}/></option>{data.plans.map(plan => <option key={plan.id} value={'plan:' + plan.id}>{plan.title}</option>)}
     {trips.map(value => <option key={value} value={value}>{value}{data.plans.some(plan => plan.title === value) ? '（未关联）' : ''}</option>)}
    </select></label>
    <fieldset className="travel-map-controls">
     <legend><LabelI18n text={"地图显示"}/></legend>
     <div>{(['auto', 'country', 'city', 'place'] as const).map(value =>
      <button key={value} type="button" className="module-filter-choice" aria-pressed={value === mode}
       onClick={() => { setMode(value); setFocus(null); }}>{value === 'auto' ? '自动' : footprintLabels[value]}</button>)}</div>
    </fieldset>
    {planFilter && <a className="quiet travel-filter-plan" href={travelViewLink({ trip: planFilter.id })}><LabelI18n text={"查看这趟计划"}/> <ArrowUpRight size={14}/></a>}
   </ModuleFilter>
   {searchStatus && <p role="status" className="travel-status">{searchStatus}</p>}
   {!!results?.length && <ControlI18n as="ul" className="travel-results" aria-label="搜索结果">
    {results.map(place => <li key={place.id}><button type="button" onClick={() => choose(place)}>
     <MapPin size={16}/><span>{place.name}<small>{placeLabel(place)}</small></span><Plus size={17} aria-label="记录到访"/>
    </button></li>)}
   </ControlI18n>}
  </div>
  {picking && <div className="travel-picking">
   <p className="travel-status" role="status"><LabelI18n text={"轻点地图，标记一个去过的地点。"}/></p>
   <button ref={mapPickButton} type="button" className="secondary" onClick={() => { setPicking(false); restoreOpenerFocus(); }}><LabelI18n text={"取消选点"}/></button>
  </div>}
  <TravelMap places={visible} selected={selected} picking={picking} onSelect={id => {
   setSelectedId(id);
   if (window.matchMedia('(max-width: 620px)').matches) requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'nearest' }));
  }} onPick={location => { setPicking(false); custom(location); }}
   footprints={{ mode, groups: aggregation, onLevel: setMapLevel, onGroup: selectGroup, focus }}/>
  <div className="travel-below">
   <section className="travel-card" aria-labelledby="travel-places-title">
    <div className="travel-detail-heading"><h3 id="travel-places-title">{activeGroup ? activeGroup.name + ' · ' : '去过的'}{footprintLabels[level]}</h3>
     {activeGroup && <button className="quiet" type="button" onClick={() => setFocus(null)}><LabelI18n text={"查看全部"}/></button>}</div>
    {loading && <p role="status"><LabelI18n text={"正在读取足迹…"}/></p>}
    {loadError && <p role="alert">{loadError} <button type="button" className="quiet" onClick={() => void reload()}><LabelI18n text={"重试"}/></button></p>}
    {!loading && !loadError && !visible.length && <p>{year || trip ? '这些筛选条件下没有足迹。' : <LabelI18n text={"还没有足迹。"}/>}</p>}
    {!!(listedGroups.length || listed.length) && <ul className="travel-places">
     {listedGroups.map(group => <li key={group.id}><button type="button" onClick={() => selectGroup(group.id)}>
      <MapPin size={17}/><span>{group.name}<small>{level === 'country' && !aggregatingCities ? group.cityCount + ' 个城市 · ' : ''}{group.places.length} <LabelI18n text={"个地点"}/></small></span>
      <small><LabelI18n text={"到访"}/> {group.visits} <LabelI18n text={"次"}/></small>
     </button></li>)}
     {listed.map(place => <li key={place.id}><button type="button" aria-pressed={selectedId === place.id} onClick={() => setSelectedId(place.id)}>
      <MapPin size={17}/><span>{place.name}<small>{placeLabel(place)}</small></span><small>{grouped.get(place.id)?.length} <LabelI18n text={"次"}/></small>
     </button></li>)}
    </ul>}
   </section>
   {selected && <section ref={detail} className="travel-card" aria-labelledby="travel-visits-title">
    <div className="travel-detail-heading"><div><h3 id="travel-visits-title">{selected.name}</h3><p>{placeLabel(selected)}</p></div>
     <button className="secondary" type="button" onClick={() => begin({ place: selected })}><Plus size={16}/> <LabelI18n text={"记录到访"}/></button>
    </div>
    <ul className="travel-visits">{grouped.get(selected.id)?.map(visit => <li key={visit.id} id={'travel-visit-' + visit.id} data-deep-linked={visit.id === linkedVisit}>
     <div><strong>{visit.date ?? '日期未填'}</strong>{(visit.planTitle || visit.trip) && <small>{visit.planTitle || visit.trip}</small>}{visit.note && <p>{visit.note}</p>}</div>
     <div className="travel-visit-actions">
      {visit.planId && <a className="quiet" href={travelViewLink({ trip: visit.planId, ...(visit.planStopId ? { stop: visit.planStopId } : {}) })}><LabelI18n text={"查看行程"}/> <ArrowUpRight size={14}/></a>}
      <button className="quiet" type="button" onClick={() => begin({ place: selected, editing: visit })}><LabelI18n text={"编辑"}/></button>
      <button className="quiet" type="button" onClick={() => void remove(visit)}><LabelI18n text={"删除"}/></button>
     </div>
    </li>)}</ul>
   </section>}
  </div>
  <p className="travel-credit"><LabelI18n text={"城市索引来自"}/> <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> <LabelI18n text={"· 国界来自"}/> <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a></p>
  {notice && <p className="travel-status" role="status">{notice}</p>}{actionError && <p className="travel-status" role="alert">{actionError}</p>}
  {editor && <TravelEditor editor={editor} trips={trips} plans={data.plans} defaultTrip={planFilter}
   defaultName={trip.startsWith('plan:') ? '' : trip} onClose={() => closeEditor()} onSaved={saved}
   onSearch={() => {
    closeEditor(false);
    requestAnimationFrame(() => document.getElementById('travel-search')?.focus());
   }} onPick={() => {
    closeEditor(false); setPicking(true);
    requestAnimationFrame(() => mapPickButton.current?.focus());
   }}/>}
  {navigation({ onAdd: () => { setPicking(false); custom(); }, addLabel: '新增足迹' })}
 </section>;
}

const post = (data: unknown) => spaceApi('/api/travel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

function TravelEditor({ editor, trips, plans, defaultTrip, defaultName, onClose, onSaved, onSearch, onPick }: {
 editor: Editor; trips: string[]; plans: FootprintTrip[]; defaultTrip?: FootprintTrip; defaultName: string;
 onClose: () => void; onSaved: (placeId: string, visit: VisitInput) => Promise<void>; onSearch: () => void; onPick: () => void;
}) {
 const dialog = useRef<HTMLDialogElement>(null);
 const [place, setPlace] = useState(editor.place);
 const [visit, setVisit] = useState<VisitInput>(() => editor.editing ? {
  date: editor.editing.date, note: editor.editing.note, trip: editor.editing.trip, planId: editor.editing.planId ?? null,
 } : { ...emptyVisit, planId: defaultTrip?.id ?? null, trip: defaultTrip?.title.slice(0, 100) ?? defaultName });
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const ids = useRef({ id: editor.editing?.id ?? crypto.randomUUID(), writeId: crypto.randomUUID() });
 useEffect(() => { dialog.current?.showModal(); }, []);
 const countries = useMemo(regionOptions, []);
 async function save(event: FormEvent) {
  event.preventDefault();
  if (busy) return;
  setError('');
  setBusy(true);
  try {
   const location = place.city !== editor.place.city || place.country !== editor.place.country ? { country: place.country, city: place.city } : undefined;
   await post(editor.editing ? { ...ids.current, action: 'edit', revision: editor.editing.revision, visit, location } : { ...ids.current, action: 'add', place, visit });
   onClose();
   await onSaved(place.id, visit);
  } catch (error) { setError((error as Error).message); setBusy(false); }
 }
 const heading = editor.editing ? '编辑到访' : editor.custom ? '标记去过的地点' : '记录到访';
 return <dialog ref={dialog} className="travel-dialog" aria-labelledby="travel-editor-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
  <form onSubmit={save}>
   <header><h2 id="travel-editor-title">{heading}</h2></header>
   <fieldset disabled={busy} className="travel-dialog-body">
    {editor.custom ? <>
     {!Number.isFinite(editor.place.latitude) && <div className="travel-editor-ways">
      <button type="button" className="secondary" onClick={onSearch}><Search size={16}/> <LabelI18n text={"搜索城市"}/></button>
      <button type="button" className="secondary" onClick={onPick}><LocateFixed size={16}/> <LabelI18n text={"地图选点"}/></button>
     </div>}
     <label><LabelI18n text={"地点名称"}/><input required autoFocus maxLength={120} value={place.name} onChange={event => setPlace({ ...place, name: event.target.value })}/></label>
     <div className="travel-coordinate">
      <label><LabelI18n text={"纬度"}/><input required type="number" min={-85} max={85} step="any" inputMode="decimal" value={Number.isFinite(place.latitude) ? place.latitude : ''} onChange={event => setPlace({ ...place, latitude: event.target.valueAsNumber })}/></label>
      <label><LabelI18n text={"经度"}/><input required type="number" min={-180} max={180} step="any" inputMode="decimal" value={Number.isFinite(place.longitude) ? place.longitude : ''} onChange={event => setPlace({ ...place, longitude: event.target.valueAsNumber })}/></label>
     </div>
    </> : <p className="travel-editor-place"><MapPin size={17}/><strong>{place.name}</strong><small>{placeLabel(place)}</small></p>}
    {(editor.custom || editor.editing) && <div className="travel-coordinate">
     <label><LabelI18n text={"国家／地区（可选）"}/><select value={place.country} onChange={event => setPlace({ ...place, country: event.target.value })}>
      <option value=""><LabelI18n text={"未填写"}/></option>{countries.map(({ code, name }) => <option value={code} key={code}>{name}</option>)}
     </select></label>
     <label><LabelI18n text={"城市（可选）"}/><input maxLength={100} value={place.city} onChange={event => setPlace({ ...place, city: event.target.value })}/></label>
    </div>}
    <label><LabelI18n text={"到访日期（可选）"}/><ModuleDateInput autoFocus={!editor.custom} min="1000-01-01" max="9999-12-31" value={visit.date ?? ''} onChange={event => setVisit({ ...visit, date: event.target.value || null })}/></label>
    {plans.length > 0 && <label><LabelI18n text={"关联旅行计划（可选）"}/><select value={visit.planId ?? ''} onChange={event => {
     const id = event.target.value;
     setVisit({ ...visit, planId: id || null, trip: plans.find(plan => plan.id === id)?.title.slice(0, 100) ?? visit.trip });
    }}><option value=""><LabelI18n text={"不关联计划"}/></option>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.title}</option>)}</select></label>}
    {!visit.planId && <label><LabelI18n text={"所属旅行（可选）"}/><ControlI18n as="input" list="travel-trip-names" maxLength={100} placeholder="例如：关西秋游" value={visit.trip} onChange={event => setVisit({ ...visit, trip: event.target.value })}/></label>}
    <datalist id="travel-trip-names">{trips.map(value => <option key={value} value={value}/>)}</datalist>
    <label><LabelI18n text={"备注（可选）"}/><textarea rows={3} maxLength={1000} value={visit.note} onChange={event => setVisit({ ...visit, note: event.target.value })}/></label>
    {error && <p role="alert">{error}</p>}
   </fieldset>
   <footer><button className="secondary" type="button" disabled={busy} onClick={onClose}><LabelI18n text={"取消"}/></button><button type="submit" className="primary" disabled={busy}>{busy ? <LabelI18n text={"保存中…"}/> : '保存到访'}</button></footer>
  </form>
 </dialog>;
}
