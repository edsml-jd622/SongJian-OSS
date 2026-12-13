import {intentChoice,singleCreation} from './assistant-intent';
import {reviewMeal} from './assistant-meal-dialogue-server';
import {currentSpace as quotaSpace} from './space-context.mjs';
import { z } from 'zod';
import { attachmentFormat } from './assistant-attachments';
import { financeDateShift } from './finance';
import { moduleActionFormat, type ModuleKind } from './assistant-module-actions';
import { moduleEvidence, parseModuleDraft } from './assistant-module-review';
import { fitnessDraftFormat, fitnessPlanOutput } from './assistant-health-actions';
import { labelFitnessPlan, parseFitnessPlan } from './assistant-fitness-server';
import { alignTravelWithCalendar, type TravelPlanning } from './travel-calendar-planning';
import { mealResearchSchema, type MealResearch } from './meal-research';
import { parseTravelDraft, travelDraftLimit, type TravelDraft } from './travel-ai';
import { assistantAnswer, type AssistantResult, type AssistantSource, type AssistantTravelEdit } from './private-assistant';
import { assistantWorkflowFormat } from './assistant-workflow';
import type { WorkflowSlot } from './assistant-workflow-availability';
import { getWorkflow, materializeWorkflow } from './assistant-workflow-data';
import { travelPlanningEvidence } from './travel-plan-assistant';

export const assistantJson = (value: unknown, status = 200) => Response.json(value, {
 status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});
const expiration = 20 * 60000;
const leaseTime = 6 * 60000;
const travelLeaseTime = 9 * 60000;
const draftRetention = 7 * 86400000;
const editRetention = 86400000;
const isTravel = "json_extract(sources,'$.format')='travel'";
const isWorkflow = "json_extract(sources,'$.format')='workflow'";
const isModule = "json_extract(sources,'$.format')='module'";
const isFitness = "json_extract(sources,'$.format')='fitness'";
type JobSources = AssistantSource[] | { format: 'travel'; links: AssistantSource[] }
 | { format: 'travel-edit'; links: AssistantSource[]; context: AssistantTravelEdit }
 | {format:'intent-result';links:AssistantSource[]}
 | { format: 'workflow' | 'fitness' | 'module'; links: AssistantSource[]; taskChoices?:unknown; resume?:{question:string;today:string} };
type JobFormat = 'travel' | 'workflow' | 'fitness' | 'module' | { edit: AssistantTravelEdit };

const failure = '助手暂时未能完成回答，请重试。';

export async function cleanAssistantJobs(db: D1Database, now = Date.now()) {
 await db.batch([
  db.prepare('DELETE FROM private_assistant_jobs WHERE expires_at<=?').bind(now),
  db.prepare("UPDATE private_assistant_jobs SET state='failed',input=NULL,result=NULL WHERE state='processing' AND lease_until<=?").bind(now),
 ]);
}

type Job = { id: string; request_hash: string; state: 'queued' | 'processing' | 'done' | 'failed'; result: string | null; sources: string };
const readJob = (db: D1Database, id: string, now: number) => db.prepare(
 'SELECT id,request_hash,state,result,sources FROM private_assistant_jobs WHERE id=? AND expires_at>?',
).bind(id, now).first<Job>();

async function assistantJobResult(db: D1Database, job: Job): Promise<AssistantResult> {
 const sources = JSON.parse(job.sources) as JobSources;
 if (!Array.isArray(sources)) {
  if(sources.format==='intent-result'&&job.state==='done')return JSON.parse(job.result!);
  if (sources.format === 'workflow' && job.state === 'done') {
   const workflow = await getWorkflow(db, job.id);
   return { state:'done', answer:job.result!, sources:sources.links, ...((sources.resume||sources.taskChoices)?{workflowNeedsDetails:true as const}:{}), ...(workflow ? {workflow} : {}) };
  }
  if (job.state === 'done' && sources.format === 'module') {
   const { answer, moduleDraft, moduleNeedsDetails } = JSON.parse(job.result!);
   return { state:'done', sources:sources.links, answer, moduleDraft, moduleNeedsDetails };
  }
  if (job.state === 'done' && sources.format === 'fitness') {
   const plan = fitnessPlanOutput.parse(JSON.parse(job.result!));
   if (!plan.routines.length) return { state: 'done', answer: plan.summary, sources: sources.links };
   try {
    const fitnessDraft = await labelFitnessPlan(db, job.id, plan);
    return { state: 'done', answer: plan.summary, sources: sources.links, fitnessDraft };
   } catch {
    return { state: 'failed', error: '草稿里的动作已变动，请重新生成计划。' };
   }
  }
  if (job.state === 'done' && sources.format === 'travel-edit') {
   return { state: 'done', answer: job.result!, sources: sources.links, travelEdit: sources.context };
  }
  if (job.state === 'done') {
   const { id, plan, summary, revision = 0 } = JSON.parse(job.result!) as TravelDraft;
   const travelDraft = { id, plan, summary, revision };
   return { state: 'done', answer: travelDraft.summary, sources: sources.links, travelDraft };
  }
  if (job.state === 'queued' || job.state === 'processing') return { state: job.state };
 }
 if (job.state === 'done') return { state: 'done', answer: job.result!, sources: sources as AssistantSource[] };
 if (job.state === 'failed') return { state: 'failed', error: failure };
 return job.state === 'processing' && job.result ? { state: 'processing', partial: job.result } : { state: job.state };
}

