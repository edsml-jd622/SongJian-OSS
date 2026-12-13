import { withAttachmentWrite } from '@/lib/assistant-attachment-holds';
import { organizerId } from '@/lib/life-organizer';
import { organizerDatabase, organizerFail, organizerJson, petExists, petFilePrefix } from '@/lib/life-organizer-data';
import { listPrivateFiles, putPrivateFile, readPrivateFile } from '@/lib/private-file-storage';
import { env } from '@/lib/space-env';

export const dynamic = 'force-dynamic';

async function access(request: Request, write = false) {
 const db = await organizerDatabase(request, write);
 if (db instanceof Response) return db;
 const params = new URL(request.url).searchParams;
 const pet = organizerId.safeParse(params.get('pet'));
 const file = params.get('file');
 if (!pet.success || (file !== null && !organizerId.safeParse(file).success)) return organizerFail('宠物或附件编号无效。', 400);
 if (!(await petExists(db, pet.data))) return organizerFail('找不到这个宠物档案。', 404);
 const bucket = env.BUCKET;
 if (!bucket) return organizerFail('宠物附件存储暂不可用。', 503);
 return { bucket, db, pet: pet.data, file, prefix: petFilePrefix(pet.data) };
}

export async function GET(request: Request) {
 const ctx = await access(request);
 if (ctx instanceof Response) return ctx;
 return ctx.file ? readPrivateFile(ctx.bucket, ctx.prefix + ctx.file, organizerFail) :
  organizerJson(await listPrivateFiles(ctx.bucket, ctx.prefix));
}

export async function PUT(request: Request) {
 const ctx = await access(request, true);
 if (ctx instanceof Response) return ctx;
 return withAttachmentWrite(ctx.db,ctx.prefix,async()=>{
  if(!await petExists(ctx.db,ctx.pet))return organizerFail('记录已删除。',404);
 if (!ctx.file) return organizerFail('附件编号无效。', 400);
 const key = ctx.prefix + ctx.file;
 const failure = await putPrivateFile(request, ctx.bucket, key, { filenameHeader: 'X-Attachment-Filename', fail: organizerFail });
 if (failure) return failure;
 if (!(await petExists(ctx.db, ctx.pet))) {
  await ctx.bucket.delete(key);
  return organizerFail('宠物档案已删除。', 404);
 }
 return organizerJson({ ok: true });
 });
}

export async function DELETE(request: Request) {
 const ctx = await access(request, true);
 if (ctx instanceof Response) return ctx;
 return withAttachmentWrite(ctx.db,ctx.prefix,async()=>{
  if(!await petExists(ctx.db,ctx.pet))return organizerFail('记录已删除。',404);
 if (!ctx.file) return organizerFail('请选择要删除的附件。', 400);
 await ctx.bucket.delete(ctx.prefix + ctx.file);
 return organizerJson({ ok: true });
 });
}
