import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { HealthError } from '@/lib/health-contract';
import { healthResponse, healthFailure } from '@/lib/health-server';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const runs = (await env.DB.prepare('SELECT r.id,r.device_id,r.created_at,r.state,r.manifest_sha,(SELECT COUNT(*) FROM health_column_files f WHERE f.device_id=r.device_id AND f.run_id=r.id) AS file_count,(SELECT COALESCE(SUM(next_batch),0) FROM health_column_parts p WHERE p.device_id=r.device_id AND p.run_id=r.id) AS committed_batches FROM health_column_runs r ORDER BY r.created_at DESC LIMIT 20').all()).results;
  return healthResponse({ runs });
 } catch (error) { return healthFailure(error); }
}
