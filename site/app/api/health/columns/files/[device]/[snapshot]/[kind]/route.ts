import { env } from '@/lib/space-env';
import { z } from 'zod';
import { authorize } from '@/lib/owner';
import { healthFailure } from '@/lib/health-server';
import { HealthError } from '@/lib/health-contract';
import { readSavedColumnFile } from '@/lib/health-columns';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: { params: Promise<{ device: string; snapshot: string; kind: string }> }) {
 const denied = await authorize(request); if (denied) return denied;
 try {
  const parsed = z.object({ device: z.string().uuid(), snapshot: z.string().uuid(), kind: z.enum(['snapshot', 'proof']) }).strict().safeParse(await context.params);
  if (!parsed.success) throw new HealthError(400, 'invalid_file', '文件标识无效。');
  if (!env.DB || !env.BUCKET) throw new HealthError(503, 'storage_unavailable', '存储暂不可用。');
  const p = parsed.data, bytes = await readSavedColumnFile(env.DB, env.BUCKET, p.device, p.snapshot, p.kind);
  return new Response(bytes, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${p.snapshot}.${p.kind}.json"`, 'X-Content-Type-Options': 'nosniff' } });
 } catch (error) { return healthFailure(error); }
}
