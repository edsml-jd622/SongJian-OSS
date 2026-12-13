'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {useEffect,useLayoutEffect,useState} from 'react';
type Config={frequency:string;time:string;weekday:number;zone:string;topic:string};
export default function Routines({scope,standalone=false,onState}:{scope:string;standalone?:boolean;onState?:(busy:boolean,dirty:boolean)=>void}){
 const [config,change]=useState<Config>(),[push,setPush]=useState(false),[note,setNote]=useState(''),[report,setReport]=useState(''),[busy,setBusy]=useState(false);
 const [original,snapshot]=useState('');
 useLayoutEffect(()=>{onState?.(busy,!!original&&JSON.stringify(config)!==original)},[busy,config,original,onState]);
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 async function post(action:string,endpoint?:string|null){
  const r=await fetch('/api/private-assistant/routines',{method:'POST',headers:{'X-Private-Space':scope,'Content-Type':'application/json'},body:JSON.stringify({action,config,endpoint})});
  const result=await r.json() as {key:string;config:Config;push:boolean;day:string;report:string;error?:string};if(!r.ok)throw Error(result.error||'请重试');return result;
 }
 async function update(action:string){
  setBusy(true);setNote('');
  try{
   let endpoint:string|null|undefined;
   if(action==='subscribe'){
    if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('此浏览器不支持推送。iPhone 请先添加到主屏幕并从那里打开。');
    if(await Notification.requestPermission()!=='granted')throw Error('未开启通知权限。');
    const registration=await navigator.serviceWorker.register('/songjian-reminders.js',{scope:'/space/reminders/'});
    const {key}=await post('key');
    const bytes=Uint8Array.from(atob(key.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(key.length/4)*4,'=')),c=>c.charCodeAt(0));
    const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    endpoint=subscription.endpoint;
   }
   if(action==='unsubscribe')endpoint=null;
   const data=await post(['subscribe','unsubscribe'].includes(action)?'save':action,endpoint);
   if(action!=='preview'){
    const next={...data.config,zone:data.config.frequency==='off'?zone:data.config.zone};
    change(next);snapshot(JSON.stringify(next));setPush(data.push);
    if(action!=='read')setNote('已保存');
   }
   setReport(data.report?(data.day?data.day+' · ':'')+data.report:'');
  }catch(e){setNote(e instanceof Error?e.message:'操作未完成')}finally{setBusy(false)}
 }
 useEffect(()=>{void update('read')},[scope]);

 const body=<>
 {report&&<p style={{whiteSpace:'pre-wrap'}}>{report}</p>}
 {config&&<fieldset disabled={busy}>
 <label><LabelI18n text={"内容"}/><select value={config.topic} onChange={e=>change({...config,topic:e.target.value})}><option value="both"><LabelI18n text={"生活回顾和今日待办"}/></option><option value="review"><LabelI18n text={"饮食、训练与体重"}/></option><option value="tasks"><LabelI18n text={"今日待办"}/></option></select></label>
 <label><LabelI18n text={"定时生成"}/><select value={config.frequency} onChange={e=>change({...config,frequency:e.target.value})}><option value="off"><LabelI18n text={"关闭"}/></option><option value="daily"><LabelI18n text={"每天"}/></option><option value="weekly"><LabelI18n text={"每周"}/></option></select></label>
 {config.frequency==='weekly'&&<ControlI18n as="select" aria-label="星期" value={config.weekday} onChange={e=>change({...config,weekday:+e.target.value})}>{Array.from('日一二三四五六').map((n,i)=><option key={n} value={i}><LabelI18n text={"周"}/>{n}</option>)}</ControlI18n>}
 {config.frequency!=='off'&&<label>{config.zone}<input type="time" value={config.time} onChange={e=>change({...config,time:e.target.value})}/></label>}
 <button type="button" onClick={()=>void update('preview')}><LabelI18n text={"立即预览"}/></button><button type="button" onClick={()=>void update('save')}><LabelI18n text={"保存计划"}/></button>
 {config.frequency!=='off'&&<button type="button" onClick={()=>void update(push?'unsubscribe':'subscribe')}>{push?'关闭推送':'启用本机推送'}</button>}
 <small><LabelI18n text={"每个账号可绑定一台推送设备。说“全局记住：…”可让助手跨模块参考你的偏好。"}/></small>
 </fieldset>}<span role="status">{note}</span></>;
 if(standalone)return <div className="sj-routine">{body}</div>;
 return <details className="routine" open={typeof location!=='undefined'&&new URLSearchParams(location.search).has('brief')}>
  <summary><LabelI18n text={"私人简报"}/>{config&&config.frequency!=='off'?' · '+config.time:''}</summary>{body}</details>
}
