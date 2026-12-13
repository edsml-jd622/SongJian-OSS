import { getDb } from '@/db';
import { records, analysisJobs, files } from '@/db/schema';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { authorize } from '@/lib/owner';
import { recordPatchSchema, recordRevision } from '@/lib/record';
import { mealEditSchema, totals } from '@/lib/meal';
import { smallBody } from '@/lib/bridge';
import { compositionTotals } from '@/lib/meal-composition';
import { mediaKind } from '@/lib/media-library';
export const dynamic = 'force-dynamic';
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const denied = await authorize(request, true); if (denied) return denied;
 const { id } = await params;
 const current = (await getDb().select().from(records).where(eq(records.id, id)))[0];
 if (!current) return Response.json({ error: '记录不存在。' }, { status: 404 });
 let data; try { data = recordPatchSchema.extend({ foods: mealEditSchema.optional() }).refine(value => Object.keys(value).some(key => key !== 'expected' && key !== 'expectedImageId')).parse(await smallBody(request)); } catch { return Response.json({ error: '请检查标题、日期、时长及营养数值，填写内容无效或超出上限。' }, { status: 400 }); }
 if (data.expected && data.expected !== await recordRevision(current)) return Response.json({ error: '记录已更新，请关闭编辑面板并重新打开后再修改。' }, { status: 409 });
 if(current.kind==='photo'&&(data.photo||data.title!==undefined||data.status!==undefined))return Response.json({error:'摄影作品使用自动编号，请在专辑中管理照片。'},{status:400});
 if (data.published !== undefined && current.kind !== 'photo') return Response.json({ error: '个人记录不能公开。' }, { status: 400 });
 if (data.photo && current.kind !== 'photo') return Response.json({ error: '只有摄影作品可以设置分类和标签。' }, { status: 400 });
 if (data.energyKcal !== undefined && current.kind !== 'fitness') return Response.json({ error: '运动消耗只能填写在训练记录中。' }, { status: 400 });
 if (data.minutes !== undefined && !['fitness', 'study'].includes(current.kind)) return Response.json({ error: '时长只能填写在训练或学习记录中。' }, { status: 400 });
 if (data.mediaRating !== undefined && !mediaKind(current.kind)) return Response.json({error:'评分仅用于文娱记录。'},{status:400});
 if ((data.imageId !== undefined || data.expectedImageId !== undefined) && !mediaKind(current.kind)) return Response.json({error:'封面仅用于文娱记录。'},{status:400});
 if (data.expectedImageId !== undefined && data.expectedImageId !== current.imageId) return Response.json({error:'封面已更新，请重新打开记录后再修改。'},{status:409});
 if (data.imageId && !(await getDb().select({id:files.id}).from(files).where(eq(files.id,data.imageId))).length) return Response.json({error:'图片不存在。'},{status:400});
 const protectAnalysis = current.kind === 'meal' && (data.notes !== undefined || data.foods !== undefined || data.status !== undefined);
 if (protectAnalysis) {
  const job = (await getDb().select().from(analysisJobs).where(eq(analysisJobs.id, id)))[0];
  if (job && ['queued', 'processing'].includes(job.state)) return Response.json({ error: '分析排队或进行中，只能修改标题和日期。请等待分析结束后再修改说明、状态或营养。' }, { status: 409 });
 }
 const detail = JSON.parse(current.detail);
 if(detail.training&&Object.keys(data).some(key=>!['energyKcal','expected'].includes(key)))return Response.json({error:'请在训练详情中编辑结构化训练。'},{status:409});
 if (detail.composition && (data.foods || (data.status === '已完成' && (detail.mealLibraryPending?.length || detail.composition.proposals !== undefined || !compositionTotals(detail.composition.entries))))) return Response.json({ error: '请在“调整这一餐”中确认食物与数量；单位营养请在食物库编辑。' }, { status: 400 });
 if (data.foods) {
  if (current.kind !== 'meal' || !detail.analysis) return Response.json({ error: '只有已有分析的饮食可以编辑食物。' }, { status: 400 });
  const job = (await getDb().select().from(analysisJobs).where(eq(analysisJobs.id, id)))[0];
  if (job && ['queued', 'processing'].includes(job.state)) return Response.json({ error: '请等待分析完成后再修改。' }, { status: 409 });
  detail.analysis = { ...detail.analysis, foods: data.foods, ...totals(data.foods) };
 }
 if (data.photo) Object.assign(detail, data.photo);
 if (data.mediaRating !== undefined) detail.media = { ...detail.media, rating: data.mediaRating };
 if (data.notes !== undefined) detail.notes = data.notes;
 if (data.minutes !== undefined) detail.minutes = data.minutes;
 if (data.energyKcal === null) delete detail.energyKcal;
 else if (data.energyKcal !== undefined) detail.energyKcal = data.energyKcal;
 const changed = await getDb().update(records).set({
  ...(data.title !== undefined ? { title: data.title } : {}), ...(data.date !== undefined ? { date: data.date } : {}),
  ...(data.status !== undefined ? { status: data.status } : {}), ...(data.published !== undefined ? { published: Number(data.published) } : {}),
  ...(data.imageId !== undefined ? { imageId: data.imageId } : {}),
  ...((data.foods || data.photo || data.energyKcal !== undefined || data.notes !== undefined || data.minutes !== undefined || data.mediaRating !== undefined) ? { detail: JSON.stringify(detail) } : {}),
 }).where(and(eq(records.id, id), eq(records.title, current.title), eq(records.date, current.date), eq(records.status, current.status), eq(records.detail, current.detail), eq(records.published, current.published),
  data.imageId !== undefined || data.expectedImageId !== undefined ? (current.imageId === null ? isNull(records.imageId) : eq(records.imageId,current.imageId)) : undefined,
  protectAnalysis ? sql`NOT EXISTS (SELECT 1 FROM analysis_jobs WHERE id = ${id} AND state IN ('queued', 'processing'))` : undefined,
 )).returning({ id: records.id });
 if (!changed.length) return Response.json({ error: '记录或分析任务已更新，请重新打开记录后再修改。' }, { status: 409 });
 return Response.json({ ok: true });
}
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const denied = await authorize(request, true); if (denied) return denied;
 const { id } = await params;
 const current=(await getDb().select().from(records).where(eq(records.id,id)))[0];
 if(current?.kind==='photo')return Response.json({error:'请在专辑中删除照片。'},{status:400});
 await getDb().batch([getDb().update(analysisJobs).set({ state: 'cancelled', updatedAt: new Date().toISOString() }).where(eq(analysisJobs.id,id)), getDb().delete(records).where(eq(records.id,id))]);
 return Response.json({ ok: true });
}
