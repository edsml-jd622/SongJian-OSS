import { env } from '@/lib/space-env';
import { getDb } from '@/db';
import { files } from '@/db/schema';
import { authorize } from '@/lib/owner';
import { binarySha } from '@/lib/photo-storage';
import { compressDisplay } from '@/lib/compress-image';
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 if (!env.BUCKET) return Response.json({ error: '图片存储暂不可用。' }, { status: 503 });
 const max = 20 * 1024 * 1024, overhead = 3 * 1024 * 1024;
 if (Number(request.headers.get('content-length')) > max + overhead) return Response.json({ error: '图片请小于 20 MB。' }, { status: 413 });
 const reader = request.body?.getReader(); if (!reader) return Response.json({ error: '没有图片。' }, { status: 400 });
 const parts: Uint8Array<ArrayBuffer>[] = []; let size = 0;
 while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > max + overhead) { await reader.cancel(); return Response.json({ error: '图片请小于 20 MB。' }, { status: 413 }); } parts.push(new Uint8Array(value)); }
 let form; try { form = await new Response(new Blob(parts), { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData(); } catch { return Response.json({ error: '上传格式无效。' }, { status: 400 }); }
 const file = form.get('file');
 if (!(file instanceof File) || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > max || !file.size) return Response.json({ error: '请上传 20 MB 内的 JPG、PNG 或 WebP。' }, { status: 400 });
 const bytes = new Uint8Array(await file.arrayBuffer());
 const valid = file.type === 'image/jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : file.type === 'image/png' ? bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 : new TextDecoder().decode(bytes.slice(0,4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8,12)) === 'WEBP';
 if (!valid) return Response.json({ error: '图片内容与格式不匹配。' }, { status: 400 });
 const preview = form.get('preview');
 if (preview instanceof File && (preview.size > 2 * 1024 * 1024 || preview.type !== 'image/jpeg')) return Response.json({ error: '照片预览无效。' }, { status: 400 });
 let display: Uint8Array<ArrayBuffer>;
 try { display = compressDisplay(bytes, preview instanceof File ? new Uint8Array(await preview.arrayBuffer()) : undefined); }
 catch { return Response.json({ error: '照片无法压缩，请重新选择有效的图片。' }, { status: 400 }); }
 const id = crypto.randomUUID(), key = 'images/' + id, displayKey = 'photo-displays/' + id + '/upload';
 await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: file.type } });
 try {
  await env.BUCKET.put(displayKey, display, { httpMetadata: { contentType: 'image/webp' } });
  await getDb().insert(files).values({ id, key, mime: file.type, originalSha: await binarySha(bytes), originalBytes: bytes.byteLength, displayKey, displaySha: await binarySha(display), displayBytes: display.byteLength });
 } catch (e) { await env.BUCKET.delete([key, displayKey]); throw e; }
 return Response.json({ id }, { status: 201 });
}
