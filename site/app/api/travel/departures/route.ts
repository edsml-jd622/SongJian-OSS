import { z } from 'zod';
import { planDatabase, planError, planJson } from '@/lib/travel-plan-data';
import { enturData, enturHeaders, enturOrigin, enturStationId, getEnturStations, validStationSearch } from '@/lib/entur-journey';
import type { DepartureBoard, TransitDeparture } from '@/lib/travel-departures';

export const dynamic = 'force-dynamic';

const time = z.string().refine(value => Number.isFinite(Date.parse(value)));
const call = z.object({
 aimedDepartureTime: time, expectedDepartureTime: time, realtime: z.boolean(), cancellation: z.boolean(), forBoarding: z.boolean(),
 destinationDisplay: z.object({ frontText: z.string().nullish() }).nullish(),
 quay: z.object({ publicCode: z.string().nullish() }),
 serviceJourney: z.object({ id: z.string(), line: z.object({ publicCode: z.string().nullish(), transportMode: z.string().nullish() }) }),
});
const boardResult = z.object({ data: z.object({
 stopPlace: z.object({ name: z.string(), estimatedCalls: z.array(z.unknown()) }).nullable(),
}) });
const departureQuery = `query Departures($station: String!) {
 stopPlace(id: $station) {
  name
  estimatedCalls(numberOfDepartures: 30, timeRange: 21600, includeCancelledTrips: true) {
   aimedDepartureTime expectedDepartureTime realtime cancellation forBoarding
   destinationDisplay { frontText }
   quay { publicCode }
   serviceJourney { id line { publicCode transportMode } }
  }
 }
}`;

export async function GET(request: Request) {
 const db = await planDatabase(request);
 if (db instanceof Response) return db;
 const params = new URL(request.url).searchParams;
 const search = params.get('q')?.trim() ?? '';
 const station = params.get('station') ?? '';
 if (station ? (search || !enturStationId.test(station)) : !validStationSearch(search)) {
  return planError('请输入有效的挪威站名，或从结果中选择一站。', 400);
 }
 try {
  if (!station) return planJson((await getEnturStations(search)).map(({id,label}) => ({id,name:label})));
  const body = await enturData(enturOrigin + '/journey-planner/v3/graphql', {
   method: 'POST', headers: { ...enturHeaders, 'Content-Type': 'application/json' },
   body: JSON.stringify({ query: departureQuery, variables: { station } }),
  });
  const place = boardResult.parse(body).data.stopPlace;
  if (!place) return planError('找不到该站点，请重新搜索。', 404);
  const departures = place.estimatedCalls.flatMap((value): TransitDeparture[] => {
   const parsed = call.safeParse(value);
   if (!parsed.success) return [];
   const row = parsed.data;
   if (!row.forBoarding && !row.cancellation) return [];
   return [{
    id: row.serviceJourney.id + '/' + row.aimedDepartureTime,
    destination: row.destinationDisplay?.frontText ?? '', line: row.serviceJourney.line.publicCode ?? '',
    mode: row.serviceJourney.line.transportMode ?? '', platform: row.quay.publicCode ?? '',
    planned: row.aimedDepartureTime, expected: row.expectedDepartureTime, realtime: row.realtime, cancelled: row.cancellation,
   }];
  });
  const result: DepartureBoard = { station: place.name, refreshedAt: new Date().toISOString(), departures };
  return planJson(result);
 } catch {
  return planError('暂时无法获取 Entur 班次，请稍后重试。', 502);
 }
}
