'use client';
import {translate} from '@/lib/language';
import {UiText,useLanguage} from './language';
import {type ReactNode,useCallback,useEffect,useRef,useState} from 'react';
import {ChevronRight} from 'lucide-react';
import {foodApi,FoodSheet} from './food-ui';
import Goals from './nutrition-goals';
import {CoachSettings,endpoint,type View} from './nutrition-coach';
import type {NutritionGoals} from '@/lib/meal-diary';
import OpenGymMobile from './open-gym-mobile';
import Routines from './assistant-routines';

function Row({label,value,open,disabled=false}:{label:string;value:string;open:()=>void;disabled?:boolean}){
 const {language}=useLanguage();
 const render=language==='en'?value.replace(/^(\d+) 餐$/,'$1 meals').replace(/^(\d+) 秒$/,'$1 s').replace(/^已绑定 (\d+) 台$/,'$1 paired').replace(/^每周 /,'Weekly ').replace(/^每天 /,'Daily '):value;
 return <button type="button" className="sj-row" disabled={disabled} aria-haspopup="dialog" onClick={e=>{e.currentTarget.focus();open()}}>
  <span><UiText text={label}/></span><small className="sj-value">{translate(render,language)}</small><ChevronRight size={15}/>
 </button>
}
function useRead<T>(read:()=>Promise<T>,scope=''){
 const [version,reload]=useState(0),[value,set]=useState<T>(),[error,fail]=useState(false);
 const task=useRef(read);task.current=read;
 useEffect(()=>{
  let live=true;
  set(undefined);fail(false);
  task.current().then(data=>{if(live)set(data)}).catch(()=>{if(live)fail(true)});
  return ()=>{live=false}
 },[version,scope]);
 return {value,status:error?'读取失败，重试':'读取中…',loading:!value&&!error,retry:()=>reload(n=>n+1)}
}
export function DietSettings(){
 const goals=useRead(()=>foodApi<{goals:NutritionGoals;expected:string|null}>('/api/meal-goals'));
 const coach=useRead(()=>foodApi<View>(endpoint()));
 const [panel,show]=useState(''),config=coach.value?.config;
 const count=config?.dailyMeals?.length??3;
 function saved(){
  window.dispatchEvent(new Event('nutrition-goals-updated'));
  goals.retry();coach.retry()
 }
 return <>
  <Row label="每日营养目标" disabled={goals.loading} value={goals.value?goals.value.goals.calories_kcal+' kcal':goals.status} open={()=>goals.value?show('goal'):goals.retry()}/>
  <Row label="饮食目标与体重趋势" disabled={coach.loading} value={config?({lose:'减脂',gain:'增重',maintain:'维持'}[config.mode]):coach.status} open={()=>config?show('coach'):coach.retry()}/>
  <Row label="日常餐次与完整度" disabled={coach.loading} value={config?count?count+' 餐':'手动确认':coach.status} open={()=>config?show('coach'):coach.retry()}/>
  {panel==='goal'&&goals.value&&<Goals value={goals.value} onClose={()=>show('')} onSaved={saved}/>}
  {panel==='coach'&&coach.value&&<CoachSettings view={coach.value} onClose={()=>show('')} onSaved={async()=>saved()}/>}
 </>
}

export function DeviceSettings(){
 const info=useRead(()=>foodApi<{devices:{revoked_at:number|null;expires_at:number}[]}>('/api/open-gym/mobile/devices'));
 const [open,set]=useState(false);
 const count=info.value?.devices.filter(d=>!d.revoked_at&&d.expires_at>Date.now()).length;
 return <>
  <Row label="手机与设备" value={count==null?(info.loading?'读取中…':'管理设备'):count?'已绑定 '+count+' 台':'未绑定'} open={()=>set(true)}/>
  {open&&<OpenGymMobile openRequest={1} onDismiss={()=>{set(false);info.retry()}}/>}
 </>
}

