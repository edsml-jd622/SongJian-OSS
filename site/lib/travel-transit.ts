import { z } from 'zod';
import { norwayClock } from './travel-departures';

const timestamp = z.string().datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value)));
const station = z.string().trim().min(1).max(120);
const transitLeg = z.object({
 label: z.string().trim().min(1).max(80), ride: z.boolean(), from: station, to: station,
 departure: timestamp, arrival: timestamp,
}).refine(row => Date.parse(row.arrival) >= Date.parse(row.departure));
export const transitLegs = z.array(transitLeg).min(1).max(24).refine(
 rows => rows.some(row => row.ride) && rows.every((row, i) => i === 0 || Date.parse(row.departure) >= Date.parse(rows[i - 1].arrival)),
);
type TransitLeg = z.infer<typeof transitLeg>;
export type JourneyOption = { start: string; end: string; route: string; legs?: TransitLeg[] };
export type JourneyResults = { date: string; checkedAt: string; options: JourneyOption[] };

export const norwayDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const transferBuffer = 20;
export const transitBatchSize = 6;

export function routeStationNames(address: string): [string,string] | undefined {
 const parts = address.split('→').map(part=>part.trim());
 return parts.length === 2 && parts.every(name=>name.length >= 2 && name.length <= 100 && !/[\u0000-\u001f]/.test(name))
  ? [parts[0],parts[1]] : undefined;
}

export function expectsRail(title: string, note: string) {
 if (/巴士|公交|大巴|轮渡|渡轮|\b(?:bus|coach|ferry)\b/i.test(title)) return false;
 const rail = /列车|火车|铁路|\b(?:train|railway|rail|Bergensbanen|Flåmsbana)\b/i;
 return rail.test(title) || /Bergensbanen|Flåmsbana|乘(?:坐)?(?:火车|列车)|搭乘(?:火车|列车)/i.test(note);
}

export function verifiedTransit<T extends { date: string; start: string; end: string }>(stop: {
 transit?: T; start: string; end: string;
}, date: string | null) {
 const value = stop.transit;
 return value?.date === date && value.start === stop.start && value.end === stop.end ? value : undefined;
}

export function transitTime(timestamp: string, date: string) {
 const time = new Date(timestamp);
 const day = norwayDate.format(time);
 return (day === date ? '' : day.slice(5) + ' ') + norwayClock.format(time);
}

export function transitConnections(legs: TransitLeg[]) {
 let previous: TransitLeg | undefined;
 return legs.flatMap(leg => {
  if (!leg.ride) return [];
  const before = previous;
  previous = leg;
  if (!before) return [];
  const minutes = Math.floor((Date.parse(leg.departure) - Date.parse(before.arrival)) / 60000);
  return [{ station: before.to === leg.from ? before.to : before.to + ' → ' + leg.from, minutes }];
 });
}

export function transitConnectionLabel(connection: ReturnType<typeof transitConnections>[number]) {
 return connection.station + ' · 换乘 ' + connection.minutes + ' 分钟' + (connection.minutes < transferBuffer ? ' · 偏紧' : '');
}