export async function getAssistantJob(db: D1Database, id: string, now = Date.now()) {
 await db.prepare("UPDATE private_assistant_jobs SET state='failed',input=NULL,result=NULL WHERE id=? AND state='processing' AND lease_until<=?").bind(id, now).run();
 const job = await readJob(db, id, now);
 return job ? assistantJson(await assistantJobResult(db, job)) : assistantJson({ error: '这次提问已过期，请重新发送。' }, 404);
}

export async function existingAssistantJob(db: D1Database, id: string, hash: string, now = Date.now()) {
 const job = await readJob(db, id, now);
 if (!job) return null;
 return job.request_hash === hash ? assistantJson(await assistantJobResult(db, job)) : assistantJson({ error: '请重新发送问题。' }, 409);
}

export async function readTravelDrafts(db: D1Database, now = Date.now()) {
 const { results } = await db.prepare(`SELECT j.id,j.state,
  CASE WHEN j.state='done' THEN json_extract(j.result,'$.plan.title') END AS title
  FROM private_assistant_jobs j WHERE j.expires_at>? AND ${isTravel}
  AND j.state IN ('queued','processing','done') AND NOT EXISTS (SELECT 1 FROM travel_plans p WHERE p.id=j.id)
  ORDER BY j.created_at DESC LIMIT 8`).bind(now).all<{ id: string; state: 'queued'|'processing'|'done'; title: string | null }>();
 return results;
}

export async function readTravelEdits(db: D1Database, now = Date.now()) {
 const { results } = await db.prepare(`SELECT j.id,j.state,
  COALESCE(p.title,json_extract(d.result,'$.plan.title')) AS title
  FROM private_assistant_jobs j
  LEFT JOIN travel_plans p ON p.id=json_extract(j.sources,'$.context.tripId')
  LEFT JOIN private_assistant_jobs d ON d.id=json_extract(j.sources,'$.context.tripId') AND d.expires_at>?
  WHERE j.expires_at>? AND j.state IN ('queued','processing','done')
  AND json_extract(j.sources,'$.format')='travel-edit'
  AND CASE WHEN json_extract(j.sources,'$.context.draft')=1
       THEN p.id IS NULL AND d.state='done' AND COALESCE(json_extract(d.result,'$.revision'),0)=json_extract(j.sources,'$.context.revision')
       ELSE p.revision=json_extract(j.sources,'$.context.revision') END
  ORDER BY j.created_at DESC LIMIT 6`).bind(now,now).all<{id:string;state:'queued'|'processing'|'done';title:string|null}>();
 return results;
}

export async function queueAssistantJob(db: D1Database, id: string, hash: string, input: unknown, sources: AssistantSource[], now = Date.now(), format?: JobFormat, directToken?:string) {
 await cleanAssistantJobs(db, now);
 const inserted = await db.prepare(`INSERT INTO private_assistant_jobs (id,request_hash,input,sources,created_at,expires_at,state,lease_token,lease_until)
  SELECT ?,?,?,?,?,?,?,?,? WHERE
  (SELECT count(*) FROM private_assistant_jobs WHERE state IN ('queued','processing')) < 2 AND
  (SELECT count(*) FROM private_assistant_jobs WHERE created_at>?) < 8
  ON CONFLICT(id) DO NOTHING`).bind(id, hash, JSON.stringify(input), JSON.stringify(!format ? sources : typeof format === 'string' ? { format, links: sources } : { format: 'travel-edit', links: sources, context: format.edit }), now, now + expiration,directToken?'processing':'queued',directToken??null,directToken?now+65000:null, now - 60000).run();
 if (inserted.meta.changes) return assistantJson({ state: 'queued' }, 202);
 return await existingAssistantJob(db, id, hash, now)
  ?? assistantJson({ error: '已有问题正在处理，请稍后再发送。' }, 429);
}

