import {routeMode} from '@/lib/api-costs.mjs';
import {runDirect} from '@/lib/direct-assistant';
import {needsIntent} from '@/lib/assistant-intent';
import { z } from 'zod';
import { attachmentBudget, attachmentFormat } from '@/lib/assistant-attachments';
import { checkSpace } from '@/lib/assistant-space';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { smallBody } from '@/lib/bridge';
import { foodRevision } from '@/lib/meal-composition';
import { assistantDomains, assistantQuestion, nutritionGoalQuestion, type AssistantNutritionDraft } from '@/lib/private-assistant';
import { fitnessDraftFormat, isFitnessPlanRequest, isMealAppendConfirmation, mealAppendRequest, mealDraftFromQuestion, mealFollowupNotes, mealFollowupLibraryCandidate } from '@/lib/assistant-health-actions';
import { fitnessEvidence, fitnessHref } from '@/lib/assistant-fitness-server';
import { moduleActionFormat, moduleActionIntent } from '@/lib/assistant-module-actions';
import { assistantPageAction, moduleMonth } from '@/lib/assistant-page-action';
import { assistantSharedSearch } from '@/lib/assistant-shared-search';
import { GET as getTimeline } from '@/app/api/life-timeline/route';
import { timelineLabels, timelineLink, type TimelineResult, type TimelineSource } from '@/lib/life-timeline';
import { moduleEvidence } from '@/lib/assistant-module-review';
import { mealPortionFollowupRequest, mealPortionRequest, mealRemovalRequest } from '@/lib/assistant-meal-portion';
import { draftMealPortion } from '@/lib/assistant-meal-portion-server';
import { assistantMealAppendTargets } from '@/lib/assistant-meal-append';
import { resolveAssistantMealLibrary } from '@/lib/assistant-meal-library';
import { taskStatusAnswer } from '@/lib/assistant-task-status-server';
import { mealReply } from '@/lib/assistant-meal-dialogue';
import { reviewMeal } from '@/lib/assistant-meal-dialogue-server';
import { foodMemoryAnswer } from '@/lib/assistant-food-memory';
import {makeReport} from '@/lib/assistant-routines';
import { manageAssistantPreferences, relevantPreferences } from '@/lib/assistant-preferences';
import { assistantEvidence } from '@/lib/private-assistant-data';
import { financeAssistantAnswer, financeAssistantTopic } from '@/lib/finance-assistant';
import { assistantJson, existingAssistantJob, getAssistantJob, queueAssistantJob, readTravelDrafts, readTravelEdits } from '@/lib/private-assistant-queue';
import { travelReadingResult } from '@/lib/travel-assistant-read';
import { carriesBookedStops, checkedSource, requestsCalendarPlanning, travelWindow, type TravelPlanning } from '@/lib/travel-calendar-planning';
import { savePreviousTrip, travelDraftEvidence } from '@/lib/travel-ai';
import { travelPlanningEvidence } from '@/lib/travel-plan-assistant';
import { assistantWorkflowFormat, isAssistantWorkflow } from '@/lib/assistant-workflow';
import { isPublicTravelSearch, separateTravelSearch } from '@/lib/travel-edit-search';
import { coachOverview } from '@/lib/nutrition-coach-server';
import { dietHistoryEvidence } from '@/lib/nutrition-coach';
import { scheduleFields } from '@/lib/life-organizer';
import { financeEntryColumns } from '@/lib/finance-data';
import { financeEntryInput, type FinanceEntry } from '@/lib/finance';
import { expenseCorrectionFromQuestion, expenseDraftFromQuestion } from '@/lib/assistant-expense';
import { rescheduleDraft, scheduleDraftFromQuestion } from '@/lib/assistant-schedule';
import { deviceToday } from '@/lib/meal-diary';
import { organizerAssistantAnswer } from '@/lib/organizer-assistant';
import { upcomingAssistantBrief } from '@/lib/assistant-brief';
import { serviceState, wakeService } from '@/lib/task-notify';

