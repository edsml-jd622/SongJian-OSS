'use client';
import {zoneQuery} from './meal-days';
import type {GoalChange} from '@/lib/goal-history';
import {useEffect,useState} from 'react';
import {UiText,LocalizedControl} from './language';
import {goalsSchema,type NutritionGoals} from '@/lib/meal-diary';
import {FoodSheet,foodApi} from './food-ui';
import {SubmitButton} from './motion';
export default function Goals({value,onClose,onSaved,date}:{date?:string;value:{goals:NutritionGoals;expected:string|null};onClose:()=>void;onSaved:(v:typeof value)=>void}) {
 const [goals,setGoals]=useState(value.goals),[state,setState]=useState('idle'),[error,setError]=useState('');const keys=['calories_kcal','protein_g','carbs_g','fat_g'] as const;
 const [history,show]=useState(!!date);
 if(history)return <GoalHistory date={date} close={onClose} back={date?undefined:()=>show(false)}/>;
 return <LocalizedControl as={FoodSheet} className="tidy-food" title="每日摄入目标" dirty={JSON.stringify(value.goals)!==JSON.stringify(goals)} onClose={onClose} busy={state==='loading'}><form onSubmit={async e=>{e.preventDefault();if(!goalsSchema.safeParse(goals).success){setError('目标须大于零。');return;}setState('loading');try{onSaved(await foodApi('/api/meal-goals?'+zoneQuery(),{goals,expected:value.expected}));onClose();}catch(e){setError((e as Error).message);setState('error');}}}><div className="form-content"><div className="goal-history-link"><small><UiText text="从今天生效，不改变过去的目标"/></small><button type="button" className="quiet" onClick={()=>show(true)} disabled={state==='loading'}><UiText text="目标历史"/></button></div><div className="food-nutrient-grid">{keys.map((key,index)=><label key={key}>{<UiText text={['热量 (kcal)','蛋白质 (g)','碳水 (g)','脂肪 (g)'][index]}/>}<input type="number" step="any" min="0.01" max="100000" required value={goals[key]||''} onChange={e=>setGoals({...goals,[key]:Number(e.target.value)})}/></label>)}</div>{error&&<p role="alert" className="form-error">{<UiText text={error}/>}</p>}</div><div className="meal-composer-footer"><button className="secondary" type="button" onClick={onClose}><UiText text="取消"/></button><LocalizedControl as={SubmitButton} state={state} label="保存目标"/></div></form></LocalizedControl>;
}

function GoalHistory({date,close,back}:{date?:string;close:()=>void;back?:()=>void}){
 const [data,set]=useState<{history:GoalChange[];dayGoals:NutritionGoals;date:string}>(),[error,fail]=useState('');
 useEffect(()=>{
  let live=true;
  foodApi<NonNullable<typeof data>>('/api/meal-goals?history=1&'+zoneQuery()+(date?'&date='+date:'')).then(r=>{if(live)set(r)}).catch(e=>{if(live)fail(e.message)});
  return()=>{live=false}
 },[date]);
 const fields=['calories_kcal','protein_g','carbs_g','fat_g'] as const;
 return <LocalizedControl as={FoodSheet} title="营养目标历史" onClose={back??close} className="tidy-food goal-log">
  <div className="form-content">
   {back&&<button className="quiet" type="button" onClick={back}>← <UiText text="返回调整目标"/></button>}
   {error?<p role="alert">{error}</p>:!data?<p role="status"><UiText text="读取中…"/></p>:<>
    <div className="goal-at"><small>{data.date} <UiText text="生效目标"/></small><strong>{data.dayGoals.calories_kcal} kcal</strong>
     <span><UiText text="蛋白质"/> {data.dayGoals.protein_g} g · <UiText text="碳水"/> {data.dayGoals.carbs_g} g · <UiText text="脂肪"/> {data.dayGoals.fat_g} g</span></div>
    {data.history.length===0&&<p><UiText text="还没有调整记录"/></p>}
    {data.history.map((h,i)=><article key={i}>
     <header><b>{h.date}</b><small>{new Date(h.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})} · <UiText text={h.source==='manual'?'手动调整':h.source==='undo'?'撤销调整':'饮食助手'}/></small></header>
     {fields.map((k,index)=>h.before[k]!==h.after[k]&&<div key={k}><span><UiText text={['热量','蛋白质','碳水','脂肪'][index]}/></span><b>{h.before[k]} → {h.after[k]} {index?'g':'kcal'}</b></div>)}
     {fields.every(k=>h.before[k]===h.after[k])&&<small><UiText text="目标未变化"/></small>}
    </article>)}
    {data.history.some(h=>h.legacy)&&<small><UiText text="旧记录按当前时区还原生效日期。"/></small>}
   </>}
  </div></LocalizedControl>
}
