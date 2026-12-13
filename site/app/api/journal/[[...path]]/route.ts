import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { journalDate, journalDocument, journalId, journalImageMax, journalWrite, type JournalEntry } from '@/lib/journal';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, {status,headers});
const error = (message: string, status: number) => json({error:message},status);
const key = (hash: string) => 'journal/images/' + hash;
const hashPattern = /^[a-f0-9]{64}$/;
const path = (request: Request) => new URL(request.url).pathname.replace(/^\/api\/journal\/?/, '').split('/').filter(Boolean);

async function readBody(request: Request, max: number) {
 if (Number(request.headers.get('content-length')) > max || !request.body) return null;
 const reader = request.body.getReader();
 const chunks: Uint8Array<ArrayBuffer>[] = [];
 let length = 0;
 try {
  for (;;) {
   const {done,value} = await reader.read();
   if (done) break;
   length += value.byteLength;
   if (length > max) return null;
   chunks.push(new Uint8Array(value));
  }
  return new Blob(chunks).arrayBuffer();
 } finally { void reader.cancel().catch(() => {}); }
}

async function gate(request: Request, write = false, image = false) {
 const denied = await authorize(request,write);
 if (denied) return error(write ? '无法写入此私人空间。' : '无法访问此私人空间。',403);
 const space = currentSpace()?.id ?? 'owner';
 if (!image && request.headers.get('X-Private-Space') !== space) return error('登录账号已改变，请刷新页面。',409);
 const {DB:db,BUCKET:bucket} = env;
 if (!db || !bucket) return error('日记存储暂不可用。',503);
 return {db,bucket};
}

export async function GET(request: Request) {
 const parts = path(request);
 const image = parts.length === 2 && parts[0] === 'media' && hashPattern.test(parts[1]);
 const access = await gate(request,false,image); if (access instanceof Response) return access;
 const {db,bucket} = access;
 if (image) {
  const file = await bucket.get(key(parts[1]));
  return file ? new Response(file.body,{headers:{...headers,'Content-Type':file.httpMetadata?.contentType ?? 'application/octet-stream','Content-Security-Policy':"default-src 'none'; sandbox"}}) : error('找不到日记图片。',404);
 }
 const id = parts[0];
 if (parts.length === 1 && journalId.test(id)) {
  const row = await db.prepare('SELECT id,date,title,content,revision FROM journal_entries WHERE id=?').bind(id).first<Omit<JournalEntry,'content'>&{content:string}>();
  return row ? json({...row,content:JSON.parse(row.content)}) : error('找不到这篇日记。',404);
 }
 if (parts.length) return error('找不到这个日记页面。',404);
 const query = new URL(request.url).searchParams;
 const day = query.get('date') ?? '', search = (query.get('q') ?? '').trim().slice(0,200);
 const beforeDay = query.get('beforeDate') ?? '', beforeId = query.get('beforeId') ?? '';
 if ((day && !journalDate(day)) || ((beforeDay || beforeId) && (!journalDate(beforeDay) || !journalId.test(beforeId)))) return error('日期或分页无效。',400);
 const rows = (await db.prepare('SELECT id,date,title,substr(plain_text,1,100) AS excerpt FROM journal_entries WHERE (?1 = \'\' OR date = ?1) AND (?2 = \'\' OR instr(lower(title),lower(?2)) > 0 OR instr(lower(plain_text),lower(?2)) > 0) AND (?3 = \'\' OR (date,id) < (?3,?4)) ORDER BY date DESC,id DESC LIMIT 41').bind(day,search,beforeDay,beforeId).all()).results;
 return json({entries:rows.slice(0,40),more:rows.length>40});
}

