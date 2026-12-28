'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {Count} from './studio-motion';
import {useCallback,useEffect,useRef,useState} from 'react';
import { Settings2, ChartNoAxesCombined } from 'lucide-react';
import {setDay,zoneQuery} from './meal-days';
import type {DayInfo} from '@/lib/meal-day';
import {UiText} from './language';
import {FoodSheet,foodApi,foodFormat} from './food-ui';
import {mealNames} from '@/lib/meal-diary';
import type {NutritionGoals} from '@/lib/meal-diary';
import type {CoachConfig,CoachAiResult} from '@/lib/nutrition-coach';
import type {CoachOverview} from '@/lib/nutrition-coach-server';
export type View=CoachOverview&{ready:boolean;previousResult?:CoachAiResult|null;job:{id:string;state:string;result:CoachAiResult|null;error:string|null}|null};
export function endpoint(){return '/api/nutrition-coach?tz='+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);}
function IntakeTargets({goals}:{goals:NutritionGoals}){
 const keys=['calories_kcal','protein_g','carbs_g','fat_g'] as const;
 return <ControlI18n as="section" className="coach-intake-targets" aria-label="当前每日摄入目标"><header><h3><UiText text="当前每日摄入目标"/></h3></header><dl className="coach-target-grid">{keys.map((key,index)=><div key={key}><dt><UiText text={['热量','蛋白质','碳水','脂肪'][index]}/></dt><dd>{index===0?Math.round(goals[key]):foodFormat(goals[key])}<small>{index===0?'kcal':'g'}</small></dd></div>)}</dl></ControlI18n>;
}
export function CoachSettings({view,onClose,onSaved}:{view:View;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [value,setValue]=useState<CoachConfig>(view.config),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const expected=value.dailyMeals??mealNames.slice(0,3);
 return <FoodSheet title="饮食助手设置" className="nutrition-coach-sheet" onClose={onClose} busy={busy} dirty={JSON.stringify(value)!==JSON.stringify(view.config)}><form onSubmit={async event=>{event.preventDefault();setBusy(true);setError('');try{await foodApi(endpoint(),{action:'settings',config:value,revision:view.revision});await onSaved();onClose();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><div className="form-content"><fieldset disabled={busy}>
  <h4><LabelI18n text={"日常餐次"}/></h4><div className="meal-coverage-options">{mealNames.map(name=><label key={name} className="coach-check"><input type="checkbox" checked={expected.includes(name)} onChange={e=>setValue({...value,dailyMeals:e.target.checked?[...expected,name]:expected.filter(x=>x!==name)})}/>{name}</label>)}</div>
  <small>{expected.length?'按所选餐次判断已结束的日期，营养齐全才计入完整天数。':'已关闭自动判断，仅手动确认。'}</small>
  <label className="coach-check"><input type="checkbox" checked={value.enabled} onChange={e=>setValue({...value,enabled:e.target.checked})}/><UiText text="开启自适应饮食助手"/></label>
  <label><UiText text="身高 (cm)"/><input type="number" min="120" max="230" step="0.1" required={value.enabled} value={value.heightCm??''} onChange={e=>setValue({...value,heightCm:e.target.value?Number(e.target.value):null})}/></label>
  <label><UiText text="目标方向"/><select value={value.mode} onChange={e=>setValue({...value,mode:e.target.value as CoachConfig['mode']})}><option value="lose"><LabelI18n text={"减脂"}/></option><option value="maintain"><LabelI18n text={"维持"}/></option><option value="gain"><LabelI18n text={"增重"}/></option></select></label>
  {value.mode!=='maintain'&&<label><UiText text="期望每周变化 (kg)"/><input type="number" min="0.1" max="0.5" step="0.05" required value={value.weeklyRate} onChange={e=>setValue({...value,weeklyRate:Number(e.target.value)})}/></label>}
  <label><UiText text="允许建议的最低热量 (kcal)"/><input type="number" min="1500" max="3500" step="25" required value={value.floor} onChange={e=>setValue({...value,floor:Number(e.target.value)})}/></label>
  <p className="muted"><UiText text="蛋白质和脂肪沿用你设置的基准；热量变化主要通过碳水调整。已有历史可立即分析，每次目标调整不超过100 kcal和5%，实际修改目标后观察14天。"/></p>
  <label className="coach-check"><input type="checkbox" checked={value.eligible} onChange={e=>setValue({...value,eligible:e.target.checked})}/><span><UiText text="我已满18岁，不处于孕哺期，也没有需要专业饮食管理的疾病或进食障碍。"/></span></label><p className="muted"><UiText text="不适用时可继续普通饮食记录，助手不生成调整或餐食建议。"/></p>
 </fieldset>{error&&<p role="alert">{error}</p>}</div><footer className="meal-composer-footer"><button type="button" className="secondary" disabled={busy} onClick={onClose}><UiText text="取消"/></button><button className="primary" disabled={busy}><UiText text={busy?'保存中…':'保存设置'}/></button></footer></form></FoodSheet>;
}
export default function NutritionCoach({date,onDate,refreshKey='',mode='daily',goalAction}:{goalAction?:React.ReactNode;date:string;onDate?:(date:string)=>void;refreshKey?:string;mode?:'daily'|'trends'}){
 const [menu,setMenu]=useState(false);
 const [view,setView]=useState<View|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[details,setDetails]=useState(false),[settings,setSettings]=useState(false);
 const [selected,setSelected]=useState<string[]>([]),[batch,setBatch]=useState(false),[later,setLater]=useState('');
 const request=useRef(0),alive=useRef(true);
 const refresh=useCallback(async()=>{const seq=++request.current;const value=await foodApi<View>(endpoint());if(alive.current&&seq===request.current){setView(value);setError('');}},[]);
 useEffect(()=>{alive.current=true;void refresh().catch(e=>{if(alive.current)setError(e.message);});const changed=()=>{void refresh().catch(e=>setError(e.message));};window.addEventListener('nutrition-goals-updated',changed);window.addEventListener('focus',changed);return()=>{alive.current=false;request.current++;window.removeEventListener('nutrition-goals-updated',changed);window.removeEventListener('focus',changed);};},[refresh,refreshKey]);
 useEffect(()=>{if(!view?.job||!['queued','processing'].includes(view.job.state))return;const timer=setInterval(()=>{void refresh().catch(e=>setError(e.message));},5000);return()=>clearInterval(timer);},[view?.job?.id,view?.job?.state,refresh]);
 async function act(body:unknown,goals=false){if(busy)return false;setBusy(true);setError('');try{await foodApi(endpoint(),body);await refresh();if(goals||['skipMeal','complete','batchComplete'].includes((body as {action:string}).action))window.dispatchEvent(new Event('nutrition-goals-updated'));return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}}
 if(!view)return <div className="nutrition-coach-state">{goalAction&&<div className="meal-settings-row">{goalAction}</div>}{error?<p role="alert">{error}<button type="button" onClick={()=>void refresh().catch(e=>setError(e.message))}><UiText text="重试"/></button></p>:<small><UiText text="正在读取饮食助手…"/></small>}</div>;
 const day=view.days.find(d=>d.date===date);
 if(mode==='daily'){
  const yesterday=view.days.at(-2);
  const check=date===view.today?yesterday:day;
  const reminder=check&&!check.unknown&&check.date<view.today&&check.meals>0&&!check.complete&&!check.manualIncomplete&&check.date!==later&&(!check.total||!!check.missing?.length);
  const pending=view.days.slice(-15,-1).filter(d=>d.meals&&d.total&&!d.complete);
  return <div className="coach-daily-mark">
   <button className="icon-button diary-options" aria-label="饮食设置" onClick={()=>setMenu(true)}><Settings2 size={18}/></button>
   {menu&&<FoodSheet title="饮食设置" onClose={()=>setMenu(false)}><div className="form-content meal-settings-row" onClick={e=>{if((e.target as HTMLElement).closest("button"))setMenu(false)}}>
    {goalAction}
    <button type="button" className="secondary" onClick={()=>setSettings(true)}><Settings2 size={17} aria-hidden="true"/><UiText text="餐次设置"/></button>
   </div></FoodSheet>}
   {reminder&&<div className="meal-review-notice"><span>{check===yesterday?'昨天':check.date}{check.total?'未记录'+check.missing!.join('、'):'有餐食营养待补全'}</span>
    <div className="meal-coverage-options">
     {check.total&&check.missing?.map(meal=><button type="button" key={meal} className="quiet" disabled={busy} onClick={()=>void act({action:'skipMeal',hash:view.hash,date:check.date,meal})}><LabelI18n text={"没吃"}/>{meal}</button>)}
     {check.date!==date&&onDate&&<button type="button" className="quiet" onClick={()=>onDate(check.date)}>{check.total?'去补记':'去补全'}</button>}
     <button type="button" className="quiet" disabled={busy} onClick={async()=>{
      setBusy(true);try{const [info]=await foodApi<DayInfo[]>('/api/meal-days?from='+check.date+'&'+zoneQuery());await setDay(info,'free')}catch(e){setError((e as Error).message)}finally{setBusy(false)}
     }}><UiText text={check===yesterday?'昨天自由饮食':'当天自由饮食'}/></button>
     <button type="button" className="quiet" onClick={()=>setLater(check.date)}><UiText text="稍后处理"/></button>
    </div></div>}
   <div className="meal-coverage-options">
    {!!day?.meals&&!day.unknown&&<label className="coach-check"><input type="checkbox" checked={day.complete} disabled={busy||!day.total} onChange={e=>void act({action:'complete',date,signature:day.signature,complete:e.target.checked})}/>{day.automatic?'自动判定完整':'这天已记录完整'}</label>}
    {!!pending.length&&<button type="button" className="quiet" onClick={()=>{setSelected([]);setBatch(true)}}><UiText text="批量确认"/></button>}
   </div>
   {batch&&<FoodSheet title="确认近 14 天饮食" busy={busy} onClose={()=>setBatch(false)}><div className="form-content">
    {pending.map(d=><label key={d.date} className="coach-check"><input type="checkbox" checked={selected.includes(d.date)} onChange={e=>setSelected(e.target.checked?[...selected,d.date]:selected.filter(x=>x!==d.date))}/>{d.date} · {d.meals} <LabelI18n text={"条 ·"}/> {Math.round(d.total!.calories_kcal)} <LabelI18n text={"千卡"}/></label>)}
    {error&&<p role="alert">{error}</p>}
    <button type="button" className="primary" disabled={busy||!selected.length} onClick={async()=>{if(await act({action:'batchComplete',dates:selected,hash:view.hash}))setBatch(false)}}><LabelI18n text={"确认所选"}/> {selected.length} <LabelI18n text={"天完整"}/></button>
   </div></FoodSheet>}
   {settings&&<CoachSettings view={view} onClose={()=>setSettings(false)} onSaved={refresh}/>}
   {!batch&&error&&<p role="alert" className="form-error">{error}</p>}
  </div>;
 }
 const result=view.job?.state==='done'?view.job.result:view.previousResult??null,trend=view.advice.trend;
 const targetNumbers=<IntakeTargets goals={view.goals}/>;
 const pace=<p className="coach-pace"><span><UiText text="目标速度："/>{view.config.mode==='maintain'?'维持体重':(view.config.mode==='lose'?'每周减重 ':'每周增重 ')+foodFormat(view.config.weeklyRate)+' kg'}</span><span><UiText text="实际趋势："/>{trend.weekly===null?'数据不足':(trend.weekly>0?'+':'')+foodFormat(trend.weekly)+' kg/周'}</span></p>;
 const content=<div className="coach-detail-content">{pace}{targetNumbers}
  <div className="coach-trend-stats"><div><small><UiText text="最新体重"/></small><b><Count text={trend.latest?foodFormat(trend.latest.kg)+' kg':'—'}/></b><small>{trend.latest?.date??'尚未同步'}</small></div><div><small><UiText text="近7天均重"/></small><b><Count text={trend.recentMean===null?'—':foodFormat(trend.recentMean)+' kg'}/></b><small>{trend.recentCount} <UiText text="天有记录"/></small></div><div><small><UiText text="每周趋势"/></small><b><Count text={trend.weekly===null?'—':(trend.weekly>0?'+':'')+foodFormat(trend.weekly)+' kg'}/></b><small><UiText text="按两周均重及实际间隔估算"/></small></div></div>
  {view.weights.length>1&&<ControlI18n as="div" className="coach-weight-chart" aria-label="体重趋势"><ControlI18n as="svg" role="img" aria-label="最近体重曲线，横轴为日期，纵轴为公斤" viewBox="0 0 500 100" preserveAspectRatio="none"><polyline fill="none" stroke="currentColor" strokeWidth="2" points={view.weights.map(w=>{const min=Math.min(...view.weights.map(x=>x.kg)),max=Math.max(...view.weights.map(x=>x.kg));const start=Date.parse(view.weights[0].date),span=Math.max(86400000,Date.parse(view.weights.at(-1)!.date)-start);return `${5+(Date.parse(w.date)-start)/span*490},${90-(w.kg-min)/Math.max(1,max-min)*80}`;}).join(' ')}/></ControlI18n><small>{view.weights[0].date} — {view.weights.at(-1)!.date} · kg</small></ControlI18n>}
  <p>{view.advice.reason}</p><p className="muted">{view.advice.completeDays}/14 <UiText text="天记录完整"/> · <UiText text={view.advice.confidence==='medium'?'数据较充足，仍需观察':'数据不足，暂不作确定判断'}/></p>
  {result?.summary&&<details><summary><UiText text="上次 AI 解读"/></summary><p>{result.summary}</p></details>}
  <details><summary><UiText text="调整历史"/></summary>{!view.history.length?<p className="muted"><UiText text="尚未调整目标"/></p>:view.history.map((h,i)=><div className="coach-history" key={h.id}><small>{new Date(h.created_at).toLocaleString()}</small><p>{h.before?.calories_kcal??'默认'} → {h.after.calories_kcal} kcal · {h.reason}</p>{i===0&&h.source==='coach'&&h.before&&h.after_value===view.expected&&<button type="button" className="quiet" disabled={busy} onClick={()=>{if(window.confirm('撤销最近一次助手目标调整？'))void act({action:'undo',id:h.id,expected:view.expected},true);}}><UiText text="撤销本次调整"/></button>}</div>)}</details>
  <p className="muted"><UiText text="体重来自 openGym；不根据单日涨跌或训练热量补偿进食。"/>{view.syncedAt&&' '+new Date(view.syncedAt).toLocaleString()}</p>
 </div>;
 return <>
  <button type="button" className="quiet coach-trend-trigger" onClick={()=>setDetails(true)}><ChartNoAxesCombined size={16}/><UiText text="体重趋势与目标设置"/></button>
  {details&&<FoodSheet title="体重与摄入目标" className="nutrition-coach-sheet" onClose={()=>{if(!busy)setDetails(false);}} busy={busy}>
   <div className="form-content">
    <button type="button" className="quiet coach-trend-trigger" disabled={busy} onClick={()=>setSettings(true)}><Settings2 size={16}/><UiText text="调整趋势设置"/></button>
    {content}
    {error&&<p role="alert" className="form-error">{error}</p>}
   </div>
  </FoodSheet>}
  {settings&&<CoachSettings view={view} onClose={()=>setSettings(false)} onSaved={refresh}/>}
 </>;
}
