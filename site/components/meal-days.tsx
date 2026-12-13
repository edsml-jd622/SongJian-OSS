'use client';
import {UiText,useLanguage} from './language';
import {useEffect,useState} from 'react';
import {Check,ChevronDown,PartyPopper} from 'lucide-react';
import {FoodSheet,foodApi} from './food-ui';
import type {DayInfo,Meal,Mode} from '@/lib/meal-day';
export const zoneQuery=()=> 'tz='+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
export function useDays(from:string,to=from,refresh=''){
 const [result,set]=useState<{key:string;days:DayInfo[]}>(),[error,fail]=useState('');
 const key=from+to+refresh;
 useEffect(()=>{
  let seq=0;
  function load(){
   const current=++seq;
   fail('');
   foodApi<DayInfo[]>('/api/meal-days?from='+from+'&to='+to+'&'+zoneQuery()).then(days=>{
    if(seq===current)set({key,days})
   }).catch(e=>{if(seq===current)fail(e.message)})
  }
  load();window.addEventListener('nutrition-goals-updated',load);window.addEventListener('focus',load);
  return ()=>{seq++;window.removeEventListener('nutrition-goals-updated',load);window.removeEventListener('focus',load)}
 },[key,from,to]);
 return {days:result?.key===key?result.days:[],error}
}
export async function setDay(day:DayInfo,mode:Mode,meal?:Meal){
 await foodApi('/api/meal-days?'+zoneQuery(),{date:day.date,mode,meal,revision:day.revision});
 window.dispatchEvent(new Event('nutrition-goals-updated'))
}
export function DayChoice({day,meal,hasFood=false}:{day:DayInfo;meal?:Meal;hasFood?:boolean}){
 const [open,show]=useState(false),[busy,wait]=useState(false),[error,fail]=useState('');
 const mode=meal?day.free.includes(meal)?'free':day.skipped.includes(meal)?'fast':'normal':day.mode;
 const en=useLanguage().language==='en';
 const labels=en?{normal:meal?'Not logged':'Tracking',free:'Untracked',fast:meal?'Skipped':'Fasting'}:{normal:meal?'尚未记录':'正常记录',free:'自由饮食',fast:meal?'没吃':'全天禁食'};
 async function change(next:Mode){
  if(busy)return;
  wait(true);fail('');
  try{await setDay(day,next,meal);show(false)}
  catch(e){fail((e as Error).message)}
  finally{wait(false)}
 }
 const choices:Mode[]=['normal','free',...((meal?hasFood:day.meals)?[]:['fast' as const])];
 return <>
  <button type="button" className="day-mode-trigger" data-mode={mode} aria-label={(meal||day.date)+' · '+labels[mode]} aria-haspopup="dialog" onClick={e=>{e.currentTarget.focus();show(true)}}>
   {mode==='free'&&<PartyPopper size={15}/>}{labels[mode]}<ChevronDown size={14}/>
  </button>
  {open&&<FoodSheet className="tidy-food" title={(meal||(en?'Day status':'当天状态'))+' · '+day.date.slice(5)} busy={busy} onClose={()=>{show(false);fail('')}}>
   <div className="form-content"><div className="day-mode-list">{choices.map(item=><button type="button" key={item} aria-pressed={mode===item} disabled={busy}
    onClick={()=>item===mode?show(false):void change(item)}>
    <span><b>{labels[item]}</b><small><UiText text={item==='free'?'保留已记餐食，当天不计入营养均值，不再催补。':item==='fast'?(meal?'确认这餐没有进食。':'确认全天没有进食，按零摄入记录。'):meal?'恢复待记录状态。':'按餐次记录，保留单餐标记。'}/></small></span>{mode===item&&<Check size={19}/>}
   </button>)}</div>{error&&<p role="alert">{error}</p>}</div>
  </FoodSheet>}
 </>
}
