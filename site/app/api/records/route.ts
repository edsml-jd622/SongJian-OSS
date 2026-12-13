import { getDb } from '@/db';
import { records, files } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { authorize } from '@/lib/owner';
import { recordSchema } from '@/lib/record';
import { currentSpace } from '@/lib/space-context.mjs';
import { mediaKind } from '@/lib/media-library';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 return Response.json(await getDb().select().from(records).orderBy(desc(records.date), desc(records.createdAt)), { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 if (Number(request.headers.get('content-length')) > 100000) return Response.json({ error: '内容过长。' }, { status: 413 });
 let input; try { input = recordSchema.safeParse(await request.json()); } catch { return Response.json({ error: '数据格式错误。' }, { status: 400 }); }
 if (!input.success) return Response.json({ error: '请检查标题、日期和分析结果的格式。' }, { status: 400 });
 const {mediaRequestId,...data} = input.data;
 if(data.kind==='photo')return Response.json({error:'请在摄影专辑中批量上传照片。'},{status:400});
 if (data.published) return Response.json({ error: '个人记录不能公开。' }, { status: 400 });
 if (data.kind !== 'meal' && data.detail.analysis) return Response.json({ error: '分析结果仅用于饮食。' }, { status: 400 });
 if (data.kind !== 'fitness' && data.detail.energyKcal !== undefined) return Response.json({ error: '运动消耗仅用于训练记录。' }, { status: 400 });
 const media = data.detail.media;
 if (media && new Date(data.date+'T00:00:00Z').toISOString().slice(0,10)!==data.date) return Response.json({error:'作品记录日期无效。'},{status:400});
 if ((media || mediaRequestId) && !mediaKind(data.kind)) return Response.json({error:'作品资料仅用于文娱记录。'},{status:400});
 if (media?.item && (media.item.category==='tv'?'movie':media.item.category)!==data.kind) return Response.json({error:'作品分类与记录类型不匹配。'},{status:400});
 if (data.imageId && !(await getDb().select().from(files).where(eq(files.id, data.imageId))).length) return Response.json({ error: '图片不存在。' }, { status: 400 });
 const stableKey=media?.item ? ['neodb',media.item.category,media.item.id] : mediaRequestId ? ['manual-media',mediaRequestId] : null;
 const id=stableKey ? await scopedMediaId(stableKey) : crypto.randomUUID();
 const record = { ...data, detail: JSON.stringify(data.detail), published: Number(data.published), id, createdAt: new Date().toISOString() };
 if (stableKey) {
  const inserted = await getDb().insert(records).values(record).onConflictDoNothing({target:records.id}).returning({id:records.id});
  if (!inserted.length) {
   if (media?.item) return Response.json({error:'这件作品已在你的收藏中。'},{status:409});
   const existing=await getDb().select().from(records).where(eq(records.id,id)).get();
   if (existing && ['kind','title','date','status','detail','imageId'].every(field=>existing[field as keyof typeof existing]===record[field as keyof typeof record])) return Response.json(existing);
   return Response.json({error:'这次新增已保存，请在收藏中打开记录后修改。'},{status:409});
  }
 } else await getDb().insert(records).values(record);
 return Response.json(record, { status: 201 });
}

async function scopedMediaId(parts: string[]) {
 const key = [currentSpace()?.id ?? 'owner',...parts].join(':');
 const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)));
 bytes[6]=(bytes[6]&15)|128;
 bytes[8]=(bytes[8]&63)|128;
 const hex=[...bytes.slice(0,16)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}