import { env } from '@/lib/space-env';
import { getTravelPlan, planDatabase, planError, planJson } from '@/lib/travel-plan-data';
import { planId } from '@/lib/travel-plan';
import { flightReference } from '@/lib/travel-flight';
import { readFlightStatus } from '@/lib/travel-flight-providers';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
 const db = await planDatabase(request);
 if (db instanceof Response) return db;
 const url = new URL(request.url);
 const trip = planId.safeParse(url.searchParams.get('trip'));
 const stop = planId.safeParse(url.searchParams.get('stop'));
 if (!trip.success || !stop.success) return planError('旅行或安排编号无效。', 400);
 const plan = await getTravelPlan(db, trip.data);
 const saved = plan?.days.flatMap(day => day.stops).find(row => row.id === stop.data);
 const flight = flightReference.safeParse(saved?.flight);
 if (!flight.success) return planError('请先保存这项安排的航班信息。', 404);
 return planJson(await readFlightStatus(flight.data, url.origin, env.AVIATIONSTACK_API_KEY));
}
