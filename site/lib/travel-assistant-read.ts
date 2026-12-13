import { assistantTravelPlan } from './travel-plan-assistant';
import { travelViewLink } from './travel';
import { routeStationNames, transferBuffer, transitConnections, verifiedTransit } from './travel-transit';
import type { PlanStop } from './travel-plan';
import type { AssistantTravelRead, TravelReading, TravelReadingDay, TravelReadingStop } from './travel-reading';

function readingStop(stop: PlanStop, date: string | null, href: string): TravelReadingStop {
 const { id, kind, title, start, end, arriveBy, address, locked } = stop;
 const row: TravelReadingStop = { id, kind, title, start, end, arriveBy, href, address, locked };
 if (kind !== 'transport') return row;
 if (stop.flight) return { ...row, transport: { status: 'flight' } };
 const proof = verifiedTransit(stop, date);
 if (!proof) {
  const local = !routeStationNames(address) && /^(?:步行|打车|乘出租车|候车|换乘)|退房|办理入住|前往酒店|短步行|等候|取行李|接机|送机/.test(title);
  return { ...row, transport: { status: local ? 'local' : 'pending' } };
 }
 return { ...row, transport: { status: proof.legs ? 'verified' : 'summary', route: proof.route, checkedAt: proof.checkedAt,
  ...(proof.legs ? { connections: transitConnections(proof.legs) } : {}),
 } };
}

export async function travelReadingResult(db: D1Database, context: AssistantTravelRead) {
 const plan = await assistantTravelPlan(db, context);
 if (!plan) return null;
 const trip: Record<string,string> = context.draft ? { travelDraft: plan.id, travelTab: 'plan' } : { trip: plan.id };
 const sourceName = context.draft ? '当前行程草稿' : '当前旅行计划';
 const tripHref = travelViewLink(trip);
 let days = plan.days.map((day,index)=>({day,index}));
 if (context.view !== 'trip-transit') {
  const selection = context.day;
  days = days.filter(({day}) => 'id' in selection ? day.id === selection.id : day.date === selection.date);
 }
 if (!days.length && context.view !== 'trip-transit') {
  return { answer: '这份行程里没有这一天的安排。', sources: [{ name: sourceName, href: tripHref, detail: plan.title }] };
 }
 const reading: TravelReading = {
  title: plan.title, view: context.view,
  days: days.map(({day,index}): TravelReadingDay => {
   const label = ['第 ' + (index + 1) + ' 天', day.date, day.title].filter(Boolean).join(' · ');
   const href = travelViewLink({ ...trip, day: day.id });
   const stops = day.stops.filter(stop=>context.view === 'day' || stop.kind === 'transport')
    .map(stop=>readingStop(stop, day.date, travelViewLink({ ...trip, day: day.id, stop: stop.id })));
   return { id:day.id, date:day.date, label, href, stops, ...(context.view === 'day' && day.stay ? {stay:day.stay} : {}) };
  }),
 };
 if (context.view === 'trip-transit') {
  reading.days = reading.days.map(day => ({ ...day, stops: day.stops.filter(stop => stop.transport?.status !== 'local') }))
   .filter(day => day.stops.length);
 }
 const rows = reading.days.flatMap(day => day.stops.map(stop => ({stop, day})));
 const connections = rows.flatMap(({stop,day}) => (stop.transport?.connections ?? []).map(connection => ({...connection,day})));
 const shortest = connections.reduce<(typeof connections)[number] | undefined>((min, option) => !min || option.minutes < min.minutes ? option : min, undefined);
 const pending = rows.filter(({stop}) => stop.transport?.status === 'pending' || stop.transport?.status === 'summary');
 const ready = pending.filter(({stop,day}) => day.date && !stop.locked && routeStationNames(stop.address ?? '')).length;
 const incomplete = pending.filter(({stop,day}) => day.date && !stop.locked && !routeStationNames(stop.address ?? '')).length;
 const railText = shortest
  ? '已核对的路线中，最短换乘在' + shortest.day.label.split(' · ')[0] + '的 ' + shortest.station + '，时刻表间隔 ' + shortest.minutes +
   ' 分钟' + (shortest.minutes < transferBuffer ? '，偏紧。' : '。')
  : '目前没有可以比较的已核对换乘间隔。';
 const pendingText = (ready ? ' 有 ' + ready + ' 条路线可直接批量查班次。' : '') +
  (incomplete ? ' 另有 ' + incomplete + ' 项需要手动选择起终站。' : '');
 const next = ready ? '先查班次并采用实际路线，就能比较换乘间隔。' : '';
 const title = context.view === 'day' ? reading.days[0].label + '，共 ' + rows.length + ' 项安排。'
  : rows.length ? railText + pendingText + (shortest ? '' : next) : '这段行程暂无需要核对的公共交通。';
 return {
  answer: title, travelReading: reading,
  sources: [{ name: sourceName, href: context.view === 'trip-transit' ? tripHref : reading.days[0].href,
   detail: context.view === 'trip-transit' ? plan.title : reading.days[0].label }],
 };
}
