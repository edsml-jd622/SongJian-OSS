import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { HealthError } from '@/lib/health-contract';
import { healthResponse, healthFailure } from '@/lib/health-server';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const [metrics, batches] = await Promise.all([
   env.DB.prepare("SELECT metric,COUNT(*) AS samples,SUM(CASE WHEN start_utc IS NULL THEN 1 ELSE 0 END) AS unverified_time,SUM(CASE WHEN identity_quality='approximate' THEN 1 ELSE 0 END) AS approximate_identity,SUM(CASE WHEN metric<>'sleep_analysis' AND unit IS NULL THEN 1 ELSE 0 END) AS unknown_unit,SUM(CASE WHEN source IS NULL THEN 1 ELSE 0 END) AS unknown_source,SUM(CASE WHEN end_utc IS NULL THEN 1 ELSE 0 END) AS unknown_end,MAX(start_utc) AS latest_start FROM health_samples GROUP BY metric").all(),
   env.DB.prepare("SELECT id,kind,query_start,query_end,received_at,sample_count,accepted_count,duplicate_count,json_extract(raw_payload,'$.truncated') AS truncated FROM health_batches WHERE state='committed' ORDER BY received_at DESC LIMIT 20").all(),
  ]);
  return healthResponse({ metrics: metrics.results, batches: batches.results });
 } catch (error) { return healthFailure(error); }
}
