import { z } from 'zod';
import { POST as saveMeal } from '@/app/api/meals/route';
import { smallBody } from '@/lib/bridge';
import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { mealPortionWrite, mealRemovalWrite } from '@/lib/assistant-meal-portion';
import { saveMealPortion, undoMealPortion } from '@/lib/assistant-meal-portion-server';
import { compositionSchema } from '@/lib/meal-composition';
import { recordRevision } from '@/lib/record';
import { appendBase, type AssistantAppendRow } from '@/lib/assistant-meal-append';
import { resolveAssistantMealLibrary, stageMeasuredMealAdditions } from '@/lib/assistant-meal-library';
import { assistantMealInput, assistantMealTarget, fitnessPlanOutput } from '@/lib/assistant-health-actions';
import { saveFitnessPlan } from '@/lib/assistant-fitness-server';
import { assistantJson } from '@/lib/private-assistant-queue';

import { appendReceipt, undoAppend } from '@/lib/assistant-append-undo';
export const dynamic = 'force-dynamic';

const input = z.discriminatedUnion('action', [
 mealPortionWrite,
 mealRemovalWrite,
 z.object({action:z.literal('undo-append'),id:z.string().uuid(),mealId:z.string().uuid()}).strict(),
 z.object({action:z.literal('undo-meal-portion'),id:z.string().uuid(),mealId:z.string().uuid()}).strict(),
 z.object({ action: z.literal('meal'), data: assistantMealInput, libraryReceipt: z.string().regex(/^[a-f0-9]{64}$/).optional(), appendTarget: assistantMealTarget.pick({id:true,revision:true}).optional() }).strict(),
 z.object({ action: z.literal('meal-preview'), id: z.string().uuid(), notes: z.string().trim().min(1).max(1500) }).strict(),
 z.object({ action: z.literal('fitness'), id: z.string().uuid() }).strict(),
]);

export async function POST(request: Request) {
 const denied = await authorize(request, true);
 if (denied) return denied;
 if (request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) {
  return assistantJson({ error: '私人空间已改变，请刷新页面。' }, 409);
 }
 const db = env.DB;
 if (!db) return assistantJson({ error: '私人记录暂不可用。' }, 503);
 const parsed = input.safeParse(await smallBody(request).catch(() => null));
 if (!parsed.success) return assistantJson({ error: '请检查待保存的内容。' }, 400);
 if(parsed.data.action==='undo-append')return undoAppend(db,parsed.data.id,parsed.data.mealId);
 if(parsed.data.action==='undo-meal-portion')return undoMealPortion(db,parsed.data.id,parsed.data.mealId);
 if (parsed.data.action==='meal-quantity'||parsed.data.action==='meal-remove-entry')return saveMealPortion(db,parsed.data);
 if (parsed.data.action === 'meal-preview') {
  return assistantJson((await resolveAssistantMealLibrary(db, parsed.data.notes, parsed.data.id)).preview);
 }
 if (parsed.data.action === 'meal') {
  const data = parsed.data.data;
  if(parsed.data.appendTarget){
   const existing=await appendReceipt(db,data.id,parsed.data.appendTarget.id);
   if(existing)return existing;
  }
  const matched = await resolveAssistantMealLibrary(db, data.notes, data.id);
  const {preview}=matched;
  let composition=matched.composition;
  if (parsed.data.libraryReceipt && parsed.data.libraryReceipt !== preview.receipt) return assistantJson({ error: '食物库已更新，请核对新的匹配结果后再保存。', preview }, 409);
  const analyze = data.analyze && preview.canAnalyze;
  const staged = analyze && parsed.data.appendTarget
   ? stageMeasuredMealAdditions(composition,preview.remaining,data.id)
   : {composition,remaining:preview.remaining};
  composition=staged.composition;
  let remaining = staged.remaining.map(item=>item.text);
  const estimate = staged.remaining.filter(item=>item.issue==='unmatched').map(item=>item.text);
  let record={id:data.id,title:String(data.title),date:data.date,notes:data.notes};
  let expected:string|undefined;
  let assistantAppend:{id:string;entries:string[]}|undefined;
  const target=parsed.data.appendTarget;
  if(target){
   const row=await db.prepare("SELECT id,title,date,status,detail,published FROM records WHERE id=? AND kind='meal'").bind(target.id).first<AssistantAppendRow>();
   if(!row)return assistantJson({error:'原餐食已删除，请重新选择。'},404);
   const detail=JSON.parse(row.detail);
   if(detail.assistantMealAppendIds?.includes(data.id))return assistantJson({id:row.id,duplicate:true,analysisQueued:false});
   if(row.date!==data.date||await recordRevision(row)!==target.revision)return assistantJson({error:'这餐已更新，请让奥莉重新生成追加草稿。'},409);
   let base:ReturnType<typeof appendBase>;
   try {base=appendBase(row);}catch(cause){return assistantJson({error:cause instanceof Error?cause.message:'这条餐食不能追加。'},409);}
   assistantAppend={id:data.id,entries:composition.entries.map(entry=>entry.id)};
   const merged=compositionSchema.safeParse({...base.composition,entries:[...base.composition.entries,...composition.entries]});
   if(!merged.success)return assistantJson({error:'追加后的食物或营养总量超过本餐上限。'},400);
   composition=merged.data;
   remaining=[...(Array.isArray(detail.mealLibraryPending)?detail.mealLibraryPending:[]),...remaining];
   const notes=[typeof detail.notes==='string'?detail.notes:'',data.notes].filter(Boolean).join('\n');
   if(notes.length>10000)return assistantJson({error:'追加后备注过长，请缩短追加内容。'},400);
   record={id:row.id,title:row.title,date:row.date,notes};
   expected=target.revision;
  }
  const headers = new Headers(request.headers);
  headers.delete('Content-Length');
  const response = await saveMeal(new Request(new URL('/api/meals', request.url), {
   method: 'POST', headers,
   body: JSON.stringify({
    ...record, analyze, ...(!assistantAppend?{aiEnabled: analyze}:{}), editorVersion: 2, composition, expected, assistantAppend,
    libraryPending: remaining, libraryEstimate: estimate,
   }),
  }));
  if(target&&!response.ok){const stored=await appendReceipt(db,data.id,target.id);if(stored)return stored;}
  if (!response.ok) return response;
  const receipt = await response.json<{ id: string; state?: string; duplicate?: boolean }>();
  if(receipt.duplicate)return assistantJson(receipt,response.status);
  return assistantJson({ ...receipt, analysisQueued: analyze,...(target?{undo:true}:{}) }, response.status);
 }

 const id = parsed.data.id;
 const job = await db.prepare("SELECT result FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND json_extract(sources,'$.format')='fitness'")
  .bind(id, Date.now()).first<{ result: string }>();
 if (!job) return assistantJson({ error: '训练草稿已过期，请重新生成。' }, 404);
 const plan = fitnessPlanOutput.safeParse(JSON.parse(job.result));
 if (!plan.success || !plan.data.routines.length) return assistantJson({ error: '这份草稿还没有可保存的训练。' }, 400);
 try {
  return await saveFitnessPlan(db, id, plan.data);
 } catch (error) {
  return assistantJson({ error: error instanceof Error ? error.message : '暂时无法保存训练计划。' }, 409);
 }
}
