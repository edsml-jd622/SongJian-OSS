'use client';
// SPDX-License-Identifier: MIT
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useSpaceSession } from '@/components/space-session';
import { useSpaceTheme } from './space-theme';
import { spaceThemes, type SpaceTheme } from '@/lib/space-theme';
import { deviceToday } from '@/lib/meal-diary';
import { useTraining } from './training-provider';
import OpenGymMobile from './open-gym-mobile';
import ModuleTools from './module-tools';
const LegacyTraining=lazy(()=>import('./training-studio'));
function applyFrameTheme(frame: HTMLIFrameElement | null, theme: SpaceTheme) {
 const doc = frame?.contentDocument;
 if (!doc?.head || !doc.documentElement || doc.location?.protocol === 'about:') return;
 let motion=doc.getElementById('sj-motion-rule');
 if(!motion){
  motion=doc.createElement('style');motion.id='sj-motion-rule';
  motion.textContent='html[data-sj-still] *,html[data-sj-still] *::before,html[data-sj-still] *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;animation-delay:0s!important;transition-duration:0s!important;scroll-behavior:auto!important}';
  doc.head.appendChild(motion)
 }
 doc.documentElement.toggleAttribute('data-sj-still',document.documentElement.hasAttribute('data-sj-still'));
 const href = spaceThemes[theme].frameStylesheet;
 const previous = doc.getElementById('songjian-space-theme');
 if (!href) {
  delete doc.documentElement.dataset.spaceTheme;
  previous?.remove();
  return;
 }
 if (previous?.getAttribute('href') !== href) {
  previous?.remove();
  const link = doc.createElement('link');
  link.id = 'songjian-space-theme';
  link.rel = 'stylesheet';
  link.href = href;
  doc.head.appendChild(link);
 }
 doc.documentElement.dataset.spaceTheme = theme;
}
type Legacy={available:boolean;actions:number;templates:number;workouts:number;active:boolean};
export default function OpenGymStudio({visible,createRequest,onSynced,workoutRequest,onArchiveChange}:{visible:boolean;createRequest:number;onSynced:()=>void;workoutRequest?:{id:string;nonce:number}|null;onArchiveChange?:(value:boolean)=>void}){
 const {id}=useSpaceSession(),frame=useRef<HTMLIFrameElement>(null),seen=useRef(0),queued=useRef(false),loaded=useRef(false),visibleNow=useRef(visible);visibleNow.current=visible;
 const { theme } = useSpaceTheme();
 useEffect(() => {
  const sync=()=>applyFrameTheme(frame.current,theme);
  sync();window.addEventListener('sj-motion',sync);
  return ()=>window.removeEventListener('sj-motion',sync)
 }, [theme]);
 const pendingSettings=useRef(false);
 function openGymSettings(){
  const win=frame.current?.contentWindow;
  if(!win||win.location.protocol==='about:'){pendingSettings.current=true;return}
  pendingSettings.current=false;
  win.location.hash='/settings';
  frame.current?.focus()
 }
 useEffect(()=>{if(!visible)pendingSettings.current=false},[visible]);

 const training=useTraining();
 const [mobileRequest,setMobileRequest]=useState(0);
 const [initialPlan] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('gymTab') === 'plan');
 const [legacy,setLegacy]=useState(false),[info,setInfo]=useState<Legacy|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,setVersion]=useState(0);
 const callback=useRef(onSynced);callback.current=onSynced;
 useEffect(()=>{onArchiveChange?.(legacy);},[legacy,onArchiveChange]);
 const target=useRef<string|null>(null);
 useEffect(()=>{fetch('/api/open-gym/legacy',{cache:'no-store'}).then(async r=>{const v=await r.json() as Legacy&{error?:string};if(!r.ok)throw Error(v.error||'训练暂不可用');setInfo(v);}).catch(e=>setError(e.message));},[id,version]);
 useEffect(()=>{
  const receive=(event:MessageEvent)=>{if(event.origin!==location.origin||event.source!==frame.current?.contentWindow)return;
   if(event.data?.type==='songjian-open-gym-mobile'&&visibleNow.current)setMobileRequest(value=>value+1);
   if(event.data?.type==='songjian-open-gym-synced')callback.current();
   if(event.data?.type==='songjian-open-gym-ready'){loaded.current=true;if(target.current){frame.current?.contentWindow?.postMessage({type:'songjian-open-gym-open',id:target.current},location.origin);target.current=null;}else if(queued.current){queued.current=false;frame.current?.contentWindow?.postMessage({type:'songjian-open-gym-create'},location.origin);}}
  };window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[]);
 useEffect(()=>{if(createRequest===seen.current)return;seen.current=createRequest;setLegacy(false);if(loaded.current)frame.current?.contentWindow?.postMessage({type:'songjian-open-gym-create'},location.origin);else queued.current=true;},[createRequest]);
 useEffect(()=>{if(info?.available===false)setLegacy(false);},[info]);
 useSetting('gym',()=>{setLegacy(false);openGymSettings()},visible);
 useSetting('archive',()=>setLegacy(true),visible&&!!info);
 useEffect(()=>{const open=()=>{if(info?.available)setLegacy(true);};window.addEventListener('training-open',open);return()=>window.removeEventListener('training-open',open);},[info]);
 useEffect(()=>{if(!workoutRequest)return;setLegacy(false);if(loaded.current)frame.current?.contentWindow?.postMessage({type:'songjian-open-gym-open',id:workoutRequest.id},location.origin);else target.current=workoutRequest.id;},[workoutRequest]);
 async function importOld(){
  if(!info||busy)return;if(training.docs.some(d=>d.pending||d.conflict)){setError('请先在原训练同步本机草稿并处理冲突，再导入。');setLegacy(true);return;}if(info.active){setError('请先打开原训练，完成或放弃正在进行的训练。');setLegacy(true);return;}
  if(!confirm(`导入 ${info.actions} 个动作、${info.templates} 个模板和 ${info.workouts} 场训练？原始文档保留。原成长规则保留作参考，新训练使用openGym规则；未来生效的周计划保留在原训练中。导入会刷新训练界面，请先导出尚未同步的本机记录。`))return;
  setBusy(true);setError('');try{const r=await fetch('/api/open-gym/legacy/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:true,today:deviceToday()})});const v=await r.json() as {error?:string};if(!r.ok)throw Error(v.error||'导入失败');loaded.current=false;setVersion(x=>x+1);setLegacy(false);callback.current();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <section hidden={!visible} className="open-gym-studio">
  {visible&&(info?.available||training.docs.some(d=>d.pending||d.conflict))&&<div className="open-gym-toolbar"><ModuleTools label="训练设置" closeOnAction={false}>{info?.available&&<button className="quiet" onClick={()=>setLegacy(v=>!v)}>{legacy?<LabelI18n text={"返回新训练"}/>:<LabelI18n text={"原训练和草稿"}/>}</button>}{info?.available&&(info.actions+info.templates+info.workouts>0)&&<button className="secondary" disabled={busy} onClick={()=>void importOld()}>{busy?'正在导入…':'导入原训练'}</button>}{info?.available===false&&training.docs.some(d=>d.pending||d.conflict)&&<button className="quiet" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(training.docs.filter(d=>d.pending||d.conflict),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='songjian-unsynced-training-drafts.json';a.click();URL.revokeObjectURL(url);}}><LabelI18n text={"导出尚未同步的旧草稿"}/></button>}</ModuleTools></div>}
  <OpenGymMobile key={id} openRequest={mobileRequest}/>
  {error&&<p className="alert" role="alert">{error}</p>}
  <div hidden={legacy} className="open-gym-viewport"><ControlI18n as="iframe" key={id+':'+version} ref={frame} onLoad={event => {applyFrameTheme(event.currentTarget, theme);if(pendingSettings.current)openGymSettings()}} src={'/open-gym/index.html?space='+encodeURIComponent(id)+(initialPlan?'#/plan?view=routines':'')} title="openGym 训练" allow="camera; microphone; fullscreen; screen-wake-lock" className="open-gym-frame"/></div>
  {legacy&&<div className="open-gym-archive">{!info?.available&&<button type="button" className="quiet" onClick={()=>setLegacy(false)}><LabelI18n text={"返回新训练"}/></button>}{info?.available?<Suspense fallback={<p><LabelI18n text={"正在打开原训练…"}/></p>}><LegacyTraining visible={visible} createRequest={0}/></Suspense>:<div><p><LabelI18n text={"原训练已归档，可导出本机草稿。"}/></p><button className="secondary" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(training.docs,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='songjian-original-training.json';a.click();URL.revokeObjectURL(url);}}><LabelI18n text={"导出原训练与本机草稿"}/></button>{training.docs.filter(d=>d.kind==='session').map(d=><article className="training-choice" key={d.id}><b>{(d.value as {name:string}).name}</b><p>{(d.value as {date:string}).date}</p></article>)}</div>}</div>}
 </section>;
}

import {useSetting} from "./settings-target";
