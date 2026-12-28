'use client';
// SPDX-License-Identifier: MIT
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {useEffect,useState} from 'react';
import {FoodSheet} from './food-ui';
type Shape={fields:Record<string,{type:string;count?:number}>;workoutFields:Record<string,string>;setFields:Record<string,string>;heartRate:boolean;energyFields:string[]};
type Device={id:string;label:string|null;created_at:number;expires_at:number;revoked_at:number|null;last_seen:number|null;received_at:number|null;shape:Shape|null};
const names:Record<string,string>={workouts:'训练记录',routines:'训练计划',customEx:'自定义动作',bodyweight:'体重记录',measurements:'身体围度记录',customMeasurements:'自定义测量项',week:'周安排',dayPlan:'日期安排',dayNotes:'日期备注',active:'进行中的训练',queue:'轮换队列',rotation:'轮换计划',programmes:'训练方案',unit:'单位',lang:'语言'};
export default function OpenGymMobile({openRequest=0,onDismiss}:{openRequest?:number;onDismiss?:()=>void}){
 const [open,setOpen]=useState(false),[devices,setDevices]=useState<Device[]>([]),[pair,setPair]=useState<{code:string;expiresAt:number}|null>(null),[error,setError]=useState(''),[reauth,setReauth]=useState(false),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now());
 useEffect(()=>{if(openRequest>0)setOpen(true);},[openRequest]);
 async function api(path:string,method='GET',data?:object){const r=await fetch('/api/open-gym/mobile/'+path,{method,cache:'no-store',headers:{'Content-Type':'application/json'},...(method==='POST'||data?{body:JSON.stringify(data??{})}:{})});const v=await r.json() as {error?:string;code?:string;devices?:Device[];expiresAt?:number};if(!r.ok){if(v.code==='reauth')setReauth(true);throw Error(v.error||'连接暂不可用');}return v;}
 async function refresh(){try{setDevices((await api('devices')).devices??[]);setReauth(false);}catch(e){setError((e as Error).message);}}
 useEffect(()=>{if(!open)return;void refresh();const timer=setInterval(()=>{setNow(Date.now());void refresh();},5000);return()=>clearInterval(timer);},[open]);
 async function create(){setBusy(true);setError('');try{const v=await api('pair','POST');if(!v.code||!v.expiresAt)throw Error('配对码无效，请重试');setPair({code:v.code,expiresAt:v.expiresAt});setNow(Date.now());}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function change(path:string,method:string,data?:object){
  setBusy(true);setError('');
  try{await api(path,method,data);if(path==='devices')setPair(null);await refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <>{open&&<FoodSheet title="连接手机 App" onClose={()=>{setOpen(false);setPair(null);onDismiss?.();}} busy={busy}><div className="form-content"><ControlI18n as="section" className="gym-mobile-panel" aria-label="手机 App 连接">

  <p><LabelI18n text={"在 App「服务器与同步」填入地址和配对码。训练、计划和体重会双向同步。已有记录请先导出备份，勿选清空或替换。"}/></p>
  <label><LabelI18n text={"服务器地址"}/><input readOnly value={typeof location==='undefined'?'':location.origin+'/open-gym-mobile'} onFocus={e=>e.target.select()}/></label>
  <p><button className="secondary" disabled={busy} onClick={()=>void create()}>{busy?'正在生成…':'生成一次性配对码'}</button></p>
  {pair&&<div><label><LabelI18n text={"配对码"}/><input readOnly value={now<pair.expiresAt?pair.code:'已过期，请重新生成'} onFocus={e=>e.target.select()}/></label><p><LabelI18n text={"五分钟内有效，只可使用一次。配对后长期有效，解绑或修改密码后需重新配对。"}/></p></div>}
  {reauth&&<p><a href="/login?return_to=%2Fspace"><LabelI18n text={"重新登录"}/></a><LabelI18n text={"后，返回这里生成配对码。"}/></p>}
  {error&&<p role="alert" className="alert">{error}</p>}
  <h4><LabelI18n text={"已绑定设备"}/></h4>{devices.length===0&&<p><LabelI18n text={"暂无绑定设备。"}/></p>}
  {devices.some(d=>!d.revoked_at&&d.expires_at>now)&&<button type="button" className="quiet" disabled={busy} onClick={()=>{if(confirm('解除所有手机绑定并作废未使用的配对码？训练记录会保留。'))void change('devices','DELETE')}}><LabelI18n text={"全部解绑"}/></button>}
  {devices.map((d,i)=><article key={d.id}><div className="training-inline" style={{flexWrap:'wrap'}}><b style={{overflowWrap:'anywhere'}}>{d.label||'手机 '+(devices.length-i)}</b><span>{d.revoked_at?'已解绑':d.expires_at<=now?'已到期':<LabelI18n text={"长期有效"}/>}</span>{!d.revoked_at&&d.expires_at>now&&<>
   <button type="button" className="quiet" disabled={busy} onClick={()=>{const label=prompt('设备名称（最多 40 个字符）',d.label||'');if(label!==null)void change('devices/'+d.id,'PATCH',{label})}}><LabelI18n text={"重命名"}/></button>
   <button type="button" className="quiet" disabled={busy} onClick={()=>{if(confirm('解除这台手机的绑定？已保存的训练记录会保留。'))void change('devices/'+d.id,'DELETE')}}><LabelI18n text={"取消绑定"}/></button></>}</div>
   <details><summary><LabelI18n text={"同步详情"}/></summary><p><LabelI18n text={"绑定时间："}/>{new Date(d.created_at).toLocaleString()}</p>
   <p>{d.last_seen?'最近通信：'+new Date(d.last_seen).toLocaleString():'已配对，尚未收到同步请求。'}</p>
   {d.shape?<><p><LabelI18n text={"最近收到训练数据："}/>{new Date(d.received_at!).toLocaleString()}</p><ul>{Object.entries(d.shape.fields).map(([key,v])=><li key={key}>{names[key]||key}：{v.count===undefined?'已收到字段':v.count+' 项'}</li>)}</ul><p><LabelI18n text={"心率字段："}/>{d.shape.heartRate?'已收到':'本次未收到'}<LabelI18n text={"；热量字段："}/>{d.shape.energyFields.length?d.shape.energyFields.join('、'):'本次未收到'}。</p><details><summary><LabelI18n text={"字段结构（不显示测量值）"}/></summary><pre>{JSON.stringify({workoutFields:d.shape.workoutFields,setFields:d.shape.setFields},null,2)}</pre></details></>:<p><LabelI18n text={"尚未收到手机上传的训练数据，不能据此判断支持哪些健康字段。"}/></p>}
   </details>
  </article>)}
  <details><summary><LabelI18n text={"数据与权限"}/></summary><p><LabelI18n text={"这里只显示字段、类型和数量。心率、体重与热量同步取决于手机权限和 App 设置。"}/></p></details>
  <style>{`.gym-mobile-panel{flex-basis:100%;padding:20px;border:1px solid var(--line,#ddd);border-radius:16px;max-width:100%;overflow-wrap:anywhere}.gym-mobile-panel input{display:block;width:100%;box-sizing:border-box;padding:10px;margin-top:8px;font:inherit}.gym-mobile-panel article{padding:12px 0;border-top:1px solid var(--line,#ddd)}.gym-mobile-panel pre{max-height:240px;overflow:auto;font-size:12px}.gym-mobile-panel h3{margin-right:auto}`}</style>
 </ControlI18n></div></FoodSheet>}</>;
}