const jobRef = z.object({ id: z.string().uuid(), leaseToken: z.string().uuid() });
export async function assistantBridge(db: D1Database, action: string, body: Record<string, unknown>, now = Date.now()) {
 if (action === 'assistant-claim') {
  if (body.version !== 1) return assistantJson({ error: '助手中转版本不匹配。' }, 400);
  await cleanAssistantJobs(db, now);
  const job = await db.prepare(`UPDATE private_assistant_jobs SET state='processing',lease_token=?,lease_until=CASE WHEN ${isTravel} THEN ? ELSE ? END
   WHERE id=(SELECT id FROM private_assistant_jobs WHERE state='queued' AND expires_at>?
    AND (?=1 OR COALESCE(json_extract(input,'$.format'),'')<>'sensevoice-pcm-v1') AND (?=1 OR COALESCE(${isTravel},0)=0) AND (?=1 OR COALESCE(${isWorkflow},0)=0) AND (?=1 OR COALESCE(${isFitness},0)=0) AND (?=1 OR COALESCE(${isModule},0)=0) AND (?=1 OR COALESCE(json_extract(input,'$.format'),'')<>?) ORDER BY created_at,id LIMIT 1)
   RETURNING id,lease_token,json_remove(input,'$.planning','$.editResearch','$.workflowStage','$.workflowResearch') AS input`).bind(crypto.randomUUID(), now + travelLeaseTime, now + leaseTime, now, Number(body.assistantVoiceVersion === 1), Number(body.travelDraftVersion === 1), Number(body.assistantWorkflowVersion === 1), Number(body.assistantFitnessVersion === 1), Number(body.assistantModulesVersion === 1), Number(body.assistantAttachmentsVersion === 1), attachmentFormat).first<{ id: string; lease_token: string; input: string }>();
  return assistantJson({ job: job ? { ...job, space:quotaSpace()?.id, input: JSON.parse(job.input) } : null });
 }
 if (action === 'assistant-progress') {
  const ref = jobRef.safeParse(body);
  const partial = assistantAnswer.safeParse(body.partial);
  if (!ref.success || !partial.success) return assistantJson({ error: '助手回答片段无效。' }, 400);
  const { id, leaseToken } = ref.data;
  const value = partial.data;
  const saved = await db.prepare(`UPDATE private_assistant_jobs SET result=?
   WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?
    AND (result IS NULL OR instr(?,result)=1)`).bind(value,id,leaseToken,now,now,value).run();
  return saved.meta.changes ? assistantJson({ ok: true }) : assistantJson({ error: '助手片段已过期。' }, 409);
 }
 if (action !== 'assistant-complete' && action !== 'assistant-fail') return assistantJson({ error: '未知助手操作。' }, 404);
 const ref = jobRef.safeParse(body);
 const done = action === 'assistant-complete';
 if (!ref.success) return assistantJson({ error: '助手结果格式无效。' }, 400);
 const { id, leaseToken } = ref.data;
 const job = await db.prepare(`SELECT ${isTravel} AS travel,sources,json_extract(input,'$.format') AS format,json_extract(input,'$.planning') AS planning,json_extract(input,'$.editResearch') AS editResearch,
  json_extract(input,'$.workflowStage') AS workflowStage,json_extract(input,'$.workflowResearch') AS workflowResearch,json_extract(input,'$.question') AS question,json_extract(input,'$.today') AS today,json_extract(input,'$.evidence') AS inputEvidence,json_extract(input,'$.moduleKind') AS moduleKind FROM private_assistant_jobs
  WHERE id=? AND lease_token=? AND expires_at>?`).bind(id, leaseToken, now).first<{ travel: number | null; sources: string; format: string | null; planning: string | null; editResearch: string | null; workflowStage:string|null; workflowResearch:string|null; question:string; today:string; inputEvidence:string|null; moduleKind:ModuleKind|null }>();
 let updatedSources: string | null = null;
 let publicSources:MealResearch['sources']|undefined;
 if (done && body.research !== undefined && job && (job.travel || job.format === 'public-web-v1')) {
  const research = mealResearchSchema.safeParse(body.research);
  if (!research.success) return assistantJson({ error: '公开来源格式无效。' }, 400);
  publicSources=research.data.sources.length?research.data.sources:undefined;
  const references = research.data.sources.map(({url,title}) => ({name:title,href:url,detail:'公开网页'}));
  const existing = JSON.parse(job.sources) as JobSources;
  updatedSources = JSON.stringify(Array.isArray(existing) ? [...existing,...references] : {...existing,links:[...existing.links,...references]});
 }
 if (job?.workflowResearch) {
  const web=JSON.parse(job.workflowResearch) as {question:string;today:string};
  const verified=done&&publicSources?.length?assistantAnswer.safeParse(body.answer):null;
  const input=verified?.success?{
   format:assistantWorkflowFormat,question:web.question,today:web.today,history:[],
   evidence:{'公开查证':verified.data,'公开来源':publicSources?.map(source=>source.title)},
  }:null;
  const accepted=await db.prepare(`UPDATE private_assistant_jobs SET state=?,input=?,result=?,lease_until=NULL,sources=COALESCE(?,sources)
   WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?`)
   .bind(input?'queued':'done',input?JSON.stringify(input):null,input?null:'这次没有取得可核对的公开来源。已保留原有记录，请重试。',
    updatedSources,id,leaseToken,now,now).run();
  return accepted.meta.changes?assistantJson({ok:true}):assistantJson({error:'组合任务已过期。'},409);
 }
 if (done && job?.format === assistantWorkflowFormat) {
  try {
   const stage = job.workflowStage ? JSON.parse(job.workflowStage) as { intent?:boolean;owner?:boolean;creation?:'schedule'|'expense';available?:WorkflowSlot[];round?:number;queries?:string[] } : undefined;
   if(stage?.intent||stage?.creation){
    const finish=async(result:AssistantResult)=>{
     const saved=await db.prepare("UPDATE private_assistant_jobs SET state='done',input=NULL,result=?,sources=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?")
      .bind(JSON.stringify(result),JSON.stringify({format:'intent-result',links:[]}),id,leaseToken,now,now).run();
     return saved.meta.changes?assistantJson({ok:true}):assistantJson({error:'任务已过期。'},409);
    };
    const clarify=()=>finish({state:'done',answer:'还没保存。请说明想记录到哪个模块，并补充要记录的内容。',sources:[]});
    if(stage.intent){
     const choice=intentChoice(body.answer,job.question,job.today,stage.owner===true);
     if(!choice)return clarify();
     if(choice.kind==='meal'){
      const {date,title,notes}=choice;
      return finish(await reviewMeal(db,{id,date,title,notes},'请核对餐食草稿后保存。'));
     }
     const common={today:job.today,question:job.question,history:[]};
     const next=choice.kind==='schedule'||choice.kind==='expense'
      ? {...common,format:assistantWorkflowFormat,workflowStage:{creation:choice.kind},creationOnly:choice.kind,evidence:{}}
      : {...common,format:moduleActionFormat,moduleKind:choice.kind,evidence:await moduleEvidence(db,choice.kind)};
     const queued=await db.prepare("UPDATE private_assistant_jobs SET state='queued',input=?,sources=?,result=NULL,lease_until=NULL WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?")
      .bind(JSON.stringify(next),JSON.stringify({format:next.format===moduleActionFormat?'module':'workflow',links:[]}),id,leaseToken,now,now).run();
     return queued.meta.changes?assistantJson({ok:true}):assistantJson({error:'任务已过期。'},409);
    }
    if(stage.creation&&!singleCreation(body.answer,stage.creation))return clarify();
   }
   const output = await materializeWorkflow(db, body.answer, stage?.available,job.question);
   const old=(JSON.parse(job.sources) as {links:AssistantSource[]}).links;
   const links=[...new Map([...old,...output.sources].map(source=>[source.href,source])).values()];
   if(output.moduleKind){
    const kind=output.moduleKind;
    const evidence=JSON.parse(job.inputEvidence??'{}');
    const next={format:moduleActionFormat,moduleKind:kind,today:job.today,question:job.question,history:[],
     evidence:{...evidence,...await moduleEvidence(db,kind)}};
    const queued=await db.prepare("UPDATE private_assistant_jobs SET state='queued',input=?,sources=?,result=NULL,lease_until=NULL WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?")
     .bind(JSON.stringify(next),JSON.stringify({format:'module',links}),id,leaseToken,now,now).run();
    return queued.meta.changes?assistantJson({ok:true}):assistantJson({error:'组合任务已过期。'},409);
   }
   if (output.replan) {
    const round=(stage?.round??0)+1;
    const seen=stage?.queries??[];
    if(round>3 || output.replan.queries.every(query=>seen.includes(query))) {
     const stopped=await db.prepare("UPDATE private_assistant_jobs SET state='done',input=NULL,result=?,sources=?,lease_until=NULL WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?")
      .bind('已完成可用的查询。请缩小查找范围或补充具体记录，再继续这项任务。',JSON.stringify({format:'workflow',links}),id,leaseToken,now,now).run();
     return stopped.meta.changes?assistantJson({ok:true}):assistantJson({error:'组合任务已过期。'},409);
    }
    const evidence=JSON.parse(job.inputEvidence??'{}');
    const facts=[...(evidence['工具查询结果']??[]),...output.replan.facts].map((fact:string)=>fact.slice(0,2200)).slice(-12);
    const next = {format:assistantWorkflowFormat,question:job.question,today:job.today,history:[],
     evidence:{...evidence,'工具查询结果':facts},
     workflowStage:{round,queries:[...seen,...output.replan.queries],available:output.replan.available??stage?.available}};
    const queued=await db.prepare(`UPDATE private_assistant_jobs SET state='queued',input=?,sources=?,result=NULL,lease_until=NULL
     WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?`)
     .bind(JSON.stringify(next),JSON.stringify({format:'workflow',links}),id,leaseToken,now,now).run();
    return queued.meta.changes?assistantJson({ok:true}):assistantJson({error:'组合任务已过期。'},409);
   }
   const evidence = JSON.parse(job.inputEvidence ?? '{}');
   const resume = output.needsDetails ? {
    question: job.question,
    today: job.today,
    facts: [...(evidence['上次查询的候选（操作前重新核对）'] ?? []), ...(evidence['工具查询结果'] ?? [])].slice(-12),
   } : undefined;
   const statements = output.workflow ? [db.prepare(`INSERT INTO assistant_workflows(id,plan,created_at)
    SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM private_assistant_jobs WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?)
    ON CONFLICT(id) DO NOTHING`).bind(id,JSON.stringify(output.workflow),now,id,leaseToken,now,now)] : [];
   const results = await db.batch([...statements,db.prepare(`UPDATE private_assistant_jobs SET state='done',input=NULL,result=?,sources=?
    WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?`)
    .bind(output.answer,JSON.stringify({format:'workflow',links,resume}),id,leaseToken,now,now)]);
   if (results.at(-1)?.meta.changes) return assistantJson({ok:true});
  } catch {
   const failed = await db.prepare("UPDATE private_assistant_jobs SET state='failed',input=NULL,result=NULL WHERE id=? AND lease_token=? AND state='processing'")
    .bind(id,leaseToken).run();
   if (failed.meta.changes) return assistantJson({ok:true});
  }
  return assistantJson({error:'组合任务已过期。'},409);
 }
 if (job?.editResearch) {
  const requested = JSON.parse(job.editResearch) as { context: AssistantTravelEdit; question: string; timeZone: string };
  const verified = done && !!publicSources?.length ? assistantAnswer.safeParse(body.answer) : null;
  const edit = verified?.success
   ? await travelPlanningEvidence(db, requested.context, requested.question, {
    answer: verified.data, names: publicSources!.map(source => source.title),
   }, requested.timeZone) : null;
  const summary = verified?.success ? '行程在检索期间已更新，请重新打开后再试。' : '这次没有取得可核对的公开来源。请重试，或移除公开查询后起草修改。';
  const transitioned = await db.prepare(`UPDATE private_assistant_jobs SET state=?,input=?,result=?,lease_until=NULL,
   sources=COALESCE(?,sources),expires_at=CASE WHEN ? IS NULL THEN ? ELSE expires_at END
   WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?`)
   .bind(edit ? 'queued' : 'done', edit ? JSON.stringify(edit.input) : null,
    edit ? null : JSON.stringify({ summary, changes: [] }), updatedSources, edit ? 1 : null, now + editRetention, id, leaseToken, now, now).run();
  return transitioned.meta.changes ? assistantJson({ ok: true }) : assistantJson({ error: '助手任务已过期。' }, 409);
 }
 let state = done ? 'done' : 'failed', value: string | null = null;
 if (done && job?.format === moduleActionFormat) {
  try {
   if (!job.moduleKind || typeof body.answer !== 'string' || body.answer.length > 12000) throw Error();
   const rename=job.moduleKind==='journalEdit' && job.today && job.question
    ? job.question.trim().match(/^(?:请)?(?:帮我)?把(今天|昨天|前天)的日记的?标题改[为成]\s*([^，。！？；\n]{1,200})[。！]?$/)
    : null;
   let answer=body.answer;
   if(rename && job.today && !/同时|并且|然后|再把/.test(rename[2])){
    const date=financeDateShift(job.today,rename[1]==='今天'?0:rename[1]==='昨天'?-1:-2);
    const title=rename[2].trim().replace(/^(?:「(.+)」|“(.+)”|《(.+)》)$/, '$1$2$3');
    if(title)answer=JSON.stringify({message:'请确认日记标题更改。',action:{kind:'journalEdit',date,changes:{title}}});
   }
   const paid=job.moduleKind==='subscriptionPayment' && job.today && job.question
    ? job.question.trim().match(/^([\p{L}\d][\p{L}\d .+_-]{0,98}?)\s*(今天|昨天|前天)(?:已经|已|刚)(?:续费|扣款|扣费|付款)了?[，,\s]*(?:请)?(?:帮我)?(?:确认入账|入账|记一笔)[。！!]?$/u) : null;
   if(paid)answer=JSON.stringify({message:'请核对已发生的扣款。',action:{kind:'subscriptionPayment',name:paid[1].trim(),date:financeDateShift(job.today,paid[2]==='今天'?0:paid[2]==='昨天'?-1:-2)}});
   const result = await parseModuleDraft(db, id, job.moduleKind, answer);
   value = JSON.stringify({ ...result, kind: job.moduleKind });
  } catch {
   state = 'failed';
  }
 } else if (done && job?.format === fitnessDraftFormat) {
  try {
   if (typeof body.answer !== 'string' || body.answer.length > 12000) throw Error();
   const plan = parseFitnessPlan(body.answer);
   const available = new Set((JSON.parse(job.inputEvidence ?? '{}').openGym?.availableExercises ?? []).map((exercise: { id: string }) => exercise.id));
   if (plan.routines.some(r => r.exercises.some(e => !available.has(e.exerciseId)))) throw Error();
   value = JSON.stringify(plan);
  } catch {
   state = 'failed';
  }
 } else if (done && job?.travel) {
  try {
   if (typeof body.answer !== 'string' || body.answer.length > travelDraftLimit) throw new Error();
   const draft=parseTravelDraft(id,body.answer);
   const prepared=job.planning?await alignTravelWithCalendar(db,draft.plan,JSON.parse(job.planning) as TravelPlanning):draft.plan;
   value=JSON.stringify({...draft,plan:{...prepared,...(publicSources?{publicSources}:{})}});
  } catch { state = 'failed'; }
 } else if (done) {
  const parsed = assistantAnswer.safeParse(body.answer);
  if (!parsed.success) return assistantJson({ error: '助手结果格式无效。' }, 400);
  value = parsed.data;
 }
 const jobSources = job && (JSON.parse(job.sources) as JobSources);
 const retention = job?.travel ? draftRetention
  : jobSources && !Array.isArray(jobSources) && ['travel-edit', 'fitness', 'module'].includes(jobSources.format) ? editRetention : undefined;
 const result = await db.prepare(`UPDATE private_assistant_jobs SET state=?,result=?,input=NULL,sources=COALESCE(?,sources),
  expires_at=CASE WHEN ? IS NULL THEN expires_at ELSE ? END
  WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?`)
  .bind(state, value, updatedSources, retention && state === 'done' ? 1 : null, now + (retention ?? 0), id, leaseToken, now, now).run();
 if (result.meta.changes) return assistantJson({ ok: true });
 const previous = await db.prepare('SELECT state FROM private_assistant_jobs WHERE id=? AND lease_token=? AND expires_at>?')
  .bind(id, leaseToken, now).first<{ state: string }>();
 return previous?.state === state ? assistantJson({ ok: true }) : assistantJson({ error: '助手任务已过期。' }, 409);
}
