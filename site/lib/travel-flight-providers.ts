import { z } from 'zod';
import { flightNumberKey, type FlightReference, type FlightState, type FlightStatus, type FlightStatusResult } from './travel-flight';

// Airport codes from https://www.avinor.no/en/avinor/
const avinorAirports = new Set('AES ALF ANX BDU BGO BJF BNN BOO BVG EVE FDE FRO HAA HFT HOV HVG KKN KRS KSU LKL LKN LYR MEH MJF MOL MQN OSL OSY RET RRS RVK SDN SKN SOG SOJ SSJ SVG SVJ TOS TRD VAW VDS VRY'.split(' '));
const oslo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' });
const maxBody = 1024 * 1024;
const instant = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const delayBetween = (from: string | null, to: string | null) => from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 60000) : null;
const gateCode = (value?: string | null) => value?.match(/^[a-z0-9 \-/]{1,24}$/i)?.[0] ?? null;
const flightResult = (provider: FlightStatusResult['provider'], status: FlightStatus | null): FlightStatusResult => ({
 provider, checkedAt: new Date().toISOString(), kind: status ? 'found' : 'no-match', ...(status && { status }),
});

async function request(url: URL) {
 const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
 if (!response.ok || Number(response.headers.get('Content-Length')) > maxBody) throw Error('Flight source unavailable');
 const body = await response.text();
 if (body.length > maxBody) throw Error('Flight response too large');
 return body;
}

async function cached<T>(origin: string, key: string, load: () => Promise<T>) {
 const cache = (caches as CacheStorage & { default?: Cache }).default;
 const url = origin + '/_flight-data-cache/v1/' + key;
 const hit = await cache?.match(url).catch(() => undefined);
 if (hit) return await hit.json() as T;
 const value = await load();
 // Store only public provider results, never the private plan or provider credential.
 await cache?.put(url, Response.json(value, { headers: { 'Cache-Control': 'public, max-age=180' } })).catch(() => {});
 return value;
}