export const dynamic = 'force-dynamic';



export async function GET(request: Request) {
 const denied = await checkSpace(request);
 if (denied) return denied;
 const params = new URL(request.url).searchParams;
 if (params.get('drafts') === 'travel-edit') return assistantJson(await readTravelEdits(env.DB!));
 if (params.get('drafts') === 'travel') return assistantJson(await readTravelDrafts(env.DB!));
 const id = z.string().uuid().safeParse(params.get('id'));
 if (!id.success) return assistantJson({ error: '提问编号无效。' }, 400);
 return getAssistantJob(env.DB!, id.data);
}

export async function POST(request: Request) {
 const denied = await checkSpace(request, true);
 if (denied) return denied;
 const parsed = assistantQuestion.safeParse(await smallBody(request, attachmentBudget).catch(() => null));
 if (!parsed.success) return assistantJson({ error: '请检查问题和附件格式，或减少附件后重试。' }, 400);
 const input = parsed.data;
 const continuingTrip=!input.attachments&&!input.travel&&!input.travelRead&&!input.expenseEdit&&!input.scheduleEdit&&savePreviousTrip(input.question);
 const itinerary=continuingTrip?input.history.at(-1)?.answer:undefined;
 if(continuingTrip){
  if(!itinerary||!/(?:第\s*[一二三四五六七八九十\d]+\s*天|Day\s*\d+|[一二三四五六七八九十\d]+\s*[天日]游|行程|旅程|旅行路线|住宿|出发地|抵达)/i.test(itinerary)){
   return assistantJson({state:'done',answer:'我没找到上一轮的具体行程。请贴出每天的安排，我会整理成可保存的旅行草稿。',sources:[]});
  }
  input.travelCreate=true;
 }
 if (input.travelResearch && (!input.travel || !isPublicTravelSearch(input.travelResearch))) {
  return assistantJson({ error: '请只提供公开场馆、地名、线路或日期，移除私人资料后再查询。' }, 400);
 }
 if(input.travelSource&&!input.travelCreate) return assistantJson({error:'请在规划新行程时选择参考计划。'},400);
 if ([input.travel, input.travelCreate, input.travelRead, input.scheduleEdit, input.expenseEdit].filter(Boolean).length > 1) {
  return assistantJson({ error: '请一次提交一项助手操作。' }, 400);
 }
 try { new Intl.DateTimeFormat('en', { timeZone: input.timeZone }); }
 catch { return assistantJson({ error: '无法识别当前时区。' }, 400); }
 const db = env.DB!;
 if (input.attachments) {
  if ([input.expenseEdit,input.scheduleEdit,input.travel,input.travelCreate,input.travelRead,input.moduleFollowup,input.mealFollowup,input.workflowFollowup].some(Boolean)) {
   return assistantJson({error:'请先发送附件供奥莉参考。'},400);
  }
  const hash = await foodRevision(JSON.stringify(input));
  const existing = await existingAssistantJob(db,input.id,hash);
  if (existing) return existing;
  const heartbeat = await db.prepare("SELECT ready,last_seen,capabilities FROM bridge_status WHERE id='local'").first<{ready:number;last_seen:number;capabilities:string}>();
  const service = await serviceState('ai',!!heartbeat?.ready&&Date.now()-heartbeat.last_seen<90000,heartbeat?JSON.parse(heartbeat.capabilities):{});
  const mode=routeMode(env,service.online&&service.capabilities.assistantAttachmentsVersion===1);
  const token=mode?crypto.randomUUID():undefined;
  if (!mode&&(!service.online || service.capabilities.assistantAttachmentsVersion!==1)) {
   return assistantJson({error:'附件分析中转尚未就绪，附件已保留，可稍后重试。'},503);
  }
  const queued=await queueAssistantJob(db,input.id,hash,{
   format:attachmentFormat,question:input.question,history:[],evidence:{},attachments:input.attachments,
  },[],undefined,undefined,token);
  if(mode&&token&&queued.status===202)await runDirect(db,input.id,token,mode);
  else if (queued.status===202) await wakeService('ai').catch(()=>{});
  return queued;
 }
 const moduleIntent=moduleActionIntent(input.question);
 const taskAnswer=moduleIntent==='taskBatchEdit'?null:await taskStatusAnswer(db,input);
 if(taskAnswer)return taskAnswer;
 const resume=input.workflowFollowup?await db.prepare("SELECT json_extract(sources,'$.resume.question') AS question,json_extract(sources,'$.resume.today') AS today,json_extract(sources,'$.resume.facts') AS facts,result AS answer FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND json_extract(sources,'$.format')='workflow' AND json_type(sources,'$.resume')='object'").bind(input.workflowFollowup,Date.now()).first<{question:string;today:string;facts:string|null;answer:string}>():null;
 if(input.workflowFollowup && (!resume||input.attachments||input.travel||input.travelRead||input.travelCreate||input.scheduleEdit||input.expenseEdit))return assistantJson({error:'这项任务已过期或上下文已改变，请重新描述。'},409);
 const continued=resume?resume.question+'\n待澄清：'+resume.answer.slice(-400)+'\n用户补充：'+input.question:input.question;
 if(continued.length>1500)return assistantJson({error:'这项任务的补充较长，请合并成一条新请求。'},400);
 const singleOccurrence=moduleIntent==='scheduleOccurrence';
 const workflow = !input.expenseEdit && !input.scheduleEdit && !input.travel && !input.travelCreate && !input.travelRead
  && (!!resume || !singleOccurrence && isAssistantWorkflow(input.question));
 const workflowWeb=workflow&&!resume?separateTravelSearch(input.question):undefined;
 if(workflowWeb&&!isPublicTravelSearch(workflowWeb.query))return assistantJson({error:'公开查询只接受公开地点、机构、线路或日期，请移除私人资料。'},400);
 if(workflow&&!workflowWeb&&/联网|上网|查官网/.test(input.question))return assistantJson({
  state:'done',answer:'请在组合任务后另起一行写「公开查询：场馆名、线路或日期」，公开查询部分只写公开信息。',sources:[],
 });
 const hash = await foodRevision(JSON.stringify(input));
 const existing = await existingAssistantJob(db, input.id, hash);
 if (existing) return existing;
 if (input.travelRead) {
  const result = await travelReadingResult(db, input.travelRead);
  return result ? assistantJson({ state: 'done', ...result }) : assistantJson({ error: '行程或草稿已更新，请重新打开后查询。' }, 409);
 }
 if (input.expenseEdit) {
  const {id,revision}=input.expenseEdit;
  const row=await db.prepare(`SELECT ${financeEntryColumns} FROM finance_entries
   WHERE id=? AND revision=? AND kind='expense' AND subscription_id IS NULL`).bind(id,revision).first<FinanceEntry>();
  if (!row) return assistantJson({error:'这笔支出已更新或不可更正，请回到账本重新选择。'},409);
  const before=financeEntryInput.safeParse(row);
  if (!before.success) return assistantJson({error:'暂时无法读取这笔支出。'},409);
  const result=expenseCorrectionFromQuestion(input.question,before.data);
  return assistantJson({
   state:'done',answer:result.answer,sources:[],
   ...('data' in result?{expenseDraft:{id,revision,before:before.data,data:result.data}}:{}),
  });
 }
 if (input.scheduleEdit) {
  const target=input.scheduleEdit;
  const row=await db.prepare('SELECT payload FROM schedule_entries WHERE id=? AND revision=? AND kind=\'event\' AND repeats=\'none\'')
   .bind(target.id,target.revision).first<{payload:string}>();
  if (!row) return assistantJson({error:'当前日程已更新或不可改期，请回到日程页重新选择。'},409);
  const before=scheduleFields.safeParse(JSON.parse(row.payload));
  if (!before.success) return assistantJson({error:'无法读取这条日程。'},409);
  const result=rescheduleDraft(input.question,deviceToday(new Date(),input.timeZone),before.data);
  return assistantJson({
   state:'done',answer:result.answer,sources:[],
   ...('data' in result?{scheduleDraft:{...target,data:result.data,before:before.data,timeZone:input.timeZone}}:{}),
  });
 }
 const today = deviceToday(new Date(), input.timeZone);
 if(!input.attachments&&/^(?:看看|查看|生成|帮我生成)?(?:本周|我的|近七天)?(?:生活简报|私人简报|训练饮食体重总结)[。！!？?]?$/.test(input.question))return assistantJson({state:'done',answer:await makeReport(db,today,input.timeZone,'both'),sources:[]});
 const actionMode = !workflow && !input.travel && !input.travelCreate;
 const directModule = actionMode ? moduleIntent : null;
 if (actionMode && !input.moduleFollowup) {
  if (!directModule) {
   const found=await assistantSharedSearch(input.question);
   if (found) return assistantJson({state:'done',...found});
  }
  const page = directModule==='sharedFoodCopy'||directModule==='sharedFoodReview'||directModule==='sharedFoodImport'
   ? null:assistantPageAction(input.question,today,currentSpace()?.owner??true);
  if (page) return assistantJson({state:'done',...page});
  if (/生活时间线|时间线[里上中]/.test(input.question) && /查|列|看|筛|有哪些/.test(input.question)) {
   const month=moduleMonth(input.question,today);
   if (!month) return assistantJson({state:'done',answer:'请提供有效月份，例如 2026-12。',sources:[]});
   const matches=(Object.keys(timelineLabels) as TimelineSource[]).filter(key=>input.question.includes(timelineLabels[key]));
   const source=matches.length===1?matches[0]:'';
   const query=new URLSearchParams({month,source});
   const response=await getTimeline(new Request(new URL('/api/life-timeline?'+query,request.url),{headers:request.headers}));
   if (!response.ok) return response;
   const {entries}=await response.json<TimelineResult>();
   const selected=entries.slice(0,12);
   return assistantJson({state:'done',answer:entries.length
    ? month+' 的生活时间线有 '+entries.length+' 条符合条件的记录。'+(entries.length>selected.length?'显示前 '+selected.length+' 条。':'')+
     '\n'+selected.map(row=>row.date+' · '+timelineLabels[row.source]+' · '+row.title.slice(0,120)).join('\n')
    : month+' 没有符合条件的时间线记录。',
    sources:[{name:'打开这个月的生活时间线',href:'/space?section=overview&overviewTab=timeline&timelineMonth='+month+
     (source?'&timelineSource='+source:''),detail:''},...selected.slice(0,6).map(row=>({name:row.title.slice(0,120),href:timelineLink(row),detail:row.date}))],
   });
  }
 }
 if(!input.travel && !input.travelCreate){
  const preference=await manageAssistantPreferences(db,input.question,input.history.at(-1)?.answer);
  if(preference)return assistantJson({state:'done',answer:preference,sources:[]});
 }
 if (actionMode && !directModule) {
  const memory=await foodMemoryAnswer(db,input.question,input.history.at(-1)?.answer);
  if(memory)return assistantJson({state:'done',answer:memory,sources:[]});
  if(input.mealFollowup?.notes && mealReply(input.question,input.mealFollowup)){
   return assistantJson(await reviewMeal(db,input.mealFollowup,'请核对餐食草稿后保存。',input.question));
  }
  const directPortion=mealRemovalRequest(input.question,today)??mealPortionRequest(input.question,today);
  const portion=directPortion??mealPortionFollowupRequest(input.question,input.history.at(-1));
  if(portion){
   const draft=await draftMealPortion(db,input.id,portion,!directPortion);
   if(draft)return assistantJson({state:'done',sources:[],...draft});
  }
  const append = mealAppendRequest(input.question,today,input.history.at(-1)?.question);
  if (append) {
   const appendTargets=await assistantMealAppendTargets(db,append.date,append.title);
   if (!appendTargets.length) return assistantJson({
    state:'done',answer:append.date+' 没有可追加的'+append.title+'记录。你可以让我为那天新建一餐。',sources:[],
   });
   const mealDraft={id:input.id,...append,appendTargets};
   return assistantJson(await reviewMeal(db,mealDraft,appendTargets.length>1?'这天有多条'+append.title+'。请先选择要追加的记录。'
     : append.notes?'核对要追加的食物，确认后会加入这条'+append.title+'记录。':'告诉我要追加什么食物、吃了多少，也可以填在下方。'));
  }
  if(isMealAppendConfirmation(input.question))return assistantJson({
   state:'done',sources:[],answer:'告诉我哪一天、哪一餐，以及要添加的食物和份量，或直接确认对话里的餐食草稿。',
  });
  const draft = mealDraftFromQuestion(input.question, today, input.id);
  let followup = input.mealFollowup && !input.mealFollowup.notes ? mealFollowupNotes(input.question) : null;
  if (!draft && !followup && input.mealFollowup && !input.mealFollowup.notes && mealFollowupLibraryCandidate(input.question)) {
   const { preview } = await resolveAssistantMealLibrary(db, input.question, input.mealFollowup.id);
   if (preview.items.length || preview.remaining.some(item=>item.issue!=='unmatched')) followup = input.question;
  }
  const mealDraft = followup && input.mealFollowup && !draft?.title ? { ...input.mealFollowup, notes: followup } : draft;
  if (mealDraft) return assistantJson(await reviewMeal(db,mealDraft,
   mealDraft.notes?'核对这餐的日期、餐别和内容后，就可以保存到饮食记录。':'告诉我吃了什么、各吃了多少，也可以填在下方。确认后就能保存。'));
 }
 if (actionMode && !directModule) {
  const schedule=scheduleDraftFromQuestion(input.question,deviceToday(new Date(),input.timeZone));
  if (schedule) {
   const available=await db.prepare("SELECT name FROM sqlite_master WHERE name='schedule_entries'").first();
   if (!available) return assistantJson({error:'这个空间暂时无法使用日程。'},503);
   return assistantJson({
    state:'done',answer:schedule.answer,sources:[],
    ...('data' in schedule ? {scheduleDraft:{id:input.id,data:schedule.data,timeZone:input.timeZone}} : {}),
   });
  }
 }
 if (actionMode && !directModule) {
  const expense=expenseDraftFromQuestion(input.question,deviceToday(new Date(),input.timeZone));
  if (expense) {
   const available=await db.prepare("SELECT name FROM sqlite_master WHERE name='finance_entries'").first();
   if (!available) return assistantJson({error:'这个空间暂时无法记账。'},503);
   return assistantJson({
    state:'done',answer:expense.answer,sources:[],
    ...('data' in expense ? {expenseDraft:{id:input.id,data:expense.data}} : {}),
   });
  }
 }
 if (actionMode && !directModule && nutritionGoalQuestion(input.question, input.history.at(-1)?.question)) {
  const available = await db.prepare("SELECT name FROM sqlite_master WHERE name='nutrition_coach_config'").first();
  if (!available) return assistantJson({ error: '这个空间暂时无法评估摄入目标。' }, 503);
  const view = await coachOverview(input.timeZone);
  const { advice, goals } = view;
  const nutritionDraft: AssistantNutritionDraft | undefined = advice.proposed ? {
   before: goals, after: advice.proposed, hash: view.hash, expected: view.expected, timeZone: input.timeZone,
  } : undefined;
  const trend = advice.trend.weekly === null ? '近期体重趋势资料不足。'
   : '估算每周体重变化 ' + advice.trend.weekly + ' kg，设定为 ' + advice.expected + ' kg。';
  const diet = dietHistoryEvidence(view.days, view.today);
  const average = diet.averageConfirmedIntake
   ? '完整记录日平均摄入 ' + Math.round(diet.averageConfirmedIntake.calories_kcal) + ' kcal。'
   : '';
  const current = '目前每日目标为 ' + goals.calories_kcal + ' kcal，蛋白质 ' + goals.protein_g + ' g、碳水 ' + goals.carbs_g + ' g、脂肪 ' + goals.fat_g + ' g。';
  const next = nutritionDraft ? '请核对下方的每日目标草稿，再决定是否应用。' : current;
  return assistantJson({
   state: 'done',
   answer: '近 14 个已结束的日历日有 ' + advice.recordedDays + ' 天饮食记录，其中 ' + advice.completeDays + ' 天确认完整。' + average + trend + '\n\n' + advice.reason + next,
   ...(nutritionDraft ? { nutritionDraft } : {}),
   sources: [{ name: '饮食统计与趋势设置', href: '/space?section=meal&mealTab=statistics', detail: '饮食记录、当前目标及 openGym 称重' }],
  });
 }
 const lastTurn = input.history.at(-1);
 const followupModule = actionMode && !directModule && input.moduleFollowup && lastTurn
  ? await db.prepare("SELECT json_extract(result,'$.kind') AS kind FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND json_extract(sources,'$.format')='module' AND json_extract(result,'$.moduleNeedsDetails')=1")
   .bind(input.moduleFollowup, Date.now()).first<{ kind: NonNullable<ReturnType<typeof moduleActionIntent>> }>()
  : null;
 const requestedModule = directModule ?? followupModule?.kind;
 if (requestedModule === 'album' && currentSpace()?.owner === false) {
  return assistantJson({ state: 'done', answer: '摄影专辑只能由站主创建。', sources: [] });
 }
 const precedingFitness = input.history.at(-1);
 const fitness = !requestedModule && !workflow && !input.travel && !input.travelCreate && (
  isFitnessPlanRequest(input.question) || (
   precedingFitness && isFitnessPlanRequest(precedingFitness.question) &&
   !/[?？]/.test(input.question) && /^(?:每周|一周|我.*(?:器材|增肌|减脂)|主要想|家里有|只有)/.test(input.question)
  )
 );
 const brief = requestedModule || fitness || workflow || input.travel || input.travelCreate ? null : await upcomingAssistantBrief(db, input);
 if (brief) return assistantJson({ state: 'done', ...brief });
 if(actionMode&&!requestedModule&&!fitness&&!input.attachments&&!input.mealFollowup&&!input.moduleFollowup&&!input.workflowFollowup&&needsIntent(input.question)){
  const hb=await db.prepare("SELECT ready,last_seen,capabilities FROM bridge_status WHERE id='local'").first<{ready:number;last_seen:number;capabilities:string}>();
  const ai=await serviceState('ai',!!hb?.ready&&Date.now()-hb.last_seen<90000,hb?JSON.parse(hb.capabilities):{});
  const capable=ai.online&&ai.capabilities.assistantModulesVersion===1&&ai.capabilities.assistantWorkflowVersion===1&&ai.capabilities.privateAssistantVersion===1;
  const mode=routeMode(env,capable),token=mode?crypto.randomUUID():undefined;
  if(mode||capable){
   const result=await queueAssistantJob(db,input.id,hash,{
    format:assistantWorkflowFormat,intentOnly:true,question:input.question,today,history:[],evidence:{},
    workflowStage:{intent:true,owner:currentSpace()?.owner===true}
   },[],undefined,'workflow',token);
   if(mode&&token&&result.status===202)await runDirect(db,input.id,token,mode);
   else if(result.status===202)await wakeService('ai').catch(()=>{});
   return result;
  }
 }
 const financeTopic = requestedModule || fitness || workflow || input.travel || input.travelCreate ? null : financeAssistantTopic(input.question);
 if (financeTopic) {
  return assistantJson({ state: 'done', ...await financeAssistantAnswer(db, input, financeTopic) });
 }
 const organizer = requestedModule || fitness || workflow || input.travel || input.travelCreate ? null : await organizerAssistantAnswer(db, input);
 if (organizer) return assistantJson({ state: 'done', ...organizer });
 const history = input.history.filter(turn => !financeAssistantTopic(turn.question));
 if (input.travel && input.question.length > 800) return assistantJson({ error: '旅行问题请控制在 800 字以内。' }, 400);
 const publicWeb = !input.travel && !input.travelCreate && !assistantDomains(input.question).length
  && /联网|网上查|上网查|官网|开放时间|营业时间|官方(?:来源|资料|信息)|\b(?:web search|official website)\b/i.test(input.question)
  && !/我的(?:记录|日记|账号|预订|行程|票券)|票号|订单号|护照|预约编号|私人链接/.test(input.question);
 let planning:TravelPlanning|undefined;
 if(input.travelCreate&&!continuingTrip&&(input.travelSource||requestsCalendarPlanning(input.question)||carriesBookedStops(input.question))) {
  try {
   const dates=travelWindow(input.question);
   if(!dates) return assistantJson({state:'done',answer:'这趟旅行从哪天开始、到哪天结束？给我起止日期，或开始日期和天数，我就可以核对你的日程。',sources:[],travelNeedsDates:true});
   if(carriesBookedStops(input.question)&&!input.travelSource){
    return assistantJson({state:'done',answer:'请打开那份已有订票的旅行计划，再请奥莉规划新行程。系统会沿用其中已锁定的安排。',sources:[]});
   }
   planning={dates,...(input.travelSource?{source:input.travelSource}:{})};
   await checkedSource(db,planning);
  }catch(cause){
   return assistantJson({state:'done',answer:cause instanceof Error?cause.message:'暂时无法核对行程。',sources:[]});
  }
 }
 const fitnessFacts = fitness ? await fitnessEvidence(db, input.question + '\n' + (precedingFitness?.question ?? '')) : undefined;
 const evidence = requestedModule ? {
  input: { format: moduleActionFormat, moduleKind: requestedModule, question: input.question, today, history: followupModule && lastTurn ? input.history.slice(-3) : [], evidence: await moduleEvidence(db, requestedModule) },
  sources: [],
 } : fitnessFacts ? {
  input: {
   format: fitnessDraftFormat, question: input.question, today,
   history: precedingFitness && isFitnessPlanRequest(precedingFitness.question) ? [precedingFitness] : [],
   evidence: { openGym: fitnessFacts },
  },
  sources: [{ name: 'openGym 训练记录与动作库', href: fitnessHref, detail: '最近 ' + fitnessFacts.recentWorkouts.length + ' 次训练' }],
 } : workflow ? {
  input: { format: assistantWorkflowFormat, question: continued, today: resume?.today??deviceToday(new Date(), input.timeZone), history: [], evidence: resume?{'上次查询的候选（操作前重新核对）':JSON.parse(resume.facts??'[]')}:{} }, sources: [],
 } : input.travelCreate ? {
   ...travelDraftEvidence(planning
    ? input.question.replace(/(?:订单号|票号|确认码|PNR|booking reference)\s*[:：#]?\s*[\w-]+/gi,'[已藏起预订编号]')
     + '\n按 '+planning.dates[0]+' 至 '+planning.dates.at(-1)+' 规划，严格生成 '+planning.dates.length+' 天。私人日程和已锁定安排由站点另行合并，搜索词只使用公开地名、线路及日期。'
    : input.question,input.timeZone,itinerary),
  }
  : input.travel ? await travelPlanningEvidence(db, input.travel, input.question, undefined, input.timeZone)
  : publicWeb ? { input:{ format:'public-web-v1', question:input.question, history:[], evidence:{} }, sources:[] }
  : await assistantEvidence(db, { ...input, history }, currentSpace()?.owner ?? true);
 if (!evidence) return assistantJson({ error: '这份行程已变更，请刷新行程后再问奥莉。' }, 409);
 if ('answer' in evidence) return assistantJson({ state: 'done', answer: evidence.answer, sources: evidence.sources });

 const heartbeat = await db.prepare("SELECT ready,last_seen,capabilities FROM bridge_status WHERE id='local'").first<{ ready: number; last_seen: number; capabilities: string }>();
 const service = routeMode(env,true)==='direct'?{online:false,ready:false,capabilities:{} as Record<string,unknown>}:await serviceState('ai', !!heartbeat?.ready && Date.now() - heartbeat.last_seen < 90000, heartbeat ? JSON.parse(heartbeat.capabilities) : {});
 const capable=service.online&&service.capabilities.privateAssistantVersion===1&&(!workflow||service.capabilities.assistantWorkflowVersion===1)&&(!requestedModule||service.capabilities.assistantModulesVersion===1)&&(!fitness||service.capabilities.assistantFitnessVersion===1)&&(!input.travelCreate||service.capabilities.travelDraftVersion===1)&&!publicWeb&&!workflowWeb&&!input.travelResearch;
 const mode=routeMode(env,capable);
 const token=mode?crypto.randomUUID():undefined;
 if(!mode){
 if (service.capabilities.privateAssistantVersion !== 1 || !service.online) {
  return assistantJson({ error: 'AI 中转暂不可用，请稍后重试。' }, 503);
 }
 if (workflow && service.capabilities.assistantWorkflowVersion !== 1) {
  return assistantJson({ error: '组合任务中转尚未就绪，请稍后重试。' }, 503);
 }
 if (requestedModule && service.capabilities.assistantModulesVersion !== 1) {
  return assistantJson({ error: '模块操作中转尚未就绪，请稍后重试。' }, 503);
 }
 if (fitness && service.capabilities.assistantFitnessVersion !== 1) {
  return assistantJson({ error: '训练计划生成暂未连接，请稍后再试。' }, 503);
 }
 if (input.travelCreate && service.capabilities.travelDraftVersion !== 1) {
  return assistantJson({ error: '多日行程生成暂未连接，请稍后再试。' }, 503);
 }
 }
 const jobInput = workflowWeb ? {
   format:'public-web-v1',question:workflowWeb.query,history:[],evidence:{},
   workflowResearch:{question:workflowWeb.edit,today:deviceToday(new Date(),input.timeZone)},
  } : input.travel && input.travelResearch
  ? { format: 'public-web-v1', question: input.travelResearch, history: [], evidence: {},
   editResearch: { context: input.travel, question: input.question, timeZone: input.timeZone } }
  : planning ? { ...evidence.input, planning } : evidence.input;
 const preferences=('format' in jobInput && jobInput.format==='public-web-v1')||input.travelCreate||input.travel?[]:await relevantPreferences(db,input.question);
 const privateInput=preferences.length?{...jobInput,evidence:{...jobInput.evidence,'用户明确保存的偏好':preferences}}:jobInput;
 const queued = await queueAssistantJob(db, input.id, hash, privateInput, evidence.sources, undefined, requestedModule ? 'module' : fitness ? 'fitness' : workflow ? 'workflow' : input.travelCreate ? 'travel' : input.travel ? { edit: input.travel } : undefined,token);
 if(mode&&token&&queued.status===202)await runDirect(db,input.id,token,mode);
 else if ((requestedModule || fitness || workflow || input.travelCreate || input.travelResearch) && queued.status === 202) await wakeService('ai').catch(() => {});
 return queued;
}
