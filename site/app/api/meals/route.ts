import { env } from '@/lib/space-env';
import { z } from 'zod';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { recordPatchSchema, recordRevision } from '@/lib/record';
import { compositionSchema, compositionTotals, foodDefinitionSchema, foodRevision, fromLegacy, nutritionFillTarget, type SavedComposition } from '@/lib/meal-composition';

import { appendReceipt } from '@/lib/assistant-append-undo';
export const dynamic = 'force-dynamic';
const sharedRefsSchema = z.record(z.string().uuid(), z.string().uuid()).refine(refs => Object.keys(refs).length <= 30);
const libraryNotes = z.array(z.string().trim().min(1).max(1500)).max(750);
const inputSchema = z.object({ id: z.string().uuid(), title: z.string().trim().min(1).max(200), date: recordPatchSchema.shape.date.unwrap(), notes: z.string().max(10000), composition: compositionSchema, sharedFoodRefs: sharedRefsSchema.optional(), analyze: z.boolean(), aiEnabled:z.boolean().optional(), reanalyze: z.boolean().optional(), editorVersion: z.literal(2).optional(), assistantAppend:z.object({id:z.string().uuid(),entries:z.array(z.string().uuid()).max(30)}).strict().optional(), libraryPending: libraryNotes.optional(), libraryEstimate: libraryNotes.optional(), resolveLibraryPending: z.literal(true).optional(), coverImageId: z.string().uuid().nullable().optional(), expected: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict();
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 const parsed = inputSchema.safeParse(await smallBody(request).catch(() => null));
 if (!parsed.success) return Response.json({ error: '请检查标题、日期、食物数量和营养上限。' }, { status: 400 });
 if (!env.DB) return Response.json({ error: '数据库不可用。' }, { status: 503 });
 const data = parsed.data, db = env.DB;
 if(data.analyze&&data.aiEnabled===false)return Response.json({error:'AI 开关已关闭，不能同时提交分析。'},{status:400});
 if (data.editorVersion === 2 && !data.assistantAppend && !['早餐','午餐','晚餐','加餐'].includes(data.title)) return Response.json({ error:'请选择早餐、午餐、晚餐或加餐。' }, { status:400 });
 if(data.assistantAppend){
  const receipt=await appendReceipt(db,data.assistantAppend.id,data.id);
  if(receipt)return receipt;
 }
 const raw = await db.prepare('SELECT * FROM records WHERE id=?').bind(data.id).first<{ id: string; kind: string; title: string; date: string; status: string; detail: string; image_id: string | null; published: number; created_at: string }>();
 const requestHash = await foodRevision(JSON.stringify(data));
 if (raw?.kind === 'meal' && JSON.parse(raw.detail).mealRequestHash === requestHash) return Response.json({ id: data.id, duplicate: true });
 if (raw && (raw.kind !== 'meal' || !data.expected || await recordRevision(raw) !== data.expected)) return Response.json({ error: '记录已更新，请重新打开后再修改。' }, { status: 409 });
 if (!raw && data.expected) return Response.json({ error: '记录不存在或已删除。' }, { status: 409 });
 const job = await db.prepare('SELECT state FROM analysis_jobs WHERE id=?').bind(data.id).first<{ state: string }>();
 if (job && ['queued', 'processing'].includes(job.state)) return Response.json({ error: '请等待分析结束后再修改这一餐。' }, { status: 409 });
 const old = raw ? JSON.parse(raw.detail) : {}, previous: SavedComposition | undefined = old.composition;
 if(data.assistantAppend&&(data.coverImageId!==undefined||!raw||!data.expected||data.title!==raw.title||data.date!==raw.date||data.reanalyze||
  data.assistantAppend.entries.some(id=>!data.composition.entries.some(entry=>entry.id===id)))) {
  return Response.json({error:'请重新打开要追加的原餐食。'},{status:409});
 }
 const appendIds=data.assistantAppend?new Set(data.assistantAppend.entries):null;
 const savedRefs = sharedRefsSchema.safeParse(old.sharedFoodRefs);
 const referenceSource = data.sharedFoodRefs ?? (savedRefs.success ? savedRefs.data : {});
 const sharedFoodRefs = Object.fromEntries(data.composition.entries.flatMap(entry => entry.foodId === null && referenceSource[entry.id] ? [[entry.id, referenceSource[entry.id]]] : []));
 // Keep catalog IDs in private record metadata so meal snapshots retain their established format.
 old.sharedFoodRefs = Object.keys(sharedFoodRefs).length ? sharedFoodRefs : undefined;
 if (data.reanalyze && (!raw || !data.analyze || data.editorVersion !== 2)) return Response.json({ error:'重新分析仅适用于已保存的餐食。' }, { status:400 });
 const manualEntryIds = data.composition.entries.filter(entry => {
  const before = previous?.entries.find(item => item.id === entry.id);
  return entry.foodId !== null || (old.mealManualEntryIds || []).includes(entry.id) || (before ? JSON.stringify(before) !== JSON.stringify(entry) : previous !== undefined || !data.reanalyze);
 }).map(entry => entry.id);
 const analysisInput = appendIds ? {...data.composition,analysisImageIds:[],entries:data.composition.entries.filter(entry=>appendIds.has(entry.id))} : { ...data.composition, entries: data.composition.entries.map(entry => data.reanalyze && !manualEntryIds.includes(entry.id) ? { ...entry, food:{ ...entry.food, nutrition:null } } : entry) };
 const library = await db.prepare('SELECT id,food FROM favorite_foods').all<{ id: string; food: string }>();
 // Legacy clients keep their unit-nutrition guard. V2 owner edits a meal-only
 // snapshot; all definition/portion/photo validation still applies.
 for (const entry of data.composition.entries) {
  if (data.editorVersion === 2) continue; // Owner-authored meal snapshot; never writes favorite_foods.
  const existing = previous?.entries.find(item => item.id === entry.id);
  const stored = entry.foodId ? library.results.find(item => item.id === entry.foodId) : undefined;
  const definition = stored ? JSON.parse(stored.food) : undefined;
  const normalized = definition ? (foodDefinitionSchema.safeParse(definition).success ? definition : fromLegacy(definition)) : undefined;
  const source = existing?.food ?? normalized ?? previous?.proposals?.find(item => JSON.stringify(item.food) === JSON.stringify(entry.food))?.food;
  const confirmedFill = existing && previous?.proposals?.some(proposal => nutritionFillTarget(proposal, [existing]) && JSON.stringify({ ...existing.food, nutrition: proposal.food.nutrition }) === JSON.stringify(entry.food));
  if ((!confirmedFill && (!source || JSON.stringify(source) !== JSON.stringify(entry.food))) || (existing && existing.foodId !== entry.foodId)) return Response.json({ error: '食物已更新或单位营养被修改，请重新从食物库添加；单位营养请在食物库编辑。' }, { status: 409 });
 }
 if (data.analyze && !data.reanalyze && !data.notes.trim() && !data.composition.analysisImageIds.length && !data.composition.entries.some(entry => entry.food.nutrition === null)) return Response.json({ error: '请提供需要 AI 补全的文字、照片或营养待估算的食物。' }, { status: 400 });
 const imageIds = [...new Set([...data.composition.analysisImageIds, ...(data.coverImageId ? [data.coverImageId] : []), ...data.composition.entries.flatMap(entry => entry.food.coverImageId ? [entry.food.coverImageId] : [])])];
 for (const id of imageIds) {
  const file = await db.prepare('SELECT key,display_key FROM files WHERE id=?').bind(id).first<{ key: string; display_key: string | null }>();
  const image = file && env.BUCKET ? await env.BUCKET.head(file.display_key ?? file.key) : null;
  if (!image || (data.composition.analysisImageIds.includes(id) && image.size > 4 * 1024 * 1024)) return Response.json({ error: '照片不存在或超过分析大小上限。' }, { status: 400 });
 }
 if (data.analyze && !env.BRIDGE_TOKEN_SHA256) return Response.json({ error: 'AI 中转尚未配置，可以先保存这一餐。' }, { status: 503 });
 const now = new Date().toISOString(), nonce = crypto.randomUUID();
 const pendingNotes: string[] = data.resolveLibraryPending ? [] : data.libraryPending ?? old.mealLibraryPending ?? [];
 const estimateNotes = data.libraryEstimate ?? (pendingNotes.length ? pendingNotes : undefined);
 const detail = JSON.stringify({ ...old, mealAiEnabled:data.aiEnabled??(data.analyze&&!data.assistantAppend?true:old.mealAiEnabled??false), mealRequestHash: requestHash, assistantMealAppendIds:data.assistantAppend?[...(old.assistantMealAppendIds??[]),data.assistantAppend.id].slice(-64):old.assistantMealAppendIds, mealAppendAnalysis:data.analyze&&appendIds?true:undefined, mealAppendPendingBefore:data.analyze&&appendIds?(old.mealLibraryPending?.length??0):undefined, mealManualEntryIds: data.editorVersion === 2 ? manualEntryIds : old.mealManualEntryIds, mealAnalysisInput: data.analyze && data.editorVersion === 2 ? analysisInput : undefined, mealLibraryPending: pendingNotes.length ? pendingNotes : undefined, mealLibraryEstimate: data.analyze ? estimateNotes : undefined, mealReanalyzing: data.reanalyze === true, notes: data.notes, minutes: data.assistantAppend?old.minutes??0:0, category: data.assistantAppend?old.category??'日常':'日常', analysis: undefined, research: data.analyze && !data.reanalyze && !data.assistantAppend ? undefined : old.research, composition: { ...data.composition, ...((!data.analyze || data.reanalyze || data.assistantAppend) && previous?.assumptions ? { assumptions: previous.assumptions, entryReasons: previous.entryReasons } : {}) }, ...(data.analyze ? { mealCompositionVersion: 1, mealNutritionEstimatesVersion: 1, mealWebSearchVersion: 1, ...(data.editorVersion === 2 ? { mealAutoApplyVersion: 1 } : {}), taskNonce: nonce } : {}) });
 const status = pendingNotes.length ? '进行中' : (!data.analyze && !data.composition.entries.length) || ((!data.analyze || data.reanalyze) && compositionTotals(data.composition.entries)) ? '已完成' : '进行中';
 const write = raw
  ? db.prepare("UPDATE records SET title=?,date=?,status=?,detail=? WHERE id=? AND detail=? AND title=? AND date=? AND status=? AND image_id IS ? AND published=? AND created_at=? AND NOT EXISTS (SELECT 1 FROM assistant_append_receipts WHERE id=?) AND NOT EXISTS (SELECT 1 FROM analysis_jobs WHERE id=? AND state IN ('queued','processing'))").bind(data.title, data.date, status, detail, data.id, raw.detail, raw.title, raw.date, raw.status, raw.image_id,raw.published,raw.created_at,data.assistantAppend?.id??null,data.id)
  : db.prepare('INSERT INTO records (id,kind,title,date,status,detail,image_id,published,created_at) VALUES (?,\'meal\',?,?,?,?,NULL,0,?) ON CONFLICT(id) DO NOTHING').bind(data.id, data.title, data.date, status, detail, now);
 const statements = [write];
 if(raw&&data.assistantAppend){
  const jobFields=['image_id','state','attempts','lease_token','lease_until','error','created_at','updated_at'];
  statements.push(db.prepare(`INSERT INTO assistant_append_receipts(id,meal,before_detail,before_status,before_job,after_detail,after_status,title,date,image,published,created)
   SELECT ?,?,?,?,(SELECT json_object(${jobFields.map(f=>"'"+f+"',"+f).join(',')}) FROM analysis_jobs WHERE id=?),?,?,?,?,?,?,? WHERE changes()=1`)
   .bind(data.assistantAppend.id,data.id,raw.detail,raw.status,data.id,detail,status,raw.title,raw.date,data.coverImageId===undefined?raw.image_id:data.coverImageId,raw.published,raw.created_at));
 }
 if (data.coverImageId !== undefined) statements.push(db.prepare('UPDATE records SET image_id=? WHERE id=? AND detail=?').bind(data.coverImageId, data.id, detail));
 if (data.analyze) statements.push(db.prepare("INSERT INTO analysis_jobs (id,image_id,state,attempts,created_at,updated_at) SELECT id,?,'queued',0,?,? FROM records WHERE id=? AND detail=? ON CONFLICT(id) DO UPDATE SET image_id=excluded.image_id,state='queued',attempts=0,lease_token=NULL,lease_until=NULL,error=NULL,updated_at=excluded.updated_at WHERE analysis_jobs.state NOT IN ('queued','processing')").bind(data.composition.analysisImageIds[0] ?? '', now, now, data.id, detail));
 else statements.push(db.prepare("UPDATE analysis_jobs SET state='cancelled',error=NULL,updated_at=? WHERE id=? AND state='failed' AND EXISTS (SELECT 1 FROM records WHERE id=? AND detail=?)").bind(now, data.id, data.id, detail));
 const result = await db.batch(statements);
 if (!result[0].meta.changes) return Response.json({ error: '记录或分析任务已更新，请重新打开后再修改。' }, { status: 409 });
 return Response.json({ id: data.id, state: data.analyze ? 'queued' : status }, { status: raw ? 200 : 201 });
}
