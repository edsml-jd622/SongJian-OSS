import { serviceState } from './task-notify';
import { HealthError, readHealthBody } from './health-contract';
import { z } from 'zod';
export const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;
export const MAX_DISPLAY_BYTES = 1024 * 1024;
export const photoId = z.string().uuid();
export const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const photoConfigSchema = z.object({
 origin: z.string().url().nullable(), enabled: z.boolean(), archive_enabled: z.boolean(), auto_release_enabled:z.boolean().optional(), backup_confirmed:z.literal(true).optional(),
}).strict().superRefine((data, ctx) => {
 if(data.auto_release_enabled&&(!data.enabled||!data.archive_enabled))ctx.addIssue({code:'custom',path:['auto_release_enabled'],message:'先启用照片归档和原图读取。'});
 if (!data.origin) { if (data.enabled) ctx.addIssue({ code: 'custom', path: ['origin'], message: '先填写 Tunnel HTTPS 地址。' }); return; }
 const u = new URL(data.origin);
 if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '') || !u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname) || u.hostname.includes(':') || u.hostname.endsWith('.localhost') || u.hostname.endsWith('.local')) ctx.addIssue({ code: 'custom', path: ['origin'], message: '请输入受信任的 HTTPS 主机地址，不带路径或认证信息。' });
});
export function mediaJson(body: unknown, status = 200) { return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } }); }
export function mediaError(error: unknown) { return error instanceof HealthError ? mediaJson({ error: error.message, code: error.code }, error.status) : mediaJson({ error: '照片存储暂不可用，请稍后重试。', code: 'storage_unavailable' }, 503); }
export async function binarySha(bytes: Uint8Array<ArrayBuffer>) {
 const hash = await crypto.subtle.digest('SHA-256', bytes);
 return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
export function imageSignature(bytes: Uint8Array, mime: string) {
 if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
 if (mime === 'image/png') return bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
 return mime === 'image/webp' && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP';
}
export async function boundedBytes(response: Response, max: number) {
 if (Number(response.headers.get('content-length')) > max) throw new Error('Too large');
 const reader = response.body?.getReader(); if (!reader) throw new Error('Empty body');
 let size = 0; const chunks: Uint8Array[] = [];
 try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > max) throw new Error('Too large'); chunks.push(value); } }
 finally { await reader.cancel().catch(() => {}); }
 const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; } return bytes;
}
export function validPhotoBearer(request: Request, secret?: string) {
 const value = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if (!value || !secret || !/^[a-f0-9]{64}$/.test(secret)) return false;
 let difference = 0; for (let i = 0; i < 64; i++) difference |= value.charCodeAt(i) ^ secret.charCodeAt(i); return difference === 0;
}
export type StoredPhoto = { id: string; key: string; mime: string; original_sha: string | null; original_bytes: number | null; display_key: string | null; display_sha: string | null; display_bytes: number | null; archived_sha: string | null; archived_at: string | null; cloud_original: number };
export type PhotoConfig = { origin: string | null; enabled: number; archive_enabled: number; last_seen: number | null; ready: number; free_bytes: number | null };

