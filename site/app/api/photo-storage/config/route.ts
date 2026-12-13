import { serviceState } from '@/lib/task-notify';
import { env } from '@/lib/space-env';
import { authorizeOwner as authorize } from '@/lib/owner';
import { HealthError, readHealthBody } from '@/lib/health-contract';
import { mediaJson, mediaError, photoConfigSchema, type PhotoConfig } from '@/lib/photo-storage';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const config = await env.DB.prepare('SELECT * FROM photo_storage WHERE id=?').bind('local').first<PhotoConfig>();
  const totals = await env.DB.prepare(`SELECT COUNT(*) AS total,SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END) AS archived,SUM(CASE WHEN display_key IS NOT NULL THEN 1 ELSE 0 END) AS displays,SUM(CASE WHEN cloud_original=0 AND NOT EXISTS(SELECT 1 FROM photo_release_jobs q WHERE q.file_id=files.id AND q.state='prepared') THEN 1 ELSE 0 END) AS released FROM files WHERE EXISTS(SELECT 1 FROM records WHERE image_id=files.id)`).first();
  const files = await env.DB.prepare("SELECT id,original_bytes,display_bytes,archived_at,cloud_original,(SELECT state FROM photo_release_jobs q WHERE q.file_id=files.id) AS release_state FROM files WHERE EXISTS(SELECT 1 FROM records WHERE image_id=files.id) ORDER BY archived_at DESC LIMIT 30").all();
  const live=await serviceState('photo',!!(config?.ready && config.last_seen && Date.now()-config.last_seen<90000));
  return mediaJson({ configured: !!env.PHOTO_STORAGE_SECRET, config, online: live.ready, totals, files: files.results });
 } catch (error) { return mediaError(error); }
}
export async function PATCH(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 try {
  if (!env.DB) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const { json } = await readHealthBody(request, 4096), parsed = photoConfigSchema.safeParse(json);
  if (!parsed.success) throw new HealthError(400, 'invalid_config', '请检查 HTTPS 地址；开启原图读取前需要填写地址。');
  const c = parsed.data;
  if(c.auto_release_enabled){const current=await env.DB.prepare("SELECT auto_release_enabled,auto_release_backup_confirmed_at FROM photo_storage WHERE id='local'").first<{auto_release_enabled:number;auto_release_backup_confirmed_at:string|null}>();if((!current?.auto_release_enabled||!current.auto_release_backup_confirmed_at)&&!c.backup_confirmed)return mediaJson({error:'开启前请确认小服务器原图已另有独立备份。'},400);}
  await env.DB.prepare(`INSERT INTO photo_storage (id,origin,enabled,archive_enabled,auto_release_enabled,auto_release_backup_confirmed_at)
   VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET origin=excluded.origin,enabled=excluded.enabled,archive_enabled=excluded.archive_enabled,
   auto_release_enabled=CASE WHEN excluded.enabled=0 OR excluded.archive_enabled=0 THEN 0 ELSE COALESCE(?,photo_storage.auto_release_enabled) END,
   auto_release_backup_confirmed_at=COALESCE(excluded.auto_release_backup_confirmed_at,photo_storage.auto_release_backup_confirmed_at)`)
   .bind('local',c.origin?new URL(c.origin).origin:null,Number(c.enabled),Number(c.archive_enabled),Number(!!c.auto_release_enabled),c.auto_release_enabled&&c.backup_confirmed?new Date().toISOString():null,c.auto_release_enabled===undefined?null:Number(c.auto_release_enabled)).run();
  return mediaJson({ ok: true });
 } catch (error) { return mediaError(error); }
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 try {
  if (!env.DB || !env.PHOTO_STORAGE_SECRET) throw new HealthError(503, 'not_configured', '照片存储尚未配置。');
  await env.DB.prepare('INSERT INTO photo_storage (id,archive_enabled) VALUES (?,1) ON CONFLICT(id) DO UPDATE SET archive_enabled=1').bind('local').run();
  // Explicit owner action downloads this private pairing file. It is never
  // persisted by the browser or included in a release/archive of source files.
  return new Response(JSON.stringify({ version: 1, website: new URL(request.url).origin, token: env.PHOTO_STORAGE_SECRET, port: 10759 }, null, 2), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="photo-storage-pairing.json"' } });
 } catch (error) { return mediaError(error); }
}
