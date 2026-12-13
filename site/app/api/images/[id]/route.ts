import { env } from '@/lib/space-env';
import { getDb } from '@/db';
import { files } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { isSpaceMember } from '@/lib/owner';
import { photoId, readOriginalOrDisplay, type PhotoConfig, type StoredPhoto } from '@/lib/photo-storage';
import { imageWidth, resizeDisplay } from '@/lib/image-variant';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const { id } = await params;
 if (!photoId.safeParse(id).success) return new Response('Not found', { status: 404 });
 const published = env.DB?await env.DB.prepare("SELECT r.id FROM records r,photography_settings p,json_each(p.value,'$.series') a,json_each(a.value,'$.photoIds') member WHERE p.id='main' AND r.image_id=? AND r.kind='photo' AND r.published=1 AND json_extract(a.value,'$.published')=1 AND member.value=r.id LIMIT 1").bind(id).first():null;
 if (!published && !(await isSpaceMember())) return new Response('Not found', { status: 404 });
 const file = (await getDb().select().from(files).where(eq(files.id, id)))[0];
 if (!file || !env.BUCKET) return new Response('Not found', { status: 404 });
 const url = new URL(request.url), width = imageWidth(url.searchParams.get('width'));
 if (width && url.searchParams.get('quality') !== 'original' && file.displayKey && file.displaySha) {
  // Authorization above runs on EVERY request, including cache hits. Internal
  // derived bytes never become a publicly cached URL after a photo is withdrawn.
  const cacheKey = new Request(new URL('/__image-variants/v1/' + file.displaySha + '/' + width, url.origin));
  const cache = (caches as unknown as { default: Cache }).default;
  let variant = await cache.match(cacheKey);
  if (!variant) {
   const display = await env.BUCKET.get(file.displayKey);
   if (display && display.size <= 1024 * 1024) {
    try {
     const bytes = resizeDisplay(new Uint8Array(await display.arrayBuffer()), width);
     if (bytes) {
      variant = new Response(bytes, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400' } });
      await cache.put(cacheKey, variant.clone());
     }
    } catch { /* Legacy/invalid previews keep the existing display fallback. */ }
   }
  }
  if (variant) {
   const headers = new Headers(variant.headers);
   headers.set('Cache-Control', 'private, no-store'); headers.set('X-Content-Type-Options', 'nosniff'); headers.set('X-Photo-Source', 'display-variant');
   return new Response(variant.body, { headers });
  }
 }
 const config = new URL(request.url).searchParams.get('quality') === 'original' && env.DB ? await env.DB.prepare('SELECT * FROM photo_storage WHERE id=?').bind('local').first<PhotoConfig>() : null;
 const stored: StoredPhoto = { id: file.id, key: file.key, mime: file.mime, original_sha: file.originalSha, original_bytes: file.originalBytes, display_key: file.displayKey, display_sha: file.displaySha, display_bytes: file.displayBytes, archived_sha: file.archivedSha, archived_at: file.archivedAt, cloud_original: file.cloudOriginal };
 return readOriginalOrDisplay(stored, env.BUCKET, config, env.PHOTO_STORAGE_SECRET, new URL(request.url).searchParams.get('quality') === 'original');
}