type AvinorRow = { numbers: string[]; status: FlightStatus };
function parseAvinor(xml: string, airport: string) {
 // The feed has flat, named fields. Accept only literal codes and timestamps.
 const source = xml.match(/<airport\s[^>]*\bname=["']([A-Z]{3})["']/i)?.[1];
 if (source !== airport || !/<flights(?:\s|\/?>)/i.test(xml) || !/<\/airport>\s*$/i.test(xml)) throw Error('Invalid airport feed');
 const rows: AvinorRow[] = [];
 for (const [, body] of xml.matchAll(/<flight(?:\s[^>]*)?>([\s\S]*?)<\/flight>/gi)) {
  const field = (name: string) => body.match(new RegExp('<' + name + '>([^<>]*)</' + name + '>', 'i'))?.[1].trim() ?? '';
  if (field('arr_dep') !== 'D') continue;
  const scheduled = instant(field('schedule_time'));
  const number = flightNumberKey(field('flight_id'));
  if (!scheduled || !number) continue;
  const codes = field('codeshareAirlineDesignators').split(';');
  const numbers = field('codeshareFlightNumbers').split(';');
  const suffixes = field('codeshareOperationalSuffixs').split(';');
  const aliases = codes.flatMap((code, index) => code && numbers[index] ? [flightNumberKey(code + numbers[index] + (suffixes[index] ?? ''))] : []);
  const statusTag = body.match(/<status\b[^>]*>/i)?.[0] ?? '';
  const code = statusTag.match(/\bcode=["']([A-Z])["']/i)?.[1];
  const statusTime = instant(statusTag.match(/\btime=["']([^"']+)["']/i)?.[1]);
  const state: FlightState = code === 'C' ? 'cancelled' : code === 'D' ? 'departed' :
   code === 'E' || field('delayed') === 'Y' ? 'updated' : 'scheduled';
  const estimated = code === 'E' && statusTime !== scheduled ? statusTime : null;
  const actual = code === 'D' ? statusTime : null;
  rows.push({ numbers: [number, ...aliases], status: {
   state, scheduled, estimated, actual, timeZone: 'Europe/Oslo', gate: gateCode(field('gate')),
   terminal: null, destination: gateCode(field('airport')), delayMinutes: delayBetween(scheduled, actual ?? estimated),
  } });
 }
 return { checkedAt: new Date().toISOString(), rows };
}

async function avinorFlight(flight: FlightReference, origin: string): Promise<FlightStatusResult> {
 const feed = await cached(origin, 'avinor/' + flight.departure, async () => {
  const url = new URL('https://asrv.avinor.no/XmlFeed/v1.0');
  url.search = new URLSearchParams({ airport: flight.departure, direction: 'D', TimeFrom: '24', TimeTo: '24', codeshare: 'Y' }).toString();
  return parseAvinor(await request(url), flight.departure);
 });
 const matches = feed.rows.filter(row => row.numbers.includes(flight.number) &&
  row.status.scheduled && oslo.format(new Date(row.status.scheduled)) === flight.date);
 const result = flightResult('avinor', matches.length === 1 ? matches[0].status : null);
 return { ...result, checkedAt: feed.checkedAt };
}

const flightTime = z.string().nullish();
const apiRow = z.object({
 flight_date: z.string(), flight_status: z.string(),
 flight: z.object({ iata: z.string().nullish(), codeshared: z.object({ flight_iata: z.string().nullish() }).nullish() }),
 departure: z.object({ iata: z.string().nullish(), timezone: z.string().nullish(), gate: z.string().nullish(),
  terminal: z.string().nullish(), scheduled: flightTime, estimated: flightTime, actual: flightTime, delay: z.number().finite().nullish() }),
 arrival: z.object({ iata: z.string().nullish() }).nullish(),
});
const apiResult = z.object({ data: z.array(z.unknown()) });

async function aviationstackFlight(flight: FlightReference, origin: string, apiKey: string): Promise<FlightStatusResult> {
 const url = new URL('https://api.aviationstack.com/v1/flights');
 // The free live endpoint accepts flight/airport filters. The flight_date request filter is paid.
 url.search = new URLSearchParams({ access_key: apiKey, flight_iata: flight.number, dep_iata: flight.departure, limit: '20' }).toString();
 return cached(origin, 'aviationstack/' + [flight.departure, flight.number, flight.date].join('/'), async () => {
  const payload = apiResult.parse(JSON.parse(await request(url)));
  const matches = payload.data.flatMap(value => {
   const row = apiRow.safeParse(value);
   if (!row.success) return [];
   const result = row.data;
   const numbers = [result.flight.iata, result.flight.codeshared?.flight_iata].map(item => flightNumberKey(item ?? ''));
   return result.flight_date === flight.date && result.departure.iata === flight.departure && numbers.includes(flight.number) ? [result] : [];
  });
  const rows = new Map(matches.map(row => [[row.departure.scheduled, row.arrival?.iata].join('/'), row]));
  if (rows.size !== 1) return flightResult('aviationstack', null);
  const row = rows.values().next().value!;
  const scheduled = instant(row.departure.scheduled);
  const candidate = instant(row.departure.estimated);
  const estimated = candidate !== scheduled ? candidate : null;
  const actual = instant(row.departure.actual);
  const delayMinutes = row.departure.delay ?? delayBetween(scheduled, actual ?? estimated);
  const providerState = row.flight_status;
  const state: FlightState = providerState === 'cancelled' ? 'cancelled' :
   providerState === 'landed' ? 'landed' : providerState === 'diverted' ? 'diverted' :
   providerState === 'incident' ? 'incident' : actual || providerState === 'active' ? 'departed' :
   estimated || (delayMinutes ?? 0) > 0 ? 'updated' : providerState === 'scheduled' ? 'scheduled' : 'unknown';
  return flightResult('aviationstack', {
   state, scheduled, estimated, actual, timeZone: row.departure.timezone ?? null,
   gate: gateCode(row.departure.gate), terminal: gateCode(row.departure.terminal),
   destination: gateCode(row.arrival?.iata), delayMinutes,
  });
 });
}

export async function readFlightStatus(flight: FlightReference, origin: string, key?: string): Promise<FlightStatusResult> {
 const provider = avinorAirports.has(flight.departure) ? 'avinor' : 'aviationstack';
 const now = new Date();
 const today = provider === 'avinor' ? oslo.format(now) : now.toISOString().slice(0, 10);
 if (Math.abs(Date.parse(flight.date) - Date.parse(today)) > 86400000) {
  return { provider, checkedAt: null, kind: 'outside-window' };
 }
 if (provider === 'aviationstack' && !key?.trim()) return { provider, checkedAt: null, kind: 'unconfigured' };
 try {
  return provider === 'avinor' ? await avinorFlight(flight, origin) : await aviationstackFlight(flight, origin, key!.trim());
 } catch {
  return { provider, checkedAt: null, kind: 'unavailable' };
 }
}
