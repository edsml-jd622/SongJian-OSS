'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {asksPreparation,answerPreparation} from '@/lib/preparation';
import type {LibraryFood as PreparationFood} from '@/lib/meal-composition';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {correctSpokenMeal} from '@/lib/assistant-spoken-meal';
import Routines from './assistant-routines';
import {personalSuggestions,learnWord,learnEdit} from './assistant-voice-terms';
import { Check, Settings2, Pause, Play, ArrowDown, ArrowUp, ArrowUpRight, Mic, Paperclip, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import AssistantAttachmentList from './assistant-attachment-list';
import { assistantAttachmentAccept, prepareAssistantAttachment } from '@/lib/assistant-attachment-reader';
import { assistantAttachments, attachmentBudget, attachmentCount, attachmentDefaultQuestion, type AssistantAttachment } from '@/lib/assistant-attachments';
import { AssistantImport } from './assistant-import';
import SharedDraft from './assistant-shared-draft';
import SharedFoodLibrary,{sharedLibraryCommand} from './shared-food-library';
import AssistantRecordFile from './assistant-record-file';
import AssistantCatalog from './assistant-catalog';
import { AssistantSpaceCommand, spaceCommand } from './assistant-space-command';
import { AssistantFileWorkspace, useWorkspaceFiles } from './assistant-file-workspace';
import { assistantPageAction } from '@/lib/assistant-page-action';
import { useSpaceSession } from './space-session';
import AssistantLauncher from './assistant-launcher';
import SpaceThemeIcon from './space-theme-icon';
import { taskChoiceReply, taskListFollowup } from '@/lib/assistant-task-status';
import { useAssistantVoice, type VoiceClip } from './use-assistant-voice';

import { syncAssistantViewport, useAssistantDialogMotion } from './use-assistant-dialog-motion';
import { spaceApi } from './use-space-data';
import type { AssistantNutritionDraft, AssistantResult, AssistantSource } from '@/lib/private-assistant';
import { assistantContext, assistantFollowUps, readAssistantPrompts, rememberAssistantQuestion } from './assistant-prompts';
import AssistantModuleCard from './assistant-module-card';
import type { ModuleDraft } from '@/lib/assistant-module-actions';
import { savedCards, rememberCard, type SavedCardState } from '@/lib/assistant-saved-card';
import AssistantMealPortionCard from './assistant-meal-portion-card';
import { mealPortionClarification, type MealPortionDraft } from '@/lib/assistant-meal-portion';
import AssistantHealthCard from './assistant-health-card';
import { isMealAppendConfirmation, mealAppendRequest, mealFollowupNotes, mealFollowupLibraryCandidate, type AssistantMealDraft, type AssistantFitnessDraft } from '@/lib/assistant-health-actions';
import { mealReply } from '@/lib/assistant-meal-dialogue';
import { clearMealCheckpoint, readMealCheckpoint, saveMealCheckpoint } from '@/lib/assistant-meal-checkpoint';
import AssistantNutritionCard from './assistant-nutrition-card';
import AssistantScheduleCard from './assistant-schedule-card';
import AssistantExpenseCard from './assistant-expense-card';
import { AssistantWorkflowCard, AssistantWorkflowHistory } from './assistant-workflow-card';
import { isAssistantWorkflow, type WorkflowRecord } from '@/lib/assistant-workflow';
import { isExpenseDraftRequest, type AssistantExpenseDraft } from '@/lib/assistant-expense';
import { isScheduleDraftRequest, type AssistantScheduleDraft, type ScheduleEditTarget } from '@/lib/assistant-schedule';
import { TravelReadingCard } from './assistant-travel-reading';
import type { AssistantTravelRead, TravelReading } from '@/lib/travel-reading';
import { TravelDayCard, TravelDraftCard, TripActionsCard } from './assistant-travel-card';
import { activeTravel, isTravelDayEdit, isTravelTool, travelEditDate, travelOrdinal, travelReadingRequest } from './assistant-travel-context';
import { savePreviousTrip, isTravelCreation, type TravelDraft } from '@/lib/travel-ai';
import type { SavedPlan } from '@/lib/travel-plan';
import type { AssistantQuestion } from '@/lib/private-assistant';
import { carriesBookedStops } from '@/lib/travel-calendar-planning-intent';
import { isPublicTravelSearch, separateTravelSearch } from '@/lib/travel-edit-search';

type Question = { id: string; question: string; clip: VoiceClip | null; attachments?: AssistantAttachment[]; moduleFollowup?: string; mealFollowup?: AssistantMealDraft; workflowRequest?: true; workflowFollowup?:string; scheduleEdit?: ScheduleEditTarget; expenseEdit?: AssistantQuestion['expenseEdit']; travel?: AssistantQuestion['travel']; travelResearch?: string; travelCreate?: true; travelSource?: AssistantQuestion['travelSource']; travelRead?: AssistantTravelRead; travelBatch?: true; resumeTravel?: boolean; tripTool?: string };
type TravelListing = { id: string; state: 'queued'|'processing'|'done'; title: string | null };
type Turn = Question & { savedCard?:SavedCardState; sharedCommand?:ReturnType<typeof sharedLibraryCommand>; catalog?:boolean; setting?:ReturnType<typeof spaceCommand>; workspace?:{href:string;files:File[];title:string}; context: string; workflowNeedsDetails?:true; workflow?: WorkflowRecord; answer: string; sources: AssistantSource[]; nutritionDraft?: AssistantNutritionDraft; mealDraft?: AssistantMealDraft; mealPortionDraft?: MealPortionDraft; mealReplaced?: true; moduleDraft?: ModuleDraft; moduleNeedsDetails?: true; fitnessDraft?: AssistantFitnessDraft; scheduleDraft?: AssistantScheduleDraft; expenseDraft?: AssistantExpenseDraft; travelDraft?: TravelDraft; travelNeedsDates?: true; travelReading?: TravelReading; trip?: SavedPlan };
type Phase = 'searching' | 'queued' | 'thinking' | 'writing';
type Pending = Question & { phase: Phase; partial: string };
type Failure = Question & { message: string };

const phaseText: Record<Phase, string> = {
 searching: '正在查阅你的记录',
 queued: '已提交，等待助手',
 thinking: '正在组织答案',
 writing: '正在生成回答',
};

function pause(signal: AbortSignal, delay: number) {
 return new Promise<void>((resolve, reject) => {
  const abort = () => {
   clearTimeout(timer);
   reject(signal.reason);
  };
  const timer = setTimeout(() => {
   signal.removeEventListener('abort', abort);
   resolve();
  }, delay);
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
 });
}

function VoicePlayback({ clip }: { clip: VoiceClip }) {
 const [url, setUrl] = useState('');
 useEffect(() => {
  const next = URL.createObjectURL(clip.audio);
  setUrl(next);
  return () => URL.revokeObjectURL(next);
 }, [clip]);
 return <div className="assistant-playback">
  {url && <ControlI18n as="audio" controls preload="metadata" src={url} aria-label="回听语音"/>}
  <span>{clip.seconds} <LabelI18n text={"秒语音"}/></span>
 </div>;
}

function UserMessage({ question, clip, attachments }: Question) {
 return <div className="assistant-question">{clip && <VoicePlayback clip={clip}/>}<p>{question}</p>{attachments && <AssistantAttachmentList files={attachments}/>}</div>;
}

function ReplyMark({ moving = false }: { moving?: boolean }) {
 return <div className="assistant-reply-mark" data-moving={moving} aria-hidden="true"><SpaceThemeIcon slot="assistant" fallback={Sparkles} size={15} strokeWidth={2}/></div>;
}

export default function PrivateAssistant({ scope }: { scope: string }) {
 const {owner}=useSpaceSession();
 const [embedded,setEmbedded]=useState(false);
 useEffect(()=>setEmbedded(window.parent!==window&&new URL(location.href).searchParams.has('assistantWorkspace')),[]);
 useWorkspaceFiles(scope);
 useEffect(()=>{if(embedded)window.dispatchEvent(new Event('songjian-workspace-ready'));},[embedded]);
 const originals=useRef(new Map<string,File>());
 const localOnly=useRef(new Set<string>());
 const [workoutChoices,setWorkoutChoices]=useState<string[]>([]);
 const [turns, setTurns] = useState<Turn[]>([]);
 const workflowKey='songjian.assistant.pending-workflow.'+scope;
 useEffect(()=>{
  const controller=new AbortController();
  try {
   const saved=JSON.parse(sessionStorage.getItem(workflowKey)??'null');
   if(saved && typeof saved.id==='string' && typeof saved.question==='string'){
    void spaceApi<AssistantResult>('/api/private-assistant?id='+encodeURIComponent(saved.id),{signal:controller.signal,headers:{'X-Private-Space':scope}}).then(result=>{
     if(!controller.signal.aborted && result.state==='done' && result.workflowNeedsDetails)setTurns(previous=>previous.some(turn=>turn.id===saved.id)?previous:[...previous,{id:saved.id,question:saved.question,clip:null,context:'overview',workflowRequest:true,workflowNeedsDetails:true,answer:result.answer,sources:result.sources}]);
    }).catch(()=>{});
   }
  }catch { /* Storage is optional. */ }
  return ()=>controller.abort();
 },[scope,workflowKey]);
 const settledMeals = useRef(new Set<string>());
 useEffect(()=>{
  const saved=readMealCheckpoint(scope);
  if(saved)setTurns(previous=>previous.length?previous:[{id:saved.mealDraft.id,question:saved.question,answer:saved.answer,
   clip:null,context:'meal',sources:[],mealDraft:saved.mealDraft}]);
 },[scope]);
 useEffect(()=>{
  const saved=savedCards(scope);
  if(saved.length)setTurns(previous=>[...saved.filter(row=>!previous.some(t=>t.id===row.id)).map(row=>({...row,clip:null,sources:[]})),...previous.map(t=>{
   const old=saved.find(row=>row.id===t.id);
   return old?{...t,...old}:t;
  })]);
 },[scope]);
 function saveCard(turn:Turn,state:SavedCardState){
  const {id,question,answer,context,moduleDraft,expenseDraft,mealPortionDraft,scheduleDraft,mealDraft}=turn;
  rememberCard(scope,{id,question,answer,context,moduleDraft,expenseDraft,mealPortionDraft,scheduleDraft,mealDraft,savedCard:state});
  setTurns(previous=>previous.map(t=>t.id===id?{...t,savedCard:state}:t));
 }
 const [draft, setDraft] = useState('');
 const [attachments,setAttachments]=useState<AssistantAttachment[]>([]);
 const [attachmentBusy,setAttachmentBusy]=useState(false);
 const [attachmentError,setAttachmentError]=useState('');
 const fileInput=useRef<HTMLInputElement>(null);
 const attachmentButton=useRef<HTMLButtonElement>(null);
 const readingAttachments=useRef(false);

 async function addAttachments(files:File[]) {
  if(readingAttachments.current||!files.length)return;
  setAttachmentError('');
  readingAttachments.current=true;
  setAttachmentBusy(true);
  const next=[...attachments], errors:string[]=[];
  try {
   for (const file of files) {
    if(next.length>=attachmentCount){errors.push('每条消息最多 4 个附件。');break;}
    try {
     const local=/\.(?:zip|html?)$/i.test(file.name)||(/导入|添加附件|存到|附到|加到/.test(draft)&&!!assistantPageAction('添加附件 '+draft,'',owner)?.sources.length);
     if(!file.size||file.size>64*1024*1024)throw Error('请选择 64 MB 以内的非空文件。');
     const attachment:AssistantAttachment=local?{id:crypto.randomUUID(),name:file.name,kind:'document'}:await prepareAssistantAttachment(file);
     const proposed=[...next,attachment];
     const readable=proposed.filter(row=>!(local&&row.id===attachment.id)&&!localOnly.current.has(row.id));
     if((readable.length&&!assistantAttachments.safeParse(readable).success)||new TextEncoder().encode(JSON.stringify(proposed)).byteLength>attachmentBudget-50000) {
      errors.push(file.name+' 超过本条消息的附件上限。');
      continue;
     }
     originals.current.set(attachment.id,file);if(local)localOnly.current.add(attachment.id);
     next.push(attachment);
    } catch(reason) {errors.push(file.name+' · '+(reason instanceof Error?reason.message:'无法读取。'));}
   }
   setAttachments(next);
   setAttachmentError(errors.join(' '));
  } finally {
   readingAttachments.current=false;
   setAttachmentBusy(false);
  }
 }
 const [pending, setPending] = useState<Pending | null>(null);
 const [failure, setFailure] = useState<Failure | null>(null);
 const [opened, setOpened] = useState(false);
 const [recordTarget,setRecordTarget] = useState<(ScheduleEditTarget & {title:string;kind:'schedule'|'expense'})>();
 const [recentTravel, setRecentTravel] = useState<TravelListing[]>([]);
 const [recentEdits, setRecentEdits] = useState<TravelListing[]>([]);
 const [recentTrip, setRecentTrip] = useState<SavedPlan | null>(null);
 const [composeError, setComposeError] = useState('');
 const [promptContext, setPromptContext] = useState('overview');
 const [prompts, setPrompts] = useState<ReturnType<typeof readAssistantPrompts>>([]);
 const [atBottom, setAtBottom] = useState(true);
 const dialog = useRef<HTMLDialogElement>(null);
 const opener = useRef<HTMLButtonElement>(null);
 const surface = useRef<HTMLDivElement>(null);
 const { open: openDialog, close: closeDialog, reset: resetDialog } = useAssistantDialogMotion(dialog, surface);
 const returnFocus = useRef<HTMLElement | null>(null);
 const title = useRef<HTMLHeadingElement>(null);
 const field = useRef<HTMLTextAreaElement>(null);
 const transcript = useRef<HTMLDivElement>(null);
 const follow = useRef(true);
 const active = useRef<AbortController | null>(null);

 const [voiceAvailable,setVoiceAvailable]=useState(false);
 useEffect(()=>{
  setVoiceAvailable(false);
  if(!opened)return;
  const controller=new AbortController();
  fetch('/api/private-assistant/voice/live?capabilities=1',{headers:{'X-Private-Space':scope},cache:'no-store',signal:controller.signal})
   .then(async r=>r.ok?await r.json() as {available?:boolean}:null).then(result=>{if(!controller.signal.aborted)setVoiceAvailable(result?.available===true)}).catch(()=>{});
  return ()=>controller.abort();
 },[scope,opened]);
 const [voiceMode,setVoiceMode]=useState<'official'|'private'|'choose'>('choose');
 const [voiceSettings,setVoiceSettings]=useState(false);
 const [voiceNames,setVoiceNames]=useState<string[]>([]);
 const preference='songjian:voice:'+scope;
 useEffect(()=>{
  if(!opened)return;
  const preload=document.createElement('link');
  preload.rel='preload';preload.as='script';preload.crossOrigin='anonymous';
  preload.href='/assistant-voice/v1/capture.js';document.head.appendChild(preload);
  return ()=>{preload.remove()};
 },[opened]);
 useEffect(()=>{
  try{
   const mode=localStorage.getItem(preference);
   setVoiceMode(mode==='official'?'official':mode==='private'?'private':'choose');
  }catch{setVoiceMode('choose')}
  setVoiceNames([]);setVoiceSettings(false);
 },[preference]);
 useEffect(()=>{
  const sync=(event:Event)=>{
   const {key,mode}=(event as CustomEvent).detail;
   if(key===preference&&(mode==='official'||mode==='private'))setVoiceMode(mode)
  };
  window.addEventListener('sj-voice-mode',sync);
  return ()=>window.removeEventListener('sj-voice-mode',sync)
 },[preference]);
 function chooseVoice(mode:'official'|'private'){
  setVoiceMode(mode);
  try{localStorage.setItem(preference,mode)}catch{/* session only */}
  setVoiceSettings(false);
 }
 const [continuous,setContinuous]=useState(false);
 const [speaking,setSpeaking]=useState(false);
 const [balance,setBalance]=useState('');
 const spokenText=useRef('');
 const serial=useRef(0),nextMic=useRef(false);
 const voice = useAssistantVoice(scope,voiceMode==='official', text => {
  spokenText.current=correctSpokenMeal(text.trim());
  setDraft(current => [current.trim(),spokenText.current].filter(Boolean).join('\n'));
 },continuous);
 const latestVoice=useRef(voice);latestVoice.current=voice;
 function stopTalk(){
  serial.current++;nextMic.current=false;
  if(speaking)window.speechSynthesis?.cancel();
  setSpeaking(false);setContinuous(false);
  if(voice.active)voice.reset();
 }
 function readAnswer(answer:string){
  const id=++serial.current;
  const speech=new SpeechSynthesisUtterance(answer.slice(0,1200));
  speech.lang='zh-CN';setSpeaking(true);
  speech.onend=()=>{if(id===serial.current){setSpeaking(false);void latestVoice.current.start()}};
  speech.onerror=()=>{if(id===serial.current){setSpeaking(false);setContinuous(false)}};
  speechSynthesis.speak(speech);
 }
 useEffect(()=>{if(continuous)void latestVoice.current.start()},[continuous]);
 useEffect(()=>{
  if(!continuous)return;
  const stop=()=>{if(document.hidden)stopTalk()};
  document.addEventListener('visibilitychange',stop);
  if(!opened||failure||voice.phase==='failed'||voice.error)stopTalk();
  else if(voice.phase==='ready'&&draft.trim()===spokenText.current&&draft.trim()&&!pending&&!nextMic.current){
   nextMic.current=true;field.current?.form?.requestSubmit();
  }else if(nextMic.current&&!pending&&voice.phase==='idle'&&!speaking){
   nextMic.current=false;
   const turn=turns.at(-1);
   if(turn?.answer&&turn.question===spokenText.current&&!turn.mealDraft&&!turn.moduleDraft&&!turn.fitnessDraft&&!turn.scheduleDraft&&!turn.expenseDraft&&!turn.travelDraft)readAnswer(turn.answer);else setContinuous(false);
  }
  return ()=>document.removeEventListener('visibilitychange',stop);
 },[continuous,voice.phase,voice.error,opened,pending,draft,speaking,failure,turns]);
 useEffect(()=>()=>{serial.current++;if(latestVoice.current.active)latestVoice.current.reset()},[scope]);
 useEffect(()=>{
  if(!opened||(!voiceSettings&&voice.phase!=='ready'))return;
  let stale=false;
  fetch('/api/private-assistant/voice/live',{method:'POST',headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify({op:'usage'})})
   .then(r=>r.json() as Promise<Record<string,{remaining:number}>>).then(q=>{if(!stale)setBalance('今日 API 剩余 · 语音 '+q.voice.remaining+' 次 · 问答 '+q.chat.remaining+' 次')})
   .catch(()=>{if(!stale)setBalance('暂时无法读取额度')});
  return ()=>{stale=true};
 },[scope,opened,voiceSettings,voice.phase]);
 useEffect(()=>{
  if(voice.phase!=='recording')return;
  let ignore=false;
  fetch('/api/private-assistant/voice/live',{headers:{'X-Private-Space':scope},cache:'no-store'}).then(async r=>{
   if(!r.ok)return;
   const value=await r.json() as {names:string[]};
   if(!ignore&&Array.isArray(value.names))setVoiceNames(value.names);
  }).catch(()=>{});
  return ()=>{ignore=true};
 },[scope,voice.phase]);
 const suggestions=voice.phase==='ready'?personalSuggestions(draft,voiceNames,scope):[];

 function refreshPrompts() {
  const context = assistantContext();
  setPromptContext(context);
  setPrompts(readAssistantPrompts(scope, context));
 }

 function fillQuestion(question: string) {
  setRecordTarget(undefined);
  setComposeError('');
  setDraft(question);
  field.current?.focus();
 }

 function jumpToLatest() {
  follow.current = true;
  setAtBottom(true);
  if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
 }

 useEffect(() => () => { active.current?.abort(); }, []);
 useEffect(() => {
  const openFromPage = (event: Event) => {
   const { trigger, scheduleTarget, expenseTarget } = (event as CustomEvent<{
    trigger:HTMLElement; scheduleTarget?:ScheduleEditTarget & {title:string};
    expenseTarget?:ScheduleEditTarget & {title:string};
   }>).detail;
   if (!openDialog(trigger)) return;
   returnFocus.current = trigger;
   setRecordTarget(expenseTarget?{...expenseTarget,kind:'expense'}:scheduleTarget?{...scheduleTarget,kind:'schedule'}:undefined);
   setComposeError('');
   refreshPrompts();
   setOpened(true);
   title.current?.focus({ preventScroll: true });
  };
  window.addEventListener('songjian-assistant-open', openFromPage);
  if(new URLSearchParams(location.search).get('brief')==='1'&&opener.current&&!dialog.current?.open)opener.current.click();
  return () => {
   window.removeEventListener('songjian-assistant-open', openFromPage);
  };
 }, [scope, openDialog]);
 useEffect(() => {
  const controller = new AbortController();
  const updated = (event: Event) => {
   const id = (event as CustomEvent<string>).detail;
   void spaceApi<AssistantResult>('/api/private-assistant?id=' + id, { signal: controller.signal }).then(result => {
    if (controller.signal.aborted || result.state !== 'done' || !result.travelDraft) return;
    const next = result.travelDraft;
    setTurns(previous => previous.map(turn => turn.travelDraft?.id === id && turn.travelDraft.revision <= next.revision
     ? { ...turn, travelDraft: next } : turn));
   }).catch(() => {});
  };
  window.addEventListener('songjian-travel-draft-updated', updated);
  return () => { controller.abort(); window.removeEventListener('songjian-travel-draft-updated', updated); };
 }, []);
 useEffect(() => {
  if (!opened) return;
  const controller = new AbortController();
  void spaceApi<TravelListing[]>('/api/private-assistant?drafts=travel', { signal: controller.signal })
   .then(rows => { if (!controller.signal.aborted && Array.isArray(rows)) setRecentTravel(rows); }).catch(() => {});
  void spaceApi<TravelListing[]>('/api/private-assistant?drafts=travel-edit', { signal: controller.signal })
   .then(rows => { if (!controller.signal.aborted && Array.isArray(rows)) setRecentEdits(rows); }).catch(() => {});
  return () => controller.abort();
 }, [opened]);
 useEffect(() => {
  if (opened && follow.current) jumpToLatest();
 }, [opened, turns, pending, failure]);
 useEffect(() => {
  const viewport = window.visualViewport;
  if (!opened || !viewport) return;
  const sync = () => { if (dialog.current) syncAssistantViewport(dialog.current); };
  sync();
  viewport.addEventListener('resize', sync);
  viewport.addEventListener('scroll', sync);
  return () => {
   viewport.removeEventListener('resize', sync);
   viewport.removeEventListener('scroll', sync);
  };
 }, [opened]);

 async function send(message: Question) {
  if (active.current) return;
  const controller = new AbortController();
  const { signal } = controller;
  active.current = controller;
  follow.current = true;
  setFailure(null);
  setPending({ ...message, phase: 'searching', partial: '' });
  const context = assistantContext();
  let retryId = message.id;
  try {
   if (!message.attachments?.length && !message.tripTool && asksPreparation(message.question)) {
    const foods=await spaceApi<PreparationFood[]>('/api/foods?format=units&preparation=1',{signal});
    const answer=answerPreparation(message.question,foods.map(i=>i.food));
    if(answer){
     if(!signal.aborted)setTurns(previous=>[...previous,{...message,context,answer,sources:[]}]);
     return;
    }
   }
   if (message.tripTool) {
    const trip = await spaceApi<SavedPlan>('/api/travel/plans?id=' + message.tripTool, { signal });
    setTurns(previous => [...previous, { ...message, context, answer: '', sources: [], trip }]);
    return;
   }
   const poll = '/api/private-assistant?id=' + message.id;
   const appendConfirmation = isMealAppendConfirmation(message.question);
   const appendTurn = appendConfirmation || mealAppendRequest(message.question,new Date().toISOString().slice(0,10));
   const precedingTurn = turns.at(-1);
   let result = message.resumeTravel ? await spaceApi<AssistantResult>(poll, { signal })
    : await spaceApi<AssistantResult>('/api/private-assistant', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
     id: message.id, question: message.question, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
     ...(message.attachments ? { attachments: message.attachments } : {}),
     ...(message.expenseEdit ? {expenseEdit:message.expenseEdit} : {}),
     ...(message.mealFollowup ? { mealFollowup: message.mealFollowup } : {}),
     ...(message.workflowFollowup ? {workflowFollowup:message.workflowFollowup}:{}),
     ...(message.moduleFollowup ? { moduleFollowup: message.moduleFollowup } : {}),
     ...(message.scheduleEdit ? {scheduleEdit:message.scheduleEdit} : {}),
     ...(message.travelCreate ? { travelCreate: true } : {}),
     ...(message.travelSource ? { travelSource: message.travelSource } : {}),
     ...(message.travel ? { travel: message.travel } : {}),
     ...(message.travelResearch ? { travelResearch: message.travelResearch } : {}),
     ...(message.travelRead ? { travelRead: message.travelRead } : {}),
     history: message.attachments ? [] : message.travelCreate&&savePreviousTrip(message.question)
      ? (precedingTurn?.answer?[{question:precedingTurn.question,answer:precedingTurn.answer}]:[])
      : (appendTurn ? turns.slice(-1).filter(turn=>!!turn.answer&&(!appendConfirmation||!turn.mealDraft)) : turns.filter(turn => message.moduleFollowup ? turn.moduleNeedsDetails : turn.answer && (turn===precedingTurn || !mealPortionClarification(turn.answer)) && !turn.moduleDraft && !turn.moduleNeedsDetails && !isExpenseDraftRequest(turn.question) && !turn.expenseEdit && !turn.mealDraft && !turn.mealPortionDraft && !turn.scheduleDraft && !turn.scheduleEdit && !turn.travel && !turn.travelDraft && !turn.travelReading && !turn.workflowRequest && !turn.sources.some(source => /^\/space\?section=(finance|subscriptions)(?:&|$)/.test(source.href))))
      .slice(-3).map(({ question, answer }) => ({ question, answer })),
    }),
   });
   const started = Date.now(), deadline = started + 20 * 60000;
   while (result.state === 'queued' || result.state === 'processing') {
    const partial = result.state === 'processing' && !message.travel && !message.resumeTravel && !message.workflowRequest ? result.partial ?? '' : '';
    const phase = result.state === 'queued' ? 'queued' : partial ? 'writing' : 'thinking';
    setPending(current => current && (current.phase !== phase || current.partial !== partial) ? { ...current, phase, partial } : current);
    if (Date.now() >= deadline) {
     if (!message.resumeTravel) retryId = crypto.randomUUID();
     throw Error('等待超过时限，可以再试一次。');
    }
    await pause(signal, document.hidden ? 12000 : partial ? 850 : Date.now() - started > 30000 ? 3000 : 1400);
    result = await spaceApi<AssistantResult>(poll, { signal });
   }
   if (result.state === 'failed') {
    if (!message.resumeTravel) retryId = crypto.randomUUID();
    throw Error(result.error);
   }
   const { answer, sources, nutritionDraft, mealDraft, mealPortionDraft, moduleDraft, moduleNeedsDetails, fitnessDraft, scheduleDraft, expenseDraft, travelDraft, travelNeedsDates, travelReading, travelEdit, workflow } = result;
   const changedRecord=scheduleDraft?.before?scheduleDraft:expenseDraft?.before?expenseDraft:undefined;
   const changedKind=scheduleDraft?.before?'schedule':'expense';
   try {
    if(result.workflowNeedsDetails)sessionStorage.setItem(workflowKey,JSON.stringify({id:message.id,question:message.question}));
    else sessionStorage.removeItem(workflowKey);
   }catch { /* The current conversation still works without storage. */ }
   if(mealDraft)saveMealCheckpoint(scope,mealDraft,message.question,answer);
   if (changedRecord) setRecordTarget(current=>current?.kind===changedKind&&current.id===changedRecord.id&&current.revision===changedRecord.revision?undefined:current);
   if (!message.resumeTravel && !message.scheduleEdit && !message.expenseEdit && !isExpenseDraftRequest(message.question)) rememberAssistantQuestion(scope, context, message.question);
   setTurns(previous => [
    ...(mealDraft && mealDraft.id === message.mealFollowup?.id
     ? previous.map<Turn>(turn => turn.mealDraft?.id === mealDraft.id ? { ...turn, mealReplaced: true } : turn)
     : previous),
    { ...message, travel: travelEdit ?? message.travel, context, answer, sources, workflowNeedsDetails:result.workflowNeedsDetails, workflow, nutritionDraft, mealDraft, mealPortionDraft, moduleDraft, moduleNeedsDetails, fitnessDraft, scheduleDraft, expenseDraft, travelDraft, travelNeedsDates, travelReading },
   ]);
  } catch (cause) {
   if (!signal.aborted) {
    if (message.scheduleEdit) window.dispatchEvent(new Event('songjian-schedule-updated'));
    if (message.expenseEdit) window.dispatchEvent(new Event('songjian-finance-updated'));
    setFailure({ ...message, id: retryId, message: cause instanceof Error ? cause.message : '连接暂不可用，请重试。' });
   }
  } finally {
   if (active.current === controller) {
    active.current = null;
    if (!signal.aborted) setPending(null);
   }
  }
 }

 function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const question = draft.trim() || (attachments.length ? attachmentDefaultQuestion : '');
  if (draft.length>1500 || !question || active.current || voice.active || readingAttachments.current || attachmentError) return;
  if(voice.clip)learnEdit(scope,spokenText.current,question,voiceNames);
  const files=attachments.flatMap(row=>originals.current.get(row.id)??[]);
  const actionable=!/不要|不用|取消|如果|假如|怎么|如何|[?？]/.test(question);
  const catalog=actionable&&/(NeoDB|搜.{0,40}(?:收藏|想[看玩读听]))/i.test(question)&&/搜|查找|收藏/i.test(question);
  const setting=spaceCommand(question);
  const sharedCommand=actionable?sharedLibraryCommand(question):undefined;
  let intent=question;
  if(actionable&&files.length&&/加到|存到|保存到|附到|放到/.test(intent))intent='添加附件 '+intent;
  if(actionable&&files.length&&/导入/.test(intent)&&!/(物品|账单|记账|旅行|行程|日记)/.test(intent)){
   const name=files[0].name;
   if(/\.zip$/i.test(name))intent+=' Apple 日记';
   if(/\.html?$/i.test(name))intent+=' 行程 HTML';
  }
  const fileSource=actionable&&files.length?assistantPageAction(intent,'',owner)?.sources[0]:undefined;
  const action=fileSource&&new URL(fileSource.href,location.origin).searchParams.get('assistantAction');
  const workspace=fileSource&&action&&/(?:-files|-import)$/.test(action)?{href:fileSource.href,files,title:action.endsWith('-import')?'预览并导入':'选择记录并添加附件'}:undefined;
  if(action?.endsWith('-import')&&files.length>1){setComposeError('每次导入一个文件，请先移除其他附件。');return;}
  if((catalog||setting||sharedCommand)&&files.length&&!workspace){setComposeError('请先移除与本次操作无关的附件。');return;}
  if(catalog||setting||sharedCommand||workspace){
   setTurns(prev=>[...prev,{id:crypto.randomUUID(),question,clip:voice.clip,attachments,context:assistantContext(),answer:'',sources:[],catalog,setting,sharedCommand,workspace}]);
   voice.reset();setDraft('');setAttachments([]);setComposeError('');originals.current.clear();localOnly.current.clear();return;
  }
  if(attachments.some(row=>localOnly.current.has(row.id))){setComposeError('请说明附件要导入或保存到哪个模块。');return;}
  if (attachments.length) {
   originals.current.clear();localOnly.current.clear();
   const clip=voice.clip;
   voice.reset();
   setDraft('');setComposeError('');setAttachmentError('');setAttachments([]);
   void send({id:crypto.randomUUID(),question,clip,attachments});
   return;
  }
  const last = turns.at(-1);
  if(!recordTarget&&savePreviousTrip(question)){
   if(last?.travelDraft){
    const card=document.getElementById('assistant-turn-'+last.id)?.querySelector<HTMLElement>('.assistant-travel-card');
    card?.scrollIntoView({block:'nearest'});
    const control=card?.querySelector<HTMLElement>('button.assistant-goal-primary')??card?.querySelector<HTMLElement>('a');
    control?.focus();
    setDraft('');setComposeError('');voice.reset();return;
   }
   const clip=voice.clip;
   voice.reset();setDraft('');setComposeError('');
   void send({id:crypto.randomUUID(),question,clip,travelCreate:true});return;
  }
  const previousWorkout=last?.moduleDraft?.action;
  if(!recordTarget && last?.savedCard?.moduleReceipt && !last.savedCard.restored &&
    (previousWorkout?.kind==='workoutAdd'||previousWorkout?.kind==='workoutEdit') &&
    /^(?:把)?[^，。]{0,40}第[一二三四五六七八九十\d]+组.{0,10}(?:改|更正|调整).{0,15}(?:秒|分钟|次|公斤|千克|kg|磅|lb)[。！!]?$/i.test(question) && !/今天|昨天|前天|\d{4}-/.test(question)){
   const names=previousWorkout.kind==='workoutAdd'?previousWorkout.exercises.map(e=>e.name):[previousWorkout.exercise];
   const title=previousWorkout.kind==='workoutAdd'?previousWorkout.title:previousWorkout.workout;
   const prefix=question.split('第')[0].replace(/^把/,'').replace(/的$/,'').trim();
   const exercise=prefix|| (names.length===1?names[0]:'');
   if(!exercise){
    setComposeError('要修改哪个动作？');
    setWorkoutChoices(names);return;
   }
   const clip=voice.clip;voice.reset();setDraft('');setComposeError('');
   void send({id:crypto.randomUUID(),clip,question:'把 '+previousWorkout.date+' 的训练'+(title?'「'+title+'」':'')+'中「'+exercise+'」的'+question.slice(question.indexOf('第'))});return;
  }
  if(!recordTarget && last?.workflowNeedsDetails && taskListFollowup(question,last.answer)){
   setDraft('');setComposeError('');const clip=voice.clip;voice.reset();
   void send({id:crypto.randomUUID(),question,clip,workflowRequest:true,workflowFollowup:last.id});return;
  }
  if (!recordTarget && isAssistantWorkflow(question)) {
   setDraft(''); setComposeError('');
   const clip = voice.clip;
   voice.reset();
   void send({id:crypto.randomUUID(),question,clip,workflowRequest:true});
   return;
  }
  if (recordTarget || isScheduleDraftRequest(question) || isExpenseDraftRequest(question)) {
   setDraft('');setComposeError('');
   const clip=voice.clip;
   const target=recordTarget&&{id:recordTarget.id,revision:recordTarget.revision};
   voice.reset();
   void send({id:crypto.randomUUID(),question,clip,
    scheduleEdit:recordTarget?.kind==='schedule'?target:undefined,
    expenseEdit:recordTarget?.kind==='expense'?target:undefined,
   });
   return;
  }
  if(last?.workflowNeedsDetails && (taskChoiceReply(question,last.answer) || /^(?:选|我选|第|前者|后者|周[一二三四五六日天]|星期|上午|下午|原来那|保持|还是|换到|改到|补充[：:]|\d)/.test(question)) && !/[?？]/.test(question)){
   setDraft('');setComposeError('');const clip=voice.clip;voice.reset();
   void send({id:crypto.randomUUID(),question,clip,workflowRequest:true,workflowFollowup:last.id});return;
  }
  const mealFollowup = last?.mealDraft && !settledMeals.current.has(last.mealDraft.id) &&
   (mealReply(question,last.mealDraft) || !last.mealDraft.notes && (mealFollowupNotes(question) || mealFollowupLibraryCandidate(question))) ? last.mealDraft : undefined;
  const moduleFollowup = last?.moduleNeedsDetails && !/[?？]|^(?:查询|总结|看看|取消|换个|不做了)/.test(question) ? last.id : undefined;
  const dateReply = last?.travelNeedsDates && /\b\d{4}-\d\d-\d\d\b/.test(question)
   && !/体重|饮食|记账|日记|待办|新增日程/.test(question);
  const create = !!dateReply || isTravelCreation(question);
  const requestQuestion = dateReply ? last.question + '\n' + question : question;
  const source = create && carriesBookedStops(requestQuestion) ? activeTravel('') : undefined;
  const travelSource = dateReply ? last.travelSource ?? (source && !source.draft ? {tripId:source.tripId,revision:source.revision} : undefined)
   : source && !source.draft ? {tripId:source.tripId,revision:source.revision} : undefined;
  const search = !create ? separateTravelSearch(question) : undefined;
  const editableQuestion = search?.edit ?? question;
  const current = !create ? activeTravel(editableQuestion) : undefined;
  const followsEdit = last?.travel && current?.tripId === last.travel.tripId && current.dayId === last.travel.dayId
   && /^(?:那就|还是|再晚|再早|改成|换成)/.test(editableQuestion)
   && !/饮食|体重|订阅|记账|日记|训练|待办/.test(editableQuestion);
  const wantsEdit = !create && (isTravelDayEdit(editableQuestion) || !!followsEdit);
  const editQuestion = wantsEdit ? editableQuestion : question;
  const latestDraft = turns.findLast(turn => turn.travelDraft)?.travelDraft;
  const index = (travelOrdinal(editQuestion) ?? 1) - 1;
  const requestedDate = travelEditDate(editQuestion);
  const selectDay = (plan: SavedPlan | TravelDraft['plan']) => requestedDate
   ? plan.days.find(day => day.date === requestedDate) : plan.days[index];
  const workingDay = latestDraft && latestDraft.id !== recentTrip?.id ? selectDay(latestDraft.plan) : undefined;
  const draftContext = latestDraft && workingDay ? { tripId: latestDraft.id, dayId: workingDay.id, revision: latestDraft.revision, draft: true as const } : undefined;
  const fallbackDay = recentTrip ? selectDay(recentTrip) : undefined;
  const fallback: AssistantQuestion['travel'] = !current && recentTrip && fallbackDay && assistantContext() !== 'travel'
   ? { tripId: recentTrip.id, revision: recentTrip.revision, dayId: fallbackDay.id, draft: undefined } : undefined;
  if (wantsEdit && !current && document.querySelector('.travel-planner[data-travel-dirty="true"]')) {
   setComposeError('请先保存旅行计划里的修改。'); return;
  }
  const openPlan = document.querySelector('.travel-planner[data-travel-id]');
  const editContext = current ?? (openPlan ? undefined : draftContext ?? fallback);
  if (wantsEdit && !editContext && (openPlan || assistantContext() === 'travel')) {
   setComposeError(openPlan ? '当前行程里找不到指定日期，请核对后重试。' : '请先打开要修改的旅行计划。'); return;
  }
  const clip = voice.clip;
  if (wantsEdit && editContext && (search || /联网|上网|官网核实/.test(question)) && (!search || !isPublicTravelSearch(search.query))) {
   setComposeError('请在修改要求后另起一行写「公开查询：场馆名、线路或日期」，只写可公开检索的信息。'); return;
  }
  const tripTool = !wantsEdit && !create && isTravelTool(question) ? (current ?? fallback)?.tripId : undefined;
  const reading = !create && !wantsEdit && !tripTool ? travelReadingRequest(question) : undefined;
  let travelRead: AssistantTravelRead | undefined;
  if (reading) {
   const open = activeTravel('');
   const hasOpen = !!document.querySelector('.travel-planner[data-travel-id]');
   if (hasOpen && !open) { setComposeError('请先保存旅行页上的修改，再查询这份行程。'); return; }
   const selected = current ?? draftContext ?? fallback;
   const context = hasOpen ? open : selected ?? (latestDraft && latestDraft.id !== recentTrip?.id
    ? { tripId:latestDraft.id,revision:latestDraft.revision,draft:true as const } : recentTrip
     ? { tripId:recentTrip.id,revision:recentTrip.revision,draft:undefined } : undefined);
   if (!context && assistantContext() === 'travel') {
    setComposeError('请先打开一份旅行计划或行程草稿。'); return;
   }
   if (context) {
    const { tripId, revision, draft: working } = context;
    const base = { tripId, revision, draft:working };
    if (reading.view === 'trip-transit') travelRead = { ...base, view:reading.view };
    else {
     const selectedDay = hasOpen ? current : selected;
     const day = reading.date ? {date:reading.date} : selectedDay ? {id:selectedDay.dayId} : undefined;
     if (!day) { setComposeError('这份行程里找不到指定的天数。'); return; }
     travelRead = { ...base, view:reading.view, day };
    }
   }
  }
  setDraft(''); setComposeError('');
  voice.reset();
  void send({ id: crypto.randomUUID(), question:wantsEdit ? (followsEdit ? '先前的修改要求：' + last.question.slice(-240) + '\n本次要求以此为准：' + editQuestion.slice(0, 530) : editQuestion) : requestQuestion, clip, moduleFollowup, mealFollowup, travelSource, travelCreate: create ? true : undefined,
   travel: wantsEdit ? editContext : undefined, travelResearch: wantsEdit && editContext ? search?.query : undefined, travelRead, travelBatch: reading?.batch, tripTool });
 }

 function closeAssistant() {
  setVoiceSettings(false);
  if (voice.active) voice.reset();
  dialog.current?.querySelectorAll('audio').forEach(audio=>audio.pause());
  closeDialog(returnFocus.current??opener.current);
 }

 const lastTurn = turns.at(-1);
 const followUps = !lastTurn ? [] : lastTurn.context === promptContext
  ? assistantFollowUps(lastTurn.sources, turns.map(turn => turn.question)) : prompts.slice(0, 2);

 useSetting('voice',()=>{opener.current?.click();setVoiceSettings(true)},!embedded);
 if(embedded)return <span hidden data-assistant-file-scope={scope}/>;
 return <>
  <AssistantLauncher scope={scope} buttonRef={opener} onOpen={() => {
   if (!openDialog(opener.current)) return;
   returnFocus.current=opener.current;
   setRecordTarget(undefined);
   refreshPrompts();
   setOpened(true);
   title.current?.focus({ preventScroll: true });
  }}/>

  <dialog className="assistant-dialog" ref={dialog} aria-labelledby="assistant-title" onCancel={event => {
   if(event.target!==event.currentTarget)return;
   event.preventDefault();
   closeAssistant();
  }} onClose={event => {
   // The native close event can arrive after a quick reopen.
   if (event.currentTarget.open) return;
   resetDialog();
   setOpened(false);
   setRecordTarget(undefined);
   const focus = returnFocus.current?.isConnected ? returnFocus.current : opener.current;
   returnFocus.current = null;
   focus?.focus({ preventScroll: true });
  }}>
   <div className="assistant-surface" ref={surface}>
    <header className="assistant-header">
     <div className="assistant-identity"><SpaceThemeIcon slot="assistant" fallback={Sparkles} size={17} strokeWidth={2}/><h2 id="assistant-title" ref={title} tabIndex={-1}><LabelI18n text={"AI 助手"}/></h2></div>
     <ControlI18n as="button" type="button" className="assistant-voice-settings" style={voiceAvailable?undefined:{display:"none"}} aria-label="语音设置" aria-expanded={voiceSettings} disabled={voice.active} onClick={()=>setVoiceSettings(!voiceSettings)}><Settings2 size={19}/></ControlI18n>
     <ControlI18n as="button" type="button" className="assistant-close" aria-label="关闭 AI 助手" onClick={closeAssistant}><X size={19} aria-hidden="true"/></ControlI18n>
    </header>

    <div className="assistant-conversation">
     <ControlI18n as="div" className="assistant-transcript" ref={transcript} role="region" aria-label="对话" tabIndex={0} onScroll={event => {
      const node = event.currentTarget;
      const close = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
      follow.current = close;
      setAtBottom(close);
     }}>
      {opened && <><Routines scope={scope}/><AssistantWorkflowHistory/></>}
      {!turns.length && !pending && !failure && <div className="assistant-intro">
       <div className="assistant-intro-mark" aria-hidden="true"><SpaceThemeIcon slot="assistant" fallback={Sparkles} size={23} strokeWidth={2}/></div>
       <h3><LabelI18n text={"今天想了解什么？"}/></h3>
       {!!recentTravel.length && <details className="assistant-travel-resume"><summary><LabelI18n text={"继续旅行草稿"}/></summary>
        {recentTravel.map(row => <button type="button" key={row.id} onClick={() => void send({
         id: row.id, question: row.title ?? '继续生成旅行行程', clip: null, resumeTravel: true,
        })}>{row.title ?? '生成中的旅行草稿'}</button>)}
       </details>}
       {!!recentEdits.length && <details className="assistant-travel-resume"><summary><LabelI18n text={"继续行程修改"}/></summary>
        {recentEdits.map(row => <button type="button" key={row.id} onClick={() => void send({
         id: row.id, question: row.title ?? '继续行程修改', clip: null, resumeTravel: true,
        })}>{row.title ?? '行程修改'}</button>)}
       </details>}
       <div className="assistant-prompts">{prompts.map(({ title: name, question, icon: Icon }) => <button type="button" key={question} disabled={voice.active || !!voice.clip} onClick={() => fillQuestion(question)}><Icon size={16} aria-hidden="true"/><span><b>{name}</b><span>{question}</span></span><ArrowUpRight size={15} aria-hidden="true"/></button>)}</div>
      </div>}

      {turns.map(turn => <article className="assistant-turn" id={'assistant-turn-'+turn.id} key={turn.id}>
       <UserMessage {...turn}/>
       <div className="assistant-reply"><ReplyMark/><div>
        {!turn.travel && turn.answer && <p className="assistant-answer" dir="auto">{turn.answer}</p>}
        {turn.sharedCommand?.action==='draft'?<SharedDraft question={turn.question}/>:turn.sharedCommand&&<SharedFoodLibrary command={turn.sharedCommand} createRequest={0}/>}
        {turn.catalog&&<AssistantCatalog question={turn.question}/>}
        {turn.setting&&<AssistantSpaceCommand command={turn.setting}/>}
        {turn.workspace&&(turn.workspace.files.length===1&&/assistantAction=(finance|journal|possessions)-import/.test(turn.workspace.href)?<AssistantImport action={new URL(turn.workspace.href,location.origin).searchParams.get('assistantAction')!} file={turn.workspace.files[0]}/>:(/assistantAction=travel-files/.test(turn.workspace.href)||(turn.workspace.files.length===1&&/assistantAction=pet-files/.test(turn.workspace.href)&&/附件/.test(turn.question)))?<AssistantRecordFile travel={turn.workspace.href.includes('travel-files')} files={turn.workspace.files}/>:<AssistantFileWorkspace {...turn.workspace} scope={scope}/>)}
        {turn.travelReading && turn.travelRead && <TravelReadingCard reading={turn.travelReading} context={turn.travelRead} autoLookup={turn.travelBatch} onAdopted={async revision => {
         const travelRead = { ...turn.travelRead!, revision };
         const updated = await spaceApi<AssistantResult>('/api/private-assistant', {
          method:'POST',headers:{'Content-Type':'application/json'}, body:JSON.stringify({
           id:crypto.randomUUID(),question:turn.question,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,travelRead,
          }),
         });
         if (updated.state !== 'done' || !updated.travelReading) throw Error('这份行程已更新，请重新查询。');
         setTurns(previous => previous.map(item => item.id !== turn.id ? item : {
          ...item,answer:updated.answer,sources:updated.sources,travelReading:updated.travelReading,travelRead,travelBatch:undefined,
         }));
         if (!travelRead.draft && recentTrip?.id === travelRead.tripId) {
          void spaceApi<SavedPlan>('/api/travel/plans?id=' + travelRead.tripId).then(setRecentTrip).catch(() => {});
         }
        }}/>} 
        {turn.workflow && <AssistantWorkflowCard initial={turn.workflow}/>}
        {turn.travelDraft && <TravelDraftCard draft={turn.travelDraft} onSaved={setRecentTrip}/>}
        {turn.travel && <TravelDayCard id={turn.id} review={{ context: turn.travel, answer: turn.answer }} onSaved={() => {
         if (recentTrip && recentTrip.id === turn.travel?.tripId) void spaceApi<SavedPlan>('/api/travel/plans?id=' + recentTrip.id).then(setRecentTrip).catch(() => {});
        }}/>}
        {turn.trip && <TripActionsCard plan={turn.trip}/>}
        {turn.nutritionDraft && <AssistantNutritionCard draft={turn.nutritionDraft}/>}
        {turn.mealPortionDraft && <AssistantMealPortionCard initial={turn.savedCard} onReceipt={state=>saveCard(turn,state)} draft={turn.mealPortionDraft} scope={scope}/>}
        {turn.mealDraft && !turn.mealDraft.suggestion && !turn.mealDraft.quantityQuestion && !turn.mealReplaced && <AssistantHealthCard kind="meal" initial={turn.savedCard} onReceipt={state=>saveCard(turn,state)} draft={turn.mealDraft} scope={scope} onSettled={id => { settledMeals.current.add(id); clearMealCheckpoint(scope,id); }}/>}
        {turn.moduleDraft && <AssistantModuleCard initial={turn.savedCard} onReceipt={state=>saveCard(turn,state)} draft={turn.moduleDraft} scope={scope}/>}
        {turn.fitnessDraft && <AssistantHealthCard kind="fitness" draft={turn.fitnessDraft} scope={scope}/>} 
        {turn.scheduleDraft && <AssistantScheduleCard initial={turn.savedCard} onReceipt={state=>saveCard(turn,state)} draft={turn.scheduleDraft}/>}
        {turn.expenseDraft && <AssistantExpenseCard initial={turn.savedCard} onReceipt={state=>saveCard(turn,state)} draft={turn.expenseDraft}/>}
        {!!turn.sources.length && <details className="assistant-sources" open={turn.sources.some(source=>source.href.startsWith('/api/private-assistant/export?')||source.href.includes('assistantAction='))||undefined}><summary>{turn.sources.some(source=>source.href.startsWith('/api/private-assistant/export?')||source.href.includes('assistantAction='))?'继续操作':turn.sources.some(source => /^https?:\/\//.test(source.href)) ? '查看参考来源' : '查询了哪些记录'}</summary><ul>{turn.sources.map(source => <li key={source.href}><a href={source.href} {...(/^https?:\/\//.test(source.href) ? {target:'_blank',rel:'noopener noreferrer'} : {})}>{source.name}</a> <small>{source.detail}</small></li>)}</ul></details>}
       </div></div>
      </article>)}
      {!!followUps.length && !pending && !failure && !draft && !voice.active && !voice.clip &&
       <ControlI18n as="div" className="assistant-follow-ups" role="group" aria-label="推荐追问">{followUps.map(({ question }) =>
        <button type="button" key={question} onClick={() => fillQuestion(question)}>{question}</button>)}</ControlI18n>}
      {pending && <article className="assistant-turn" key={pending.id} aria-busy="true">
       <UserMessage {...pending}/>
       <div className="assistant-reply"><ReplyMark moving/><div className="assistant-live">
        {pending.partial
         ? <p className="assistant-answer" dir="auto">{pending.partial}<span className="assistant-stream-point" aria-hidden="true"/></p>
         : <p className="assistant-wait"><span aria-hidden="true" className="assistant-wait-dots"><i/><i/><i/></span><span>{phaseText[pending.phase]}</span></p>}
       </div></div>
      </article>}
      {failure && <article className="assistant-turn" key={failure.id}>
       <UserMessage {...failure}/>
       <div className="assistant-reply"><ReplyMark/><div>
        <p className="assistant-error" role="alert">{failure.message}</p>
        <button className="assistant-retry" type="button" disabled={voice.active} onClick={() => void send(failure)}><RotateCcw size={14} aria-hidden="true"/><LabelI18n text={"重试这条消息"}/></button>
       </div></div>
      </article>}
     </ControlI18n>
     {!atBottom && <ControlI18n as="button" type="button" className="assistant-latest" onClick={jumpToLatest} aria-label="回到最新消息"><ArrowDown size={18} aria-hidden="true"/></ControlI18n>}
    </div>
    <span role="status" className="assistant-sr-only">{pending ? phaseText[pending.phase] : turns.length && !failure ? turns.at(-1)?.answer : ''}</span>

    <form className="assistant-composer" onSubmit={submit}>
     {continuous&&<div className="voice-suggestions"><button type="button" onClick={stopTalk}><LabelI18n text={"结束连续对话"}/></button>{speaking&&<button type="button" onClick={()=>{serial.current++;speechSynthesis.cancel();setSpeaking(false);void voice.start()}}><LabelI18n text={"打断并说话"}/></button>}</div>}
     {(voice.active||voice.clip)&&<small role="status">{voice.engine} {voice.clip&&!voice.active?balance:''}</small>}
     {voiceSettings&&<ControlI18n as="section" className="voice-options" aria-label="语音设置">
      <small>{balance||'正在读取额度…'}</small>
      <button type="button" disabled={continuous||!!pending||!!draft||!!voice.clip||!!attachments.length||voiceMode==='choose'||typeof speechSynthesis==='undefined'} onClick={()=>{setVoiceSettings(false);setContinuous(true)}}><b><LabelI18n text={"连续对话"}/></b><small><LabelI18n text={"停顿后自动发送，朗读回答并继续听。每轮单独计次，可随时结束。"}/></small></button>
      <button type="button" onClick={()=>{localStorage.removeItem('voice-edits.'+scope);setVoiceSettings(false)}}><LabelI18n text={"清除本机纠错记忆"}/></button>
      <button type="button" aria-pressed={voiceMode==='official'} onClick={()=>chooseVoice('official')}><b><LabelI18n text={"OpenAI 实时转写"}/></b><small><LabelI18n text={"录音发给 OpenAI，按量计费。不可用时尝试已配置的私人转写。"}/></small></button>
      <button type="button" aria-pressed={voiceMode==='private'} onClick={()=>chooseVoice('private')}><b><LabelI18n text={"仅私人服务器"}/></b><small><LabelI18n text={"使用自托管语音识别，转写时不向 OpenAI 发送录音。"}/></small></button>
     </ControlI18n>}
     {suggestions.length>0&&<div className="voice-suggestions">{suggestions.map(({at,from,to})=><button type="button" key={to} onClick={()=>{learnWord(scope,from,to);setDraft(draft.slice(0,at)+to+draft.slice(at+from.length));field.current?.focus()}}>{from} → {to}</button>)}</div>}
     {draft.length>1500&&<p role="alert" className="assistant-error"><LabelI18n text={"文字已保留，请缩短到 1500 字以内再发送。"}/></p>}
     {workoutChoices.length>0&&<div>{workoutChoices.map(name=><button key={name} type="button" className="secondary" onClick={()=>{setDraft(name+draft.slice(draft.indexOf('第')));setWorkoutChoices([]);setComposeError('');field.current?.focus();}}>{name}</button>)}</div>}
     {recordTarget && <div className="assistant-travel-mode assistant-schedule-target"><span>{recordTarget.kind==='schedule'?'改期':'更正支出'} · {recordTarget.title}</span>
      <button type="button" onClick={()=>setRecordTarget(undefined)}>{recordTarget.kind==='schedule'?'取消改期':'取消更正'}</button></div>}
     {composeError && <p className="assistant-error" role="alert">{composeError}</p>}
     {voice.error && <p className="assistant-error" role="alert">{voice.error}</p>}
     <label className={voice.phase === 'ready' ? 'assistant-label' : 'assistant-sr-only'} hidden={voice.active} htmlFor="assistant-question">{voice.phase === 'ready' ? '语音转写，可编辑' : '你的问题'}</label>
     {voice.active&&<div className="voice-live">
      {voice.partial&&<div className="voice-preview" dir="auto">{voice.partial.slice(-90)}</div>}
      <div className="voice-controls">
       <ControlI18n as="button" type="button" aria-label="取消录音" onClick={continuous?stopTalk:voice.reset}><X size={19}/></ControlI18n>
       {voice.phase==='recording'?<>
        <div className="voice-wave" ref={voice.wave} aria-hidden="true">{Array.from({length:32},(_,i)=><i key={i}/>)}</div>
        <span aria-label={voice.paused?'录音已暂停':'录音中'}>{Math.floor(voice.seconds/60)}:{String(voice.seconds%60).padStart(2,'0')}</span>
        <button type="button" aria-label={voice.paused?'继续录音':'暂停录音'} onClick={voice.togglePause}>{voice.paused?<Play size={17}/>:<Pause size={17}/>}</button>
        <ControlI18n as="button" className="voice-finish" type="button" aria-label="结束录音" onClick={voice.stop}><Check size={20}/></ControlI18n>
       </>:<span role="status">{voice.phase==='permission'?'正在请求麦克风…':voice.phase==='loading'?'正在准备转写…':'正在整理文字…'}</span>}
      </div>
     </div>}
     {voice.clip && !voice.active && <div className="assistant-voice-draft">
      <VoicePlayback clip={voice.clip}/>
      {voice.phase === 'failed' && <button type="button" className="assistant-voice-retry" onClick={voice.retry}><LabelI18n text={"重试转写"}/></button>}
      <ControlI18n as="button" type="button" className="assistant-voice-delete" aria-label="移除录音" onClick={voice.reset}><Trash2 size={17} aria-hidden="true"/></ControlI18n>
     </div>}
     <AssistantAttachmentList files={attachments} disabled={attachmentBusy} onRemove={id=>{originals.current.delete(id);localOnly.current.delete(id);setAttachments(current=>current.filter(item=>item.id!==id));requestAnimationFrame(()=>attachmentButton.current?.focus({preventScroll:true}));}}/>
     {attachmentBusy&&<p className="assistant-attachment-status" role="status"><LabelI18n text={"正在读取附件…"}/></p>}
     {attachmentError&&<div className="assistant-attachment-recovery">
      <p className="assistant-error" id="assistant-attachment-error" role="alert">{attachmentError}</p>
      <button type="button" className="assistant-retry" onClick={()=>{
       setAttachmentError('');
       requestAnimationFrame(()=>(attachmentButton.current?.disabled ? field.current : attachmentButton.current)?.focus({preventScroll:true}));
      }}><LabelI18n text={"移除失败附件"}/></button>
     </div>}
     <input ref={fileInput} type="file" multiple hidden accept={assistantAttachmentAccept+',.zip,.html,.htm'} onChange={event=>{
      const files=Array.from(event.target.files??[]);event.target.value='';void addAttachments(files);
     }}/>
     <div className="assistant-input-row" style={voice.active?{display:"none"}:undefined}>
      <textarea id="assistant-question" onKeyDown={event=>{
       if(event.key!=='Enter'||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||
          event.nativeEvent.isComposing||event.keyCode===229||!window.matchMedia('(any-pointer: fine)').matches)return;
       event.preventDefault();
       if(!event.repeat)event.currentTarget.form?.requestSubmit();
      }} aria-describedby={attachmentError ? "assistant-attachment-error" : undefined} ref={field} rows={2} maxLength={1500} value={draft} onChange={event => {setWorkoutChoices([]);setDraft(event.target.value);}} placeholder={recordTarget?.kind==='expense'?'例如：改成 CNY 32.50':recordTarget?.kind==='schedule'?'例如：改到明天下午4点':'问问你的私人记录'}/>
      <ControlI18n as="button" type="button" ref={attachmentButton} className="assistant-attach" aria-label="添加文件或图片" title="添加文件或图片" disabled={!!pending||attachmentBusy||attachments.length>=attachmentCount} onClick={()=>fileInput.current?.click()}><Paperclip size={20} aria-hidden="true"/></ControlI18n>
      <ControlI18n as="button" type="button" className="assistant-mic" style={voiceAvailable?undefined:{display:"none"}} aria-label="录制语音" disabled={!!pending||voice.active||!!voice.clip}
       onClick={()=>{field.current?.blur();if(voiceMode==='choose'){setVoiceSettings(true);return}setVoiceSettings(false);void voice.start()}}><Mic size={19} aria-hidden="true"/></ControlI18n>
      <button className="assistant-send" type="submit" disabled={draft.length>1500 || !!pending || voice.active || attachmentBusy || !!attachmentError || (!draft.trim()&&!attachments.length)}
       aria-label={voice.clip ? '发送语音' : '发送问题'}><ArrowUp size={20} aria-hidden="true"/></button>
     </div>
     <small hidden={voice.active}>{!voiceAvailable?'':voiceMode==='official'?'录音发给 OpenAI 实时转写。':voiceMode==='private'?'仅在私人服务器转写。':'本机转写已停用，请先选择转写方式。'}<LabelI18n text={"收支和订阅由站点直接查询。其他问答可能将相关记录或你发送的附件内容发给 OpenAI。"}/></small>
    </form>
   </div>
  </dialog>
 </>;
}

import {useSetting} from "./settings-target";
