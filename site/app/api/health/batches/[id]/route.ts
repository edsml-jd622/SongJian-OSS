import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { HealthError } from '@/lib/health-contract';
import { healthResponse, healthFailure } from '@/lib/health-server';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const denied = await authorize(request); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw new HealthError(400, 'invalid_batch_id', '批次编号无效。');
  const row = await env.DB.prepare("SELECT raw_payload FROM health_batches WHERE id=? AND state='committed'").bind(id).first<{ raw_payload: string }>();
  if (!row) throw new HealthError(404, 'batch_not_found', '批次不存在。');
  return new Response(row.raw_payload, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="health-batch-' + id + '.json"' } });
 } catch (error) { return healthFailure(error); }
}
