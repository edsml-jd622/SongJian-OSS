import { env } from '@/lib/space-env';
import { authorizeOwner as authorize } from '@/lib/owner';
import { HealthError, readHealthBody } from '@/lib/health-contract';
import { binarySha, mediaJson, mediaError, photoId, readOriginalOrDisplay, type PhotoConfig, type StoredPhoto } from '@/lib/photo-storage';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 try {
  if (!env.DB || !env.BUCKET) throw new HealthError(503, 'storage_unavailable', '存储不可用。');
  const { json } = await readHealthBody(request, 2048);
  const data = z.object({ id: photoId, backup_confirmed: z.literal(true) }).strict().safeParse(json);
  if (!data.success) throw new HealthError(400, 'backup_required', '请确认已另有一份独立原图备份。');
  const file = await env.DB.prepare('SELECT * FROM files WHERE id=?').bind(data.data.id).first<StoredPhoto>();
  if (!file || !file.archived_sha || !file.display_key || !file.display_sha || file.archived_sha !== file.original_sha) throw new HealthError(409, 'not_archived', '原图尚未完成校验归档和展示图生成。');
  if (!file.cloud_original) return mediaJson({ ok: true, already_released: true });
  if (await env.DB.prepare("SELECT id FROM analysis_jobs WHERE image_id=? AND state IN ('queued','processing') LIMIT 1").bind(file.id).first()) throw new HealthError(409, 'analysis_pending', '照片正在等待或进行分析，请完成后再释放。');
  const display = await env.BUCKET.get(file.display_key);
  if (!display || display.size > 1024 * 1024 || await binarySha(new Uint8Array(await display.arrayBuffer())) !== file.display_sha) throw new HealthError(409, 'display_unavailable', '云端展示图校验失败。');
  const config = await env.DB.prepare('SELECT * FROM photo_storage WHERE id=?').bind('local').first<PhotoConfig>();
  const verified = await readOriginalOrDisplay(file, env.BUCKET, config, env.PHOTO_STORAGE_SECRET, true);
  await verified.body?.cancel();
  if (verified.headers.get('x-photo-source') !== 'original') throw new HealthError(409, 'original_unavailable', '请先完成 Tunnel 并确认小服务器原图可读取；未删除任何文件。');
  // Only an explicit owner action releases the redundant CLOUD copy. The local
  // original and cloud display remain. No age-based or automatic deletion.
  await env.BUCKET.delete(file.key);
  await env.DB.prepare('UPDATE files SET cloud_original=0 WHERE id=? AND original_sha=?').bind(file.id, file.original_sha).run();
  return mediaJson({ ok: true });
 } catch (error) { return mediaError(error); }
}
