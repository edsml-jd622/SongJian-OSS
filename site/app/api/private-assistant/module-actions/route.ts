import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { authorize, authorizeOwner } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { applyModuleDraft } from '@/lib/assistant-module-server';
import { foodTargetSchema, moduleActionSchema, moduleInfo, recordEditTargetSchema } from '@/lib/assistant-module-actions';
import { assistantJson } from '@/lib/private-assistant-queue';
import { undoRecordRemoval } from '@/lib/assistant-record-removal';
import { editTable, editReceipt, captureRevisionedEdit, saveTextEdit, undoOrdinaryEdit } from '@/lib/assistant-edit-undo';
import { sharedReceipt, undoLinked } from '@/lib/assistant-linked-undo';
import { shareId } from '@/lib/daily-share';

export const dynamic = 'force-dynamic';
const apply = z.object({ id: z.string().uuid(), action:z.enum(['undo','deadline']).optional() }).strict();
const resultSchema = z.object({
 appliedAt: z.number().optional(),
 appliedShareId:shareId.optional(),
 removal:z.object({undoneAt:z.number().optional()}).optional(),
 moduleDraft: z.object({ id: z.string().uuid(), action: moduleActionSchema, foodTarget:foodTargetSchema.optional(), recordEditTarget:recordEditTargetSchema.optional(), target: z.object({ id: z.string().min(1).max(64), revision: z.number().int().nonnegative(), description: z.string().optional() }).optional() }),
});

export async function POST(request: Request) {
 const denied = await authorize(request, true);
 if (denied) return denied;
 if (request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) {
  return assistantJson({ error: '私人空间已改变，请刷新页面。' }, 409);
 }
 const db = env.DB;
 if (!db) return assistantJson({ error: '私人记录暂不可用。' }, 503);
 const input = apply.safeParse(await smallBody(request).catch(() => null));
 if (!input.success) return assistantJson({ error: '请重新选择要保存的草稿。' }, 400);
 const { id } = input.data;
 const job = await db.prepare("SELECT result,created_at,expires_at FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND json_extract(sources,'$.format')='module'")
  .bind(id, Date.now()).first<{ result: string; created_at: number; expires_at:number }>();
 if (!job) return assistantJson({ error: '草稿已过期，请重新生成。',code:'draft_expired' }, 404);
 const parsed = resultSchema.safeParse(JSON.parse(job.result));
 if (!parsed.success || parsed.data.moduleDraft.id !== id) return assistantJson({ error: '这次提问没有可保存的草稿。' }, 409);
 const draft = parsed.data.moduleDraft;
 if(['photoEdit','albumOrder','albumVisibility'].includes(draft.action.kind)){
  const denied=await authorizeOwner(request,true);
  if(denied)return denied;
 }
 if(input.data.action==='deadline')return assistantJson({expiresAt:job.expires_at});
 const response=await (async():Promise<Response>=>{
  const shared=draft.action.kind==='sharedFoodCopy'||draft.action.kind==='sharedFoodReview';
  const linked=['subscriptionPayment','tripVisitsEdit','sharedFoodImport'].includes(draft.action.kind);
  if(shared){
   const prior=await sharedReceipt(draft,input.data.action==='undo');
   if(prior)return prior;
  }
  if (input.data.action==='undo') {
   if(linked)return undoLinked(db,draft,job.result);
   if (draft.action.kind!=='siteRemove') return undoOrdinaryEdit(db,draft,job.result);
   if (draft.action.object==='photo') {
    const denied=await authorizeOwner(request,true);
    if (denied) return denied;
   }
   return undoRecordRemoval(db,{...draft,action:draft.action},job.result);
  }
  const receipt = { ok: true, location: draft.recordEditTarget?.location ?? moduleInfo[draft.action.kind].location,
   ...(draft.action.kind==='siteRemove'?{undo:!parsed.data.removal?.undoneAt,restored:!!parsed.data.removal?.undoneAt}:{}),
   ...(parsed.data.appliedShareId?{sharePath:'/share/'+parsed.data.appliedShareId}:{}),
  };
  const table=editTable(draft);
  if (parsed.data.appliedAt) return ((table||linked) && await editReceipt(db,draft)) || assistantJson(receipt);
  if (table==='records' && draft.action.kind!=='photoEdit') return saveTextEdit(db,draft);
  if (table && table!=='records' && table!=='photography_settings' && draft.action.kind!=='scheduleOccurrence' && draft.action.kind!=='taskBatchEdit' && table!=='open_gym_state' && table!=='travel_visits' && table!=='favorite_foods' && table!=='meal_presets') await captureRevisionedEdit(db,draft,table);
  const result = await applyModuleDraft(db, request, draft, job.created_at);
  if (draft.action.kind==='siteRemove') {
   if (result.ok || await db.prepare("SELECT id FROM private_assistant_jobs WHERE id=? AND json_type(result,'$.removal')='object'").bind(id).first()) return assistantJson(receipt);
   return result;
  }
  if(shared){const prior=await sharedReceipt(draft);if(prior)return prior;}
  if (!result.ok) return ((table||linked) && await editReceipt(db,draft)) || result;
  if (table||linked) {
   await db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?) WHERE id=? AND json_extract(result,'$.appliedAt') IS NULL").bind(Date.now(),id).run();
   return await editReceipt(db,draft) ?? assistantJson(receipt);
  }
  if (draft.action.kind==='dailyShare') {
   const data=await result.json<{id?:unknown}>();
   const shared=shareId.safeParse(data.id);
   if (!shared.success) return assistantJson({error:'暂时无法读取分享链接。请重试。'},503);
   await db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?,'$.appliedShareId',?) WHERE id=? AND result=?")
    .bind(Date.now(),shared.data,id,job.result).run();
   return assistantJson({...receipt,sharePath:'/share/'+shared.data});
  }
  await db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?) WHERE id=? AND result=?")
   .bind(Date.now(), id, job.result).run();
  return assistantJson(receipt);
 })();
 if(!response.ok||input.data.action==='undo')return response;
 const body=await response.json<Record<string,unknown>>();
 return assistantJson({...body,expiresAt:job.expires_at},response.status);
}
