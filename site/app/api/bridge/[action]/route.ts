import {relayCost} from '@/lib/api-costs.mjs';
import {currentSpace} from '@/lib/space-context.mjs';
import {runDirect} from '@/lib/direct-assistant';
import { assistantBridge } from '@/lib/private-assistant-queue';
import { exerciseBridge } from '@/lib/exercise-ai-server';
import { coachBridge } from '@/lib/nutrition-coach-server';
import { labelAiBridge } from '@/lib/food-label-jobs';
import { env } from '@/lib/space-env';
import { authorizeBridge, smallBody } from '@/lib/bridge';
import { mealSchema, hasFoodNutrition } from '@/lib/meal';
import { mealResearchSchema } from '@/lib/meal-research';
import { applyMealAnalysis, mealAnalysisNutritionError, compositionTotals, compositionSchema, compositionResultSchema, nutritionFillTarget, type Composition } from '@/lib/meal-composition';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
type Job = { id: string; image_id: string; state: string; lease_token: string; lease_until: number };
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
 const denied = await authorizeBridge(request); if (denied) return denied;
 if (!env.DB) return Response.json({ error: '数据库不可用。' }, { status: 503 });
 const db = env.DB, { action } = await params, now = Date.now(), stamp = new Date().toISOString();
 const data = await smallBody(request).catch(() => null);
 if (!data || typeof data !== 'object') return Response.json({ error: '请求格式错误。' }, { status: 400 });
 if(action==='assistant-fail'&&data.reason==='subscription_quota'&&(env as any).API_CHAT_MODE==='fallback'&&(env as any).OPENAI_DIRECT_KEY&&typeof data.id==='string'&&typeof data.leaseToken==='string'){
  if(await runDirect(db,data.id,data.leaseToken,'quota'))return Response.json({ok:true});
 }
 if(action.startsWith('assistant-')){
  const response=await assistantBridge(db,action,data);
  if(response.ok&&action==='assistant-complete'&&data.usage&&env.AUTH_DB&&typeof data.leaseToken==='string'){
   await relayCost(env.AUTH_DB,currentSpace()?.id,data.leaseToken,data.usage).catch(()=>console.warn('API usage unavailable'));
  }
  return response;
 }
 const exerciseResponse=await exerciseBridge(action,data);if(exerciseResponse)return exerciseResponse;
 const coachResponse=await coachBridge(action,data);if(coachResponse)return coachResponse;
 if(action.startsWith('label-')){
  if(!env.BUCKET)return Response.json({error:'照片服务不可用。'},{status:503});
  return (await labelAiBridge(action,data,{db,bucket:env.BUCKET},now))!;
 }
 if (action === 'heartbeat') {
  await db.prepare('INSERT INTO bridge_status (id,last_seen,ready,capabilities) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,ready=excluded.ready,capabilities=excluded.capabilities').bind('local',now,Number(data.ready === true),JSON.stringify({ assistantVoiceVersion:data.assistantVoiceVersion===1?1:0, privateAssistantVersion:data.privateAssistantVersion===1?1:0,travelDraftVersion:data.travelDraftVersion===1?1:0,assistantWorkflowVersion:data.assistantWorkflowVersion===1?1:0, assistantFitnessVersion:data.assistantFitnessVersion===1?1:0, assistantModulesVersion:data.assistantModulesVersion===1?1:0, assistantAttachmentsVersion:data.assistantAttachmentsVersion===1?1:0, nutritionCoachVersion:data.nutritionCoachVersion===1?1:0, foodLabelVersion:data.foodLabelVersion===1?1:0, exerciseVersion:data.exerciseVersion===1?1:0, mealCompositionVersion: data.mealCompositionVersion === 1 ? 1 : 0, mealNutritionEstimatesVersion: data.mealNutritionEstimatesVersion === 1 ? 1 : 0 })).run();
  if (typeof data.id === 'string' && typeof data.leaseToken === 'string') await db.prepare("UPDATE analysis_jobs SET lease_until=?,updated_at=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>?").bind(now+600000,stamp,data.id,data.leaseToken,now).run();
  return Response.json({ ok: true, privateAssistantVersion:1, privateAssistantStreaming:1, travelDraftVersion:1, assistantWorkflowVersion:1, nutritionCoachVersion:1, exerciseVersion: 1, foodLabelVersion:1 });
 }
 if (action === 'claim') {
  await db.prepare("UPDATE analysis_jobs SET state='failed',error='电脑处理超时，请手动重试。',updated_at=? WHERE state='processing' AND lease_until<? AND attempts>=3").bind(stamp,now).run();
  const leaseToken = crypto.randomUUID();
  const job = await db.prepare("UPDATE analysis_jobs SET state='processing',lease_token=?,lease_until=?,attempts=attempts+1,error=NULL,updated_at=? WHERE id=(SELECT j.id FROM analysis_jobs j JOIN records r ON r.id=j.id WHERE (j.state='queued' OR (j.state='processing' AND j.lease_until<?)) AND j.attempts<3 AND (?=1 OR COALESCE(json_extract(r.detail,'$.notes'),'')='') AND (?=1 OR COALESCE(json_extract(r.detail,'$.foodNutritionVersion'),0)<2) AND (?=1 OR COALESCE(json_extract(r.detail,'$.mealWebSearchVersion'),0)<1) AND (?=1 OR COALESCE(json_extract(r.detail,'$.mealCompositionVersion'),0)<1) AND (?=1 OR COALESCE(json_extract(r.detail,'$.mealNutritionEstimatesVersion'),0)<1) ORDER BY j.created_at LIMIT 1) RETURNING id,image_id,state,lease_token,lease_until").bind(leaseToken,now+600000,stamp,now,Number(data.supportsMealNotes === true),Number(data.supportsFoodNutrition === true),Number(data.supportsMealWebSearch === true),Number(data.supportsMealComposition === true),Number(data.supportsMealNutritionEstimates === true)).first<Job>();
  const record = job ? await db.prepare("SELECT title,CASE WHEN json_type(detail,'$.mealLibraryEstimate')='array' THEN (SELECT group_concat(value,'，') FROM json_each(detail,'$.mealLibraryEstimate')) ELSE json_extract(detail,'$.notes') END AS notes,json_extract(detail,'$.mealWebSearchVersion') AS web_search_version,COALESCE(json_extract(detail,'$.mealAnalysisInput'),json_extract(detail,'$.composition')) AS composition FROM records WHERE id=? AND kind='meal'").bind(job.id).first<{ title: string; notes: string | null; web_search_version: number | null; composition: string | null }>() : null;
  const snapshot = record?.composition ? JSON.parse(record.composition) as Composition : null;
  const composition = snapshot && { ...snapshot, entries: snapshot.entries.map(entry => {
   const { conversions: _conversions, ...food } = entry.food;
   return { ...entry, food };
  }) };
  return Response.json({ job: job ? { ...job, title: record?.title || '', notes: typeof record?.notes === 'string' ? record.notes : '', webSearch: record?.web_search_version === 1, ...(composition ? { composition } : {}) } : null });
 }
 const ref = z.object({ id: z.string().uuid(), leaseToken: z.string().uuid() }).safeParse(data);
 if (!ref.success) return Response.json({ error: '任务凭据无效。' }, { status: 400 });
 const job = await db.prepare('SELECT * FROM analysis_jobs WHERE id=?').bind(ref.data.id).first<Job>();
 if (!job || job.lease_token !== ref.data.leaseToken) return Response.json({ error: '任务不存在或已被重新领取。' }, { status: 409 });
 if (action === 'complete' && job.state === 'done') return Response.json({ ok: true, duplicate: true });
 if (job.state !== 'processing' || job.lease_until <= now) return Response.json({ error: '任务已取消或处理权限已过期。' }, { status: 409 });
 if (action === 'image') {
  const record = await db.prepare("SELECT json_extract(detail,'$.composition') AS composition FROM records WHERE id=?").bind(job.id).first<{ composition: string | null }>();
  const composition: Composition | null = record?.composition ? JSON.parse(record.composition) : null;
  const imageId = composition ? (typeof data.imageId === 'string' && composition.analysisImageIds.includes(data.imageId) ? data.imageId : null) : job.image_id;
  if (!imageId) return Response.json({ error: '照片不属于本任务。' }, { status: 403 });
  const file = await db.prepare('SELECT key,mime,display_key,cloud_original FROM files WHERE id=?').bind(imageId).first<{ key: string; mime: string; display_key: string | null; cloud_original: number }>();
  const image = file && env.BUCKET ? await env.BUCKET.get(file.display_key ?? file.key) : null;
  if (!image || !file) return Response.json({ error: '任务照片不可用。' }, { status: 404 });
  return new Response(image.body, { headers: { 'Content-Type': file.display_key ? 'image/webp' : file.mime, 'Cache-Control': 'private, no-store' } });
 }
 if (action === 'fail') {
  const message = typeof data.error === 'string' ? data.error.slice(0,300) : '分析失败，请重试。';
  await db.prepare("UPDATE analysis_jobs SET state='failed',error=?,updated_at=? WHERE id=? AND lease_token=? AND state='processing'").bind(message,stamp,job.id,job.lease_token).run();
  return Response.json({ ok: true });
 }
 if (action === 'complete') {
  const row = await db.prepare("SELECT detail FROM records WHERE id=? AND kind='meal'").bind(job.id).first<{ detail: string }>();
  const detail = row ? JSON.parse(row.detail) : null;
  if (detail?.mealCompositionVersion === 1) {
   const source = compositionSchema.safeParse(detail.mealAnalysisInput || detail.composition), result = compositionResultSchema.safeParse(data.composition), research = mealResearchSchema.safeParse(data.research);
   const nameKey = (value: string) => value.trim().normalize('NFKC').toLowerCase();
   const fills = new Set<string>();
   if (!source.success || !result.success || !research.success || result.data.proposals.some(proposal => {
    const target = nutritionFillTarget(proposal, source.data.entries);
    const invalidTarget = target ? proposal.quantity !== target.quantity || fills.has(target.id) : source.data.entries.some(entry => nameKey(entry.food.name) === nameKey(proposal.food.name) && !proposal.possibleDuplicateOf.includes(entry.id));
    if (target) fills.add(target.id);
    return invalidTarget || new Set(proposal.possibleDuplicateOf).size !== proposal.possibleDuplicateOf.length || proposal.possibleDuplicateOf.some(id => !source.data.entries.some(entry => entry.id === id));
   })) return Response.json({ error: '食物提案、重复引用或来源未通过校验。' }, { status: 400 });
   const nutritionError = mealAnalysisNutritionError(source.data, result.data);
   if (nutritionError) {
    // Old workers can also submit empty results. End this attempt without
    // changing the record or leaving it available for automatic paid retries.
    const failed = await db.prepare("UPDATE analysis_jobs SET state='failed',error=?,updated_at=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>?").bind(nutritionError,stamp,job.id,job.lease_token,now).run();
    return Response.json({ error: failed.meta.changes ? nutritionError : '任务已改变，未写入结果。' }, { status: failed.meta.changes ? 422 : 409 });
   }
   let composition;
   try { composition = detail.mealAutoApplyVersion === 1 ? applyMealAnalysis(source.data, result.data) : { ...source.data, proposals: result.data.proposals, assumptions: result.data.assumptions }; }
   catch { return Response.json({ error: 'AI 食物数量或本餐营养超过上限，原餐食已保留。' }, { status: 400 }); }
   if (detail.mealReanalyzing && detail.mealAutoApplyVersion === 1) {
    const retained: string[] = [];
    composition.entries = composition.entries.map(entry => {
     const prior = (detail.composition.entries as Composition['entries']).find(item => item.id === entry.id);
     if (entry.food.nutrition === null && prior?.food.nutrition) { retained.push(entry.food.name); return { ...entry, food:{ ...entry.food, nutrition:prior.food.nutrition } }; }
     return entry;
    });
    if (retained.length) composition.assumptions = [...(composition.assumptions || []), ('未能更新营养，保留上次估算：' + retained.join('、')).slice(0,500)].slice(-20);
   }
   if (detail.mealAppendAnalysis) {
    const existing=detail.composition as Composition & { assumptions?:string[]; entryReasons?:Record<string,string> };
    const delta=new Map(composition.entries.map(entry=>[entry.id,entry]));
    const merged=compositionSchema.safeParse({
     version:1,analysisImageIds:existing.analysisImageIds,
     entries:[...existing.entries.map(entry=>delta.get(entry.id)??entry),...composition.entries.filter(entry=>!existing.entries.some(old=>old.id===entry.id))],
    });
    if(!merged.success)return Response.json({error:'追加后的餐食超过数量或营养上限，原餐食已保留。'},{status:400});
    composition={...composition,...merged.data,
     entryReasons:{...existing.entryReasons,...('entryReasons' in composition?composition.entryReasons:{})},
     assumptions:[...(existing.assumptions??[]),...(composition.assumptions??[])].slice(-20),
    };
   }
   const estimates: string[] = Array.isArray(detail.mealLibraryEstimate) ? detail.mealLibraryEstimate : [];
   const pending: string[] = Array.isArray(detail.mealLibraryPending) ? detail.mealLibraryPending : [];
   const added = result.data.proposals.filter(proposal => !proposal.possibleDuplicateOf.length && proposal.food.nutrition).length;
   const remaining = estimates.length && added >= estimates.length ? pending.filter((item,index) => index<(detail.mealAppendPendingBefore??0) || !estimates.includes(item)) : pending;
   const status = detail.mealAutoApplyVersion === 1 && !remaining.length && compositionTotals(composition.entries) ? '已完成' : '进行中';
   const priorResearch = mealResearchSchema.safeParse(detail.mealAppendAnalysis ? detail.research : null);
   const combined = priorResearch.success && research.data.status==='searched' && priorResearch.data.status==='searched'
    ? {...research.data,sources:[...new Map([...priorResearch.data.sources,...research.data.sources].map(item=>[item.url,item])).values()].slice(0,8)}
    : priorResearch.success && research.data.status!=='searched' ? priorResearch.data : research.data;
   const updated = JSON.stringify({ ...detail, research: combined, mealAnalysisInput: undefined, mealAppendAnalysis:undefined, mealAppendPendingBefore:undefined, mealLibraryEstimate: undefined, mealLibraryPending: remaining.length ? remaining : undefined, mealReanalyzing: false, composition });
   const saved = await db.batch([
    db.prepare("UPDATE records SET status=?,detail=? WHERE id=? AND detail=? AND EXISTS (SELECT 1 FROM analysis_jobs WHERE id=? AND lease_token=? AND state='processing' AND lease_until>?)").bind(status,updated,job.id,row!.detail,job.id,job.lease_token,now),
    db.prepare("UPDATE analysis_jobs SET state='done',error=NULL,updated_at=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND EXISTS (SELECT 1 FROM records WHERE id=? AND detail=?)").bind(stamp,job.id,job.lease_token,now,job.id,updated),
    ...(detail.mealAppendAnalysis?[db.prepare("UPDATE assistant_append_receipts SET after_detail=?,after_status=? WHERE id=? AND meal=? AND after_detail=? AND undo_stamp IS NULL AND changes()=1")
     .bind(updated,status,detail.assistantMealAppendIds.at(-1),job.id,row!.detail)]:[]),
   ]);
   return saved[1].meta.changes ? Response.json({ ok: true }) : Response.json({ error: '任务已改变，未写入结果。' }, { status: 409 });
  }
  const parsed = mealSchema.safeParse(data.analysis); if (!parsed.success) return Response.json({ error: '分析结果格式未通过校验。' }, { status: 400 });
  const meal = parsed.data;
  const record = await db.prepare("SELECT json_extract(detail,'$.foodNutritionVersion') AS version,json_extract(detail,'$.mealWebSearchVersion') AS web_search_version FROM records WHERE id=?").bind(job.id).first<{version: number | null; web_search_version: number | null}>();
  if (record?.version === 2 && !meal.foods.every(hasFoodNutrition)) return Response.json({ error: '新版任务须返回每种食物的完整营养。' }, { status: 400 });
  const research = data.research === undefined ? undefined : mealResearchSchema.safeParse(data.research);
  if ((record?.web_search_version === 1 && !research) || (research && !research.success)) return Response.json({ error: '联网核对状态或来源格式未通过校验。' }, { status: 400 });
  const result = await db.batch([
   db.prepare("UPDATE records SET status='已完成',detail=json_set(detail,'$.analysis',json(?),'$.research',json(?)) WHERE id=? AND kind='meal' AND EXISTS (SELECT 1 FROM analysis_jobs WHERE id=? AND lease_token=? AND state='processing' AND lease_until>?)").bind(JSON.stringify(meal),JSON.stringify(research?.success ? research.data : null),job.id,job.id,job.lease_token,now),
   db.prepare("UPDATE analysis_jobs SET state='done',error=NULL,updated_at=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND EXISTS (SELECT 1 FROM records WHERE id=?)").bind(stamp,job.id,job.lease_token,now,job.id),
  ]);
  return result[1].meta.changes ? Response.json({ ok: true }) : Response.json({ error: '任务已改变，未写入结果。' }, { status: 409 });
 }
 return Response.json({ error: '没有此中转操作。' }, { status: 404 });
}