export async function PUT(request: Request) {
 const access = await gate(request,true); if (access instanceof Response) return access;
 const {db,bucket} = access;
 const parts = path(request);
 if (parts.length === 2 && parts[0] === 'media' && hashPattern.test(parts[1])) return putImage(request,parts[1],bucket);
 const id = parts[0];
 if (parts.length !== 1 || !journalId.test(id)) return error('日记编号无效。',400);
 const bytes = await readBody(request,750000);
 if (!bytes) return error('单篇日记正文过长。',413);
 let input, document;
 try {
  input = journalWrite.parse(JSON.parse(new TextDecoder().decode(bytes)));
  document = journalDocument(input.content);
 } catch { return error('请检查日记的日期、标题或正文格式。',400); }

 const old = await db.prepare('SELECT revision,write_id FROM journal_entries WHERE id=?').bind(id).first<{revision:number;write_id:string}>();
 if (old?.write_id === input.writeId) return json({revision:old.revision,duplicate:false});
 if (id.length === 64 && input.revision === 0 && old) return json({revision:old.revision,duplicate:true});
 if ((old?.revision ?? 0) !== input.revision) return error('另一台设备已修改这篇日记。本次编辑已保留，请先导出草稿。',409);
 if (document.images.length > 100) return error('单篇日记最多 100 张图片。',400);
 for (let start=0; start<document.images.length; start+=10) {
  const images = await Promise.all(document.images.slice(start,start+10).map(hash => bucket.head(key(hash))));
  if (images.some(image => !image)) return error('日记中有图片尚未上传。',400);
 }
 const now = new Date().toISOString(), content = JSON.stringify(document.content);
 const update = input.revision
  ? db.prepare('UPDATE journal_entries SET title=?,date=?,content=?,plain_text=?,updated_at=?,write_id=?,revision=revision+1 WHERE id=? AND revision=?').bind(input.title,input.date,content,document.plainText,now,input.writeId,id,input.revision)
  : db.prepare('INSERT INTO journal_entries (id,title,date,content,plain_text,created_at,updated_at,write_id) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,input.title,input.date,content,document.plainText,now,now,input.writeId);
 if ((await update.run()).meta.changes) return json({revision:input.revision+1,duplicate:false});
 const winner = await db.prepare('SELECT revision,write_id FROM journal_entries WHERE id=?').bind(id).first<{revision:number;write_id:string}>();
 if (winner?.write_id === input.writeId) return json({revision:winner.revision,duplicate:false});
 if (winner && !input.revision && id.length === 64) return json({revision:winner.revision,duplicate:true});
 return error('另一台设备已修改这篇日记。本次编辑已保留，请先导出草稿。',409);
}

async function putImage(request: Request, hash: string, bucket: R2Bucket) {
 const type = request.headers.get('content-type');
 const data = await readBody(request,journalImageMax);
 if (!data?.byteLength) return error('请上传 20 MB 内的日记图片。',413);
 const b = new Uint8Array(data), ascii = (start: number, end: number) => new TextDecoder().decode(b.slice(start,end));
 const jpeg = type === 'image/jpeg' && b[0] === 255 && b[1] === 216 && b[2] === 255;
 const png = type === 'image/png' && [137,80,78,71,13,10,26,10].every((byte,i)=>b[i]===byte);
 const webp = type === 'image/webp' && ascii(0,4) === 'RIFF' && ascii(8,12) === 'WEBP';
 if (!(jpeg || png || webp)) return error('请上传有效的 JPG、PNG 或 WebP。',400);
 const actual = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if (actual !== hash) return error('图片校验失败。',400);
 await bucket.put(key(hash),data,{httpMetadata:{contentType:type!}});
 return json({src:'/api/journal/media/' + hash});
}

export async function DELETE(request: Request) {
 const access = await gate(request,true); if (access instanceof Response) return access;
 const {db,bucket} = access;
 const parts = path(request), revision = Number(new URL(request.url).searchParams.get('revision'));
 if (parts.length !== 1 || !journalId.test(parts[0]) || !Number.isSafeInteger(revision) || revision < 1) return error('日记编号或版本无效。',400);
 const result = await db.prepare('DELETE FROM journal_entries WHERE id=? AND revision=?').bind(parts[0],revision).run();
 return result.meta.changes ? json({ok:true}) : error('日记已经变更，请刷新后重试。',409);
}