export function RestSettings({scope,load}:{scope:string;load?:()=>void}){
 const {language}=useLanguage();
 const [seconds,set]=useState<number>(),[draft,edit]=useState(''),[base,start]=useState<number>();
 const [error,warn]=useState(''),[busy,wait]=useState(false),[attempt,retry]=useState(0);
 const pending=useRef<number|undefined>(undefined),timer=useRef<number|undefined>(undefined);
 const init=useRef(load);init.current=load;
 function gym(){return document.querySelector<HTMLIFrameElement>('iframe.open-gym-frame,iframe[title="openGym 训练"]')?.contentWindow}
 useEffect(()=>{
  init.current?.();
  function receive(e:MessageEvent){
   if(e.origin!==location.origin||!e.source||e.source!==gym()||e.data?.scope!==scope||e.data.type!=='sj-rest-state'||!Number.isInteger(e.data.seconds))return;
   clearTimeout(timer.current);set(e.data.seconds);warn('');
   if(pending.current!=null){
    if(e.data.seconds===pending.current)start(undefined);
    else warn('休息时间已更改，请关闭后重新编辑。');
    pending.current=undefined;wait(false)
   }
  }
  window.addEventListener('message',receive);
  gym()?.postMessage({type:'sj-rest-read',scope},location.origin);
  timer.current=window.setTimeout(()=>warn('暂时无法读取'),10000);
  return ()=>{clearTimeout(timer.current);window.removeEventListener('message',receive)}
 },[scope,attempt]);
 return <>
  <Row label="默认休息时间" value={seconds==null?error?'读取失败，重试':'读取中…':seconds?seconds+' 秒':'已关闭'} disabled={seconds==null&&!error}
   open={()=>{warn('');if(seconds==null){retry(n=>n+1);return}start(seconds);edit(String(seconds))}}/>
  {base!=null&&<FoodSheet className="tidy-food" title={translate("默认休息时间",language)} onClose={()=>start(undefined)} dirty={+draft!==base} busy={busy}>
   <form onSubmit={e=>{
    e.preventDefault();if(busy)return;
    pending.current=+draft;wait(true);warn('');
    gym()?.postMessage({type:'sj-rest-update',scope,expected:base,seconds:+draft},location.origin);
    timer.current=window.setTimeout(()=>{pending.current=undefined;wait(false);warn('未收到训练应用确认，请重试。')},5000)
   }}>
    <div className="form-content"><label><UiText text="秒数"/><input type="number" inputMode="numeric" min="0" max="900" required value={draft} disabled={busy} onChange={e=>edit(e.target.value)}/></label>
    <small><UiText text="0 秒关闭计时，最长 15 分钟"/></small>
    <div className="sj-times">{[0,60,90,120,180].map(n=><button key={n} type="button" disabled={busy} aria-pressed={draft===String(n)} onClick={()=>edit(String(n))}>{n?n+(language==='en'?' s':' 秒'):translate('关闭',language)}</button>)}</div>
    {error&&<p role="alert">{translate(error,language)}</p>}</div>
    <div className="meal-composer-footer"><button type="button" className="secondary" disabled={busy} onClick={()=>start(undefined)}><UiText text="取消"/></button><button className="primary" disabled={busy}><UiText text={busy?'保存中…':'保存'}/></button></div>
   </form>
  </FoodSheet>}
 </>
}

export function VoiceSettings({scope,children}:{scope:string;children:ReactNode}){
 const result=useRead(()=>foodApi<{available:boolean}>('/api/private-assistant/voice/live?capabilities=1'),scope);
 const en=useLanguage().language==='en';
 if(!result.value?.available)return <p>{result.loading?(en?'Loading…':'读取中…'):(en?'Voice services are not configured or unavailable.':'语音服务未配置或暂不可用。')}</p>;
 return <><ConfiguredVoice scope={scope}/>{children}</>
}
function ConfiguredVoice({scope}:{scope:string}){
 const key='songjian:voice:'+scope;
 const [mode,select]=useState(()=>{try{const v=localStorage.getItem(key);return v==='official'?'official':v==='private'?'private':'choose'}catch{return 'choose'}});
 const en=useLanguage().language==='en';
 const quota=useRead(async()=>{
  const response=await fetch('/api/private-assistant/voice/live',{method:'POST',headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify({op:'usage'})});
  const q=await response.json() as Record<string,{remaining:number}>;
  if(!response.ok||q?.voice?.remaining==null||q?.chat?.remaining==null)throw Error();
  return {voice:q.voice.remaining,chat:q.chat.remaining}
 },scope);
 return <div className="sj-voice">
  <label><UiText text="语音转写"/><select value={mode} onChange={e=>{
   const value=e.target.value;
   try{localStorage.setItem(key,value)}catch{/* session only */}
   select(value);window.dispatchEvent(new CustomEvent('sj-voice-mode',{detail:{key,mode:value}}))
  }}>
   {mode==='choose'&&<option disabled value="choose"><UiText text="请选择"/></option>}
   <option value="private"><UiText text="仅私人服务器"/></option><option value="official"><UiText text="OpenAI 实时转写"/></option>
  </select></label>
  <small><UiText text="OpenAI 转写按量计费。私人服务器模式需配置自托管语音识别。"/></small>
  <p><UiText text="今日 API 剩余"/></p>{quota.value?<b>{en?'Voice ':'语音 '}{quota.value.voice}{en?' · Chat ':' 次 · 问答 '}{quota.value.chat}{en?'':' 次'}</b>:<button type="button" disabled={quota.loading} onClick={quota.retry}><UiText text={quota.status}/></button>}
 </div>
}

export function BriefSettings({scope}:{scope:string}){
 const {language}=useLanguage();
 const [open,set]=useState(false),[busy,wait]=useState(false),[dirty,mark]=useState(false);
 const state=useCallback((b:boolean,d:boolean)=>{wait(b);mark(d)},[]);
 const info=useRead(async()=>{
  const r=await fetch('/api/private-assistant/routines',{method:'POST',headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify({action:'read'})});
  const data=await r.json() as {config:{frequency:string;time:string}};
  if(!r.ok||!data.config)throw Error();
  return data.config.frequency==='off'?'已关闭':(data.config.frequency==='weekly'?'每周 ':'每天 ')+data.config.time
 },scope);
 return <>
  <Row label="私人简报与推送" value={info.value??(info.loading?'读取中…':'查看计划')} open={()=>set(true)}/>
  {open&&<FoodSheet className="tidy-food" title={translate("私人简报与推送",language)} busy={busy} dirty={dirty} onClose={()=>{set(false);info.retry()}}>
   <div className="form-content"><Routines scope={scope} standalone onState={state}/></div>
  </FoodSheet>}
 </>
}
