import { getEnturJourney, journeyQuery } from '@/lib/entur-journey';
import { planDatabase, planError, planJson } from '@/lib/travel-plan-data';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
 const db = await planDatabase(request);
 if (db instanceof Response) return db;
 const input = journeyQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
 if (!input.success || input.data.from === input.data.to) return planError('请选择不同的起点和终点。', 400);
 try {
  const result = await getEnturJourney(input.data);
  return result ? planJson(result) : planError('当天的当地时间发生变化，请选择另一个出发时间。',400);
 } catch { return planError('暂时无法获取 Entur 路线，请稍后再试。',502); }
}
