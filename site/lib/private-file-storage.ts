import { attachmentByteLimit, attachmentFilename, possessionAttachmentName } from './possessions';
import { matchesAttachment, readFileBody } from './file-body';
import { privateFileMime, type PrivateFile } from './private-files';

type Fail = (message: string, status: number) => Response;
function info(object: R2Object): PrivateFile | null {
 const metadata = object.customMetadata;
 const mime = privateFileMime(object.httpMetadata?.contentType ?? null);
 if (!metadata?.name || !mime) return null;
 return { id: object.key.slice(object.key.lastIndexOf('/') + 1), stop: metadata.stop || null,
  name: metadata.name, mime, size: object.size, uploaded: object.uploaded.toISOString() };
}

export async function readPrivateFile(bucket: R2Bucket, key: string, fail: Fail, inline = false) {
 const object = await bucket.get(key);
 const asset = object && info(object);
 if (!object || !asset) return fail('找不到附件。', 404);
 const name = encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(asset.name)))
  .replace(/['()*]/g, character => '%' + character.charCodeAt(0).toString(16));
 return new Response(object.body, { headers: {
  'Content-Type': asset.mime, 'Content-Length': String(asset.size), 'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + name,
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
 } });
}

export async function listPrivateFiles(bucket: R2Bucket, prefix: string) {
 const files: PrivateFile[] = [];
 let cursor: string | undefined;
 do {
  const options = { prefix, cursor, include: ['customMetadata', 'httpMetadata'] };
  const page = await bucket.list(options);
  for (const object of page.objects) {
   const asset = info(object);
   if (asset) files.push(asset);
  }
  cursor = page.truncated ? page.cursor : undefined;
 } while (cursor);
 return files.sort((a, b) => b.uploaded.localeCompare(a.uploaded) || a.id.localeCompare(b.id));
}

export async function removePrivateFiles(bucket: R2Bucket, prefix: string) {
 // Query from the start after each deletion so pagination cannot skip moved keys.
 for (;;) {
  const page = await bucket.list({ prefix, limit: 1000 });
  if (!page.objects.length) return;
  await bucket.delete(page.objects.map(object => object.key));
  if (!page.truncated) return;
 }
}

export async function putPrivateFile(request: Request, bucket: R2Bucket, key: string, options: {
 filenameHeader: string; stop?: string; fail: Fail; beforeStore?: () => Response | undefined;
}): Promise<Response | null> {
 const { filenameHeader, stop = '', fail, beforeStore } = options;
 let label: string;
 try { label = decodeURIComponent(request.headers.get(filenameHeader) ?? ''); }
 catch { return fail('附件文件名无效。', 400); }
 const mime = privateFileMime(request.headers.get('Content-Type'));
 if (!possessionAttachmentName.safeParse(label).success || !mime) return fail('请选择 PDF、JPG、PNG 或 WebP 文件。', 400);
 const data = await readFileBody(request, attachmentByteLimit, fail);
 if (data instanceof Response) return data;
 if (!matchesAttachment(new Uint8Array(data), mime)) return fail('文件内容与所选格式不符。', 400);
 const name = attachmentFilename(label, mime);
 const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), byte => byte.toString(16).padStart(2, '0')).join('');
 const matches = (previous: R2Object | null) => previous?.customMetadata?.digest === digest &&
  previous.customMetadata.stop === stop && previous.customMetadata.name === name && previous.httpMetadata?.contentType === mime;
 const existing = await bucket.head(key);
 if (!existing) {
  const invalid = beforeStore?.();
  if (invalid) return invalid;
  const saved = await bucket.put(key, data, { httpMetadata: { contentType: mime }, customMetadata: { name, stop, digest },
   onlyIf: { etagDoesNotMatch: '*' } });
  if (saved || matches(await bucket.head(key))) return null;
 } else if (matches(existing)) return null;
 return fail('附件编号已使用，请重新选择文件。', 409);
}