export async function readOriginalOrDisplay(file: StoredPhoto, bucket: R2Bucket, config: PhotoConfig | null, secret: string | undefined, preferOriginal: boolean, fetcher: typeof fetch = (input, init) => globalThis.fetch(input, init)) {
 // Probe only on an actual original read; no idle cloud heartbeat is needed.
 if(preferOriginal && config?.enabled && config.origin && secret){
  const live=await serviceState('photo',!!config.ready&&!!config.last_seen&&Date.now()-config.last_seen<90000);
  config={...config,ready:Number(live.ready),last_seen:live.ready?Date.now():config.last_seen};
 }
 let originalStatus = !preferOriginal ? 'not_requested' : !secret ? 'missing_secret' : !config?.enabled || !config.origin ? 'disabled' : !config.ready || !config.last_seen || Date.now() - config.last_seen >= 90000 ? 'offline' : !file.archived_sha || file.original_sha !== file.archived_sha ? 'unarchived' : 'fetch_error';
 if (preferOriginal && secret && config?.enabled && config.origin && config.ready && config.last_seen && Date.now() - config.last_seen < 90000 && file.archived_sha && file.original_sha === file.archived_sha) {
  try {
   // Origin is a fixed owner-configured HTTPS host; never follow redirects or
   // accept a browser-supplied URL. Only validated UUIDs address local files.
   // Workers supports manual/follow, not redirect:error. A manual 3xx is
   // rejected by the status check below, without forwarding the credential.
   const response = await fetcher(new URL('/original/' + file.id, config.origin), { headers: { Authorization: 'Bearer ' + secret }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
   originalStatus = !response.ok ? 'upstream_' + response.status : response.headers.get('content-type')?.split(';')[0] !== file.mime ? 'mime_mismatch' : response.headers.get('x-original-sha256') !== file.original_sha ? 'checksum_header_mismatch' : 'body_unavailable';
   if (originalStatus !== 'body_unavailable') { await response.body?.cancel(); throw new Error('Original unavailable'); }
   const bytes = await boundedBytes(response, MAX_ORIGINAL_BYTES);
   originalStatus = 'integrity_mismatch';
   if (bytes.byteLength !== file.original_bytes || await binarySha(bytes) !== file.original_sha || !imageSignature(bytes, file.mime)) throw new Error('Original integrity mismatch');
   return new Response(bytes, { headers: { 'Content-Type': file.mime, 'Cache-Control': 'private, no-store', 'X-Photo-Source': 'original', 'X-Content-Type-Options': 'nosniff' } });
  } catch { /* Keep the cloud display on any timeout, missing file or corruption. */ }
 }
 const key = file.display_key ?? file.key;
 const display = await bucket.get(key);
 if (!display) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
 return new Response(display.body, { headers: { 'Content-Type': file.display_key ? 'image/webp' : file.mime, 'Cache-Control': 'private, no-store', 'X-Photo-Source': file.display_key ? 'display' : 'cloud-original', 'X-Original-Status': originalStatus, 'X-Content-Type-Options': 'nosniff' } });
}

export async function handlePhotoBridge(request: Request, action: string, db: D1Database | undefined, bucket: R2Bucket | undefined, secret?: string) {
 try {
  if (!validPhotoBearer(request, secret)) throw new HealthError(401, 'invalid_token', '照片存储配对无效。');
  if (!db || !bucket) throw new HealthError(503, 'storage_unavailable', '照片存储暂不可用。');
  if (action === 'heartbeat') {
   const { json } = await readHealthBody(request, 2048);
   const data = z.object({ ready: z.boolean(), free_bytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }).strict().parse(json);
   await db.prepare('UPDATE photo_storage SET last_seen=?,ready=?,free_bytes=? WHERE id=?').bind(Date.now(), Number(data.ready), data.free_bytes, 'local').run();
   return mediaJson({ ok: true });
  }
  const config = await db.prepare('SELECT * FROM photo_storage WHERE id=?').bind('local').first<PhotoConfig>();
  if (!config?.archive_enabled) return mediaJson({ paused: true, files: [] });
  if (action === 'next') {
   const { json } = await readHealthBody(request, 4096);
   const data = z.object({ skip: z.array(photoId).max(20).default([]) }).strict().parse(json);
   const rows = await db.prepare("SELECT f.id,f.mime,f.original_sha,f.original_bytes FROM files f WHERE f.cloud_original=1 AND f.archived_at IS NULL AND f.id NOT IN (SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM records r WHERE r.image_id=f.id) LIMIT 10").bind(JSON.stringify(data.skip)).all();
   return mediaJson({ files: rows.results });
  }
  const id = photoId.parse(new URL(request.url).searchParams.get('id'));
  const file = await db.prepare('SELECT * FROM files WHERE id=?').bind(id).first<StoredPhoto>();
  if (!file || !await db.prepare('SELECT id FROM records WHERE image_id=? LIMIT 1').bind(id).first()) throw new HealthError(404, 'not_found', '照片不存在。');
  if (action === 'download') {
   if (!file.cloud_original) throw new HealthError(409, 'original_released', '云端原图已释放。');
   const original = await bucket.get(file.key); if (!original || original.size > MAX_ORIGINAL_BYTES) throw new HealthError(404, 'not_found', '原图不可用或超过当前上限。');
   const bytes = new Uint8Array(await original.arrayBuffer()), sha = await binarySha(bytes);
   if (!imageSignature(bytes, file.mime) || (file.original_sha && sha !== file.original_sha)) throw new HealthError(409, 'integrity_error', '云端原图校验失败。');
   await db.prepare('UPDATE files SET original_sha=?,original_bytes=? WHERE id=? AND cloud_original=1').bind(sha, bytes.byteLength, id).run();
   return new Response(bytes, { headers: { 'Content-Type': file.mime, 'X-Original-SHA256': sha, 'Cache-Control': 'private, no-store' } });
  }
  if (action === 'complete') {
   const sha = request.headers.get('x-original-sha256');
   if (!digestSchema.safeParse(sha).success || !file.original_sha || sha !== file.original_sha) throw new HealthError(409, 'integrity_error', '原图指纹不匹配。');
   if (request.headers.get('content-type') !== 'image/webp') throw new HealthError(415, 'webp_required', '展示图须为 WebP。');
   const bytes = await boundedBytes(new Response(request.body, { headers: request.headers }), MAX_DISPLAY_BYTES);
   if (!bytes.length || !imageSignature(bytes, 'image/webp')) throw new HealthError(400, 'invalid_display', '展示图格式无效。');
   const displaySha = await binarySha(bytes), key = 'photo-displays/' + id + '/' + displaySha;
   if (!file.cloud_original) {
    // The original archive receipt may have been lost before automatic release.
    // A matching replay acknowledges the existing archive without rewriting it.
    if (file.archived_sha !== sha || file.display_sha !== displaySha || file.display_bytes !== bytes.byteLength || !file.display_key) throw new HealthError(409, 'archive_changed', '已释放照片的归档回执不匹配。');
    const stored = await bucket.get(file.display_key);
    if (!stored || stored.size > MAX_DISPLAY_BYTES || await binarySha(new Uint8Array(await stored.arrayBuffer())) !== displaySha) throw new HealthError(409, 'display_unavailable', '已归档展示图暂不可用。');
    return mediaJson({ status: 'archived', id, original_sha256: sha, display_sha256: displaySha });
   }
   await bucket.put(key, bytes, { httpMetadata: { contentType: 'image/webp' } });
   const result = await db.prepare('UPDATE files SET display_key=?,display_sha=?,display_bytes=?,archived_sha=?,archived_at=? WHERE id=? AND original_sha=? AND cloud_original=1').bind(key, displaySha, bytes.byteLength, sha, new Date().toISOString(), id, sha).run();
   if (!result.meta.changes) throw new HealthError(409, 'archive_changed', '照片状态已改变，尚未确认本次归档。');
   return mediaJson({ status: 'archived', id, original_sha256: sha, display_sha256: displaySha });
  }
  throw new HealthError(404, 'unknown_action', '操作不存在。');
 } catch (error) {
  if (error instanceof z.ZodError) return mediaJson({ error: '请求格式无效。', code: 'invalid_input' }, 400);
  return mediaError(error);
 }
}
