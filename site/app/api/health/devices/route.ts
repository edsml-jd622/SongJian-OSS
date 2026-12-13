import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { HealthError, readHealthBody, sha256 } from '@/lib/health-contract';
import { healthResponse, healthFailure } from '@/lib/health-server';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const devices = await env.DB.prepare('SELECT id,label,created_at,last_seen,revoked FROM health_devices WHERE revoked=0 ORDER BY created_at DESC').all();
  return healthResponse({ devices: devices.results });
 } catch (error) { return healthFailure(error); }
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const { json } = await readHealthBody(request, 2048);
  const parsed = z.object({ label: z.string().trim().min(1).max(60) }).strict().safeParse(json);
  if (!parsed.success) throw new HealthError(400, 'invalid_label', '请输入 1–60 字的设备名称。');
  const id = crypto.randomUUID(), token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  const result = await env.DB.prepare('INSERT INTO health_devices (id,label,token_hash,created_at) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM health_devices WHERE revoked=0)<10').bind(id, parsed.data.label, await sha256(token), new Date().toISOString()).run();
  if (!result.meta.changes) throw new HealthError(409, 'too_many_devices', '最多配置 10 个设备，请先撤销不用的设备。');
  return healthResponse({ id, token, endpoint: new URL('/api/health/sync', request.url).href }, 201);
 } catch (error) { return healthFailure(error); }
}
export async function DELETE(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const { json } = await readHealthBody(request, 2048);
  const parsed = z.object({ id: z.string().uuid() }).strict().safeParse(json);
  if (!parsed.success) throw new HealthError(400, 'invalid_device', '设备编号无效。');
  await env.DB.prepare('UPDATE health_devices SET revoked=1 WHERE id=?').bind(parsed.data.id).run();
  return healthResponse({ status: 'revoked' });
 } catch (error) { return healthFailure(error); }
}
