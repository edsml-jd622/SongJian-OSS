'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { assistantMealInput, mealSlots, type AssistantMealDraft, type AssistantFitnessDraft, type AssistantMealLibraryPreview } from '@/lib/assistant-health-actions';
import { spaceApi } from './use-space-data';

import type { SavedCardProps } from '@/lib/assistant-saved-card';
type Props = SavedCardProps & { scope: string } & (
 { kind: 'meal'; draft: AssistantMealDraft; onSettled?: (id: string) => void } | { kind: 'fitness'; draft: AssistantFitnessDraft }
);

export default function AssistantHealthCard(props: Props) {
 const meal = props.kind === 'meal' ? props.draft : null;
 const [date, setDate] = useState(props.initial?.date??meal?.date ?? '');
 const [title, setTitle] = useState<typeof mealSlots[number] | ''>(meal?.title ?? '');
 const targets=meal?.appendTargets;
 const [targetId,setTargetId]=useState(props.initial?.mealId??(targets?.length===1?targets[0].id:''));
 const target=targets?.find(item=>item.id===targetId);
 const [notes, setNotes] = useState(meal?.notes ?? '');
 const [analyze, setAnalyze] = useState(!!targets);
 const [libraryCheck, setLibraryCheck] = useState<{ notes: string; value?: AssistantMealLibraryPreview; error?: string }>();
 const [refreshLibrary, setRefreshLibrary] = useState(0);
 const [canUndo,setCanUndo]=useState(!!props.initial&&!props.initial.restored);
 const [analysisQueued, setAnalysisQueued] = useState(!!props.initial?.queued);
 const mealId = meal?.id;
 const library = libraryCheck?.notes === notes.trim() ? libraryCheck?.value : undefined;
 const libraryError = libraryCheck?.notes === notes.trim() ? libraryCheck?.error : undefined;
 const endpoint = '/api/private-assistant/health-actions';
 const scope = props.scope;
 const [pending, setPending] = useState(false);
 const [status, setStatus] = useState<'open' | 'saved' | 'restored' | 'cancelled'>(props.initial?(props.initial.restored?'restored':'saved'):'open');
 const [href, setHref] = useState(props.initial?'/space?section=meal&mealDate='+props.initial.date:'');
 const [error, setError] = useState('');
 const submitting = useRef(false);
 const statusRef = useRef<HTMLParagraphElement>(null);
 const heading = meal ? targets ? '追加餐食草稿' : '餐食草稿' : '训练计划草稿';

 useEffect(() => {
  if (status !== 'open') statusRef.current?.focus({ preventScroll: true });
 }, [status]);

 useEffect(() => {
  const contents = notes.trim();
  if (!mealId || !contents || status!=='open') return;
  const controller = new AbortController();
  const timer = setTimeout(() => {
   void spaceApi<AssistantMealLibraryPreview>(endpoint, {
    method:'POST', signal:controller.signal,
    headers:{'Content-Type':'application/json','X-Private-Space':scope},
    body:JSON.stringify({action:'meal-preview',id:mealId,notes:contents}),
   }).then(value=>{if(!controller.signal.aborted)setLibraryCheck({notes:contents,value});})
    .catch(()=>{if(!controller.signal.aborted)setLibraryCheck({notes:contents,error:'食物库暂时无法读取。'});});
  }, 250);
  return () => { clearTimeout(timer); controller.abort(); };
 }, [mealId, notes, scope, refreshLibrary,status]);

 async function save(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (submitting.current || status !== 'open') return;
  const mealData = meal ? assistantMealInput.safeParse({ id: meal.id, date, title, notes, analyze }) : null;
  if (mealData && !mealData.success) {
   setError('请填写餐食日期、餐别及吃喝内容。');
   return;
  }
  if (meal && (!library || targets&&!target)) return;
  const body = mealData?.success ? { action: 'meal', data: mealData.data, libraryReceipt: library?.receipt, ...(target?{appendTarget:{id:target.id,revision:target.revision}}:{}) } : { action: 'fitness', id: props.draft.id };
  submitting.current = true;
  setPending(true);
  setError('');
  try {
   const result = await spaceApi<{ href?: string; analysisQueued?: boolean;undo?:boolean;restored?:boolean }>(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Private-Space': props.scope },
    body: JSON.stringify(body),
   });
   setAnalysisQueued(!!result.analysisQueued);
   setHref(meal ? '/space?section=meal&mealDate=' + date : result.href ?? '/space?section=fitness');
   if (props.kind === 'meal') {
    props.onSettled?.(props.draft.id);
    window.dispatchEvent(new Event('songjian-meals-updated'));
   }
   setCanUndo(result.undo===true);
   if(target&&(result.undo===true||result.restored))props.onReceipt?.({restored:!!result.restored,mealId:target.id,date,queued:!!result.analysisQueued});
   setStatus(result.restored?'restored':'saved');
  } catch (cause) {
   setError(cause instanceof Error ? cause.message : '无法保存，请重试。');
   if (meal && cause instanceof Error && cause.message.startsWith('食物库已更新')) {setLibraryCheck(undefined);setRefreshLibrary(value=>value+1);}
  } finally {
   submitting.current = false;
   setPending(false);
  }
 }

 async function undo(){
  if(!meal||!target||submitting.current)return;
  submitting.current=true;setPending(true);setError('');
  try{
   await spaceApi(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify({action:'undo-append',id:meal.id,mealId:target.id})});
   props.onReceipt?.({restored:true,mealId:target.id,date});
   setStatus('restored');window.dispatchEvent(new Event('songjian-meals-updated'));
  }catch(cause){setError((cause as Error).message);}finally{submitting.current=false;setPending(false);}
 }
 return <section className="assistant-goals assistant-health-card" aria-label={heading}>
  <h3>{heading}</h3>
  {status === 'cancelled' && <p ref={statusRef} role="status" tabIndex={-1}><LabelI18n text={"已取消草稿。"}/></p>}
  {status === 'saved' && <p ref={statusRef} role="status" tabIndex={-1}>
   {meal ? analysisQueued ? (targets?'已追加，正在估算新增食物的营养。':'餐食已保存，营养估算已提交。') : targets?'已追加到原餐食。':'已保存餐食。' : '已添加到 openGym 训练模板。'}{' '}
   <a href={href}>{meal ? <LabelI18n text={"查看当天饮食"}/> : '打开健身'}</a>
  </p>}
  {status==='saved'&&targets&&canUndo&&<div className="assistant-goal-actions"><button type="button" disabled={pending} onClick={()=>void undo()}><LabelI18n text={"撤回修改"}/></button></div>}
  {status==='restored'&&<p ref={statusRef} tabIndex={-1} role="status"><LabelI18n text={"已撤回追加。"}/> <a href={href}><LabelI18n text={"查看当天饮食"}/></a></p>}
  {status==='saved'&&error&&<p role="alert">{error}</p>}
  {status === 'open' && <form onSubmit={save}>
   {meal && <>
    {targets ? <label><LabelI18n text={"追加到"}/>
     <ControlI18n as="select" aria-label="要追加的餐食" required value={targetId} disabled={pending||targets.length===1} onChange={event=>setTargetId(event.target.value)}>
      {targets.length>1&&<option value="" disabled><LabelI18n text={"选择原餐食"}/></option>}
      {targets.map(item=><option key={item.id} value={item.id}>{date} · {item.label}</option>)}
     </ControlI18n>
    </label> : <div className="assistant-health-fields">
     <label><LabelI18n text={"日期"}/><input type="date" required value={date} disabled={pending} onChange={e => setDate(e.target.value)}/></label>
     <label><LabelI18n text={"餐别"}/><select required value={title} disabled={pending} onChange={e => setTitle(e.target.value as typeof title)}>
      <option value="" disabled><LabelI18n text={"选择餐别"}/></option>
      {mealSlots.map(slot => <option key={slot}>{slot}</option>)}
     </select></label>
    </div>}
    <label><LabelI18n text={"食物和用量"}/><textarea required rows={3} maxLength={1500} value={notes} disabled={pending} onChange={e => setNotes(e.target.value)}/></label>
    {notes.trim() && !library && <div role="status">
     {libraryError ? <>{libraryError} <button type="button" onClick={()=>{setLibraryCheck(undefined);setRefreshLibrary(value=>value+1);}}><LabelI18n text={"重试"}/></button></> : '正在匹配食物库…'}
    </div>}
    {library && <>
     {library.items.length > 0 && <ControlI18n as="div" aria-label="食物库匹配">
      <strong><LabelI18n text={"来自食物库"}/></strong>
      <dl>{library.items.map((item,index)=><div key={index}><dt>{item.name}{item.source ? ' · '+item.source : ''}</dt>
       <dd>{item.quantity} {item.unit}{item.nutrition ? ' · '+item.nutrition.calories_kcal+' kcal' : ' · 营养待补全'}</dd></div>)}</dl>
     </ControlI18n>}
     {library.remaining.length > 0 && <div>
      <strong><LabelI18n text={"待补全"}/></strong>
      <dl>{library.remaining.map(({text,issue},index)=><div key={index}><dt>{text}</dt>
       <dd>{issue==='quantity' ? '请核对用量和单位' : issue==='ambiguous' ? '有多个同名项目' : '食物库未找到匹配'}</dd></div>)}</dl>
     </div>}
    </>}
    {library?.canAnalyze && <label className="assistant-health-option">
     <input type="checkbox" disabled={pending} checked={analyze} onChange={e => setAnalyze(e.target.checked)}/>
     <LabelI18n text={"保存后用 AI 估算缺少的营养"}/>
    </label>}
   </>}
   {props.kind === 'fitness' && <>
    {props.draft.routines.map((routine, index) => <details key={index} open={index === 0}>
     <summary>{routine.name} · {routine.exercises.length} <LabelI18n text={"项动作"}/></summary>
     <dl>{routine.exercises.map(({ label, exercise }) => <div key={exercise.exerciseId}>
      <dt>{label}</dt>
      <dd>{exercise.sets} <LabelI18n text={"组 ×"}/> {exercise.mode === 'reps' ? exercise.reps + ' 次' : exercise.mode === 'time' ? exercise.sec + ' 秒' : exercise.min + ' 分钟'}</dd>
     </div>)}</dl>
    </details>)}
    <p><LabelI18n text={"保存为训练模板。训练日期可在 openGym 中安排。"}/></p>
   </>}
   {error && <p role="alert" className="form-error">{error}</p>}
   <div className="assistant-goal-actions">
    <button type="button" disabled={pending} onClick={() => { if (props.kind === 'meal') props.onSettled?.(props.draft.id); setStatus('cancelled'); }}><LabelI18n text={"取消草稿"}/></button>
    <button type="submit" className="assistant-goal-primary" disabled={pending || !!meal && (!library || !!targets&&!target)}>{pending ? <LabelI18n text={"正在保存…"}/> : meal ? targets?(analyze&&library?.canAnalyze?'确认追加并估算':'确认追加'):'确认保存餐食' : '保存训练模板'}</button>
   </div>
  </form>}
 </section>;
}
