import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { planDatabase, planJson, planError, getTravelPlan } from '@/lib/travel-plan-data';
import { activeTravelDraft } from '@/lib/travel-draft-data';
import { retainsLinkedStops } from '@/lib/travel-calendar-planning';
import { planId, travelPlan, type PlanSummary } from '@/lib/travel-plan';

export const dynamic = 'force-dynamic';
const command = z.object({ id: planId, writeId: planId, revision: z.number().int().nonnegative().nullable(), draftRevision: z.number().int().nonnegative().optional(), plan: travelPlan }).strict();

export async function GET(request: Request) {
 const db = await planDatabase(request);
 if (db instanceof Response) return db;
 const id = new URL(request.url).searchParams.get('id');
 if (id === null) {
  const rows = await db.prepare("SELECT id,title,updated_at AS updatedAt,json_array_length(payload,'$.days') AS dayCount,(SELECT min(json_extract(value,'$.date')) FROM json_each(payload,'$.days')) AS firstDate,(SELECT max(json_extract(value,'$.date')) FROM json_each(payload,'$.days')) AS lastDate FROM travel_plans ORDER BY updated_at DESC,id").all<PlanSummary>();
  return planJson(rows.results);
 }
 if (!planId.safeParse(id).success) return planError('旅行编号无效。', 400);
 const record = await getTravelPlan(db, id);
 return record ? planJson(record) : planError('找不到这份旅行计划。', 404);
}

export async function POST(request: Request) {
 const db = await planDatabase(request, true);
 if (db instanceof Response) return db;
 const parsed = command.safeParse(await smallBody(request, 220000).catch(() => null));
 if (!parsed.success) return planError('请检查标题、日期和时刻。每天最多 30 项安排，且日期不能重复。', 400);
 const { id, writeId, revision, draftRevision, plan } = parsed.data;
 const data = [plan.title, JSON.stringify(plan), writeId, new Date().toISOString(), id];
 if (draftRevision !== undefined) {
  if (revision !== null) return planError('行程草稿的版本无效。', 400);
  const stored=await activeTravelDraft(db,id);
  if(stored&&!retainsLinkedStops(stored.value.plan,plan)) return planError('请保留从原行程带入的已锁定安排。',409);
  const reference=stored?.value.plan.calendarReviewed?.reference;
  await db.prepare(`INSERT INTO travel_plans(title,payload,write_id,updated_at,id) SELECT ?,?,?,?,?
   WHERE EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>?
    AND json_extract(sources,'$.format')='travel' AND COALESCE(json_extract(result,'$.revision'),0)=?)
   AND (? IS NULL OR EXISTS(SELECT 1 FROM travel_plans WHERE id=? AND revision=?))
   ON CONFLICT(id) DO NOTHING`).bind(...data,id,Date.now(),draftRevision,reference?.tripId??null,reference?.tripId??null,reference?.revision??null).run();
  if(reference){
   const confirmed=await db.prepare('SELECT revision FROM travel_plans WHERE id=? AND write_id=?').bind(id,writeId).first();
   if(!confirmed&&!(await db.prepare('SELECT id FROM travel_plans WHERE id=? AND revision=?').bind(reference.tripId,reference.revision).first())){
    return planError('原行程已更新，请重新打开原行程并核对已订安排。',409);
   }
  }
 } else if (revision === null) {
  await db.prepare('INSERT INTO travel_plans(title,payload,write_id,updated_at,id) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(...data).run();
 } else {
  const previous=await getTravelPlan(db,id);
  if(previous&&previous.revision===revision&&!retainsLinkedStops(previous,plan)){
   return planError('请保留从原行程带入的已锁定安排。',409);
  }
  await db.prepare('UPDATE travel_plans SET title=?,payload=?,write_id=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND write_id<>?')
   .bind(...data, revision, writeId).run();
 }
 const saved = await db.prepare('SELECT revision FROM travel_plans WHERE id=? AND write_id=?').bind(id, writeId).first<{ revision: number }>();
 return saved ? planJson(saved) : planError(draftRevision === undefined
  ? '行程已在别处更新。请保留当前修改并重新打开该行程。'
  : '草稿已更新、过期或正式保存，请重新打开。', 409);
}
