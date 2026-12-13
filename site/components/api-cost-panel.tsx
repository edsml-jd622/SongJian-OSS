'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {useEffect,useState} from 'react';
type Row={day:string;kind:string;cost:number;calls:number;held:number;missing:number};
type Limit={space:string;daily:number;monthly:number};
type Data={day:string;rows:Row[];limits:Limit[];recent:{kind:string;space:string;model:string;created:number;reason:string;micros:number|null;state:string}[];chat:string;voice:boolean};
const money=(v:number)=>'$'+(v/1e6).toFixed(6).replace(/0{1,4}$/,'');
export default function ApiCostPanel({member}:{member:string}){
 const [personal,setPersonal]=useState(false);
 const target=personal?member:'*';
 return <fieldset className="member-api-cost" style={{minWidth:0,display:'grid',gap:10}}>
 <legend><LabelI18n text={"API 费用 · 美元"}/></legend>
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{['全站','所选成员'].map((text,i)=><button className="secondary" type="button" key={text} style={{minHeight:44,fontWeight:personal===!!i?700:400,textDecoration:personal===!!i?'underline':'none'}} aria-pressed={personal===!!i} onClick={()=>setPersonal(!!i)}>{text}</button>)}</div>
 <Costs key={target} target={target}/></fieldset>
}
function Costs({target}:{target:string}){
 const [data,setData]=useState<Data>(),[daily,setDaily]=useState(''),[monthly,setMonthly]=useState(''),[busy,setBusy]=useState(true),[msg,setMsg]=useState('');
 async function load(save=false,signal?:AbortSignal){
  setBusy(true);setMsg('');
  try{
   const res=await fetch('/auth/members',{method:'POST',signal,headers:{'Content-Type':'application/json','X-Private-Space':'owner'},body:JSON.stringify({action:'costs',target,save,...(save?{daily:Math.round(+daily*1e6),monthly:Math.round(+monthly*1e6)}:{})})});
   if(!res.ok)throw Error();
   const d=await res.json() as Data;
   if(signal?.aborted)return;
   const limit=d.limits.find(l=>l.space===target);
   setDaily(limit?String(limit.daily/1e6):'');setMonthly(limit?String(limit.monthly/1e6):'');setData(d);
   if(save)setMsg('额度已保存');
  }catch{if(!signal?.aborted)setMsg('费用暂不可用，请检查数据库迁移和站主权限。')}
  finally{if(!signal?.aborted)setBusy(false)}
 }
 useEffect(()=>{const ctrl=new AbortController();void load(false,ctrl.signal);return ()=>ctrl.abort()},[]);
 const limit=data?.limits.find(l=>l.space===target);
 const valid=(v:string)=>/^\d+(\.\d{1,6})?$/.test(v)&&+v<=10000;
 return <>
 {data&&<>
 {!data.limits.some(l=>l.space==="*")&&<small><LabelI18n text={"尚未设置全站预算，付费直连已关闭。"}/></small>}
 <small><LabelI18n text={"Cloudflare 直连估算 · UTC"}/> {data.day}<br/><LabelI18n text={"问答"}/>{data.chat==='direct'?<LabelI18n text={"直连"}/>:data.chat==='fallback'?<LabelI18n text={"备用"}/>:<LabelI18n text={"关闭"}/>} <LabelI18n text={"· 语音"}/>{data.voice?<LabelI18n text={"直连"}/>:<LabelI18n text={"未直连"}/>}</small>
 {(['daily','monthly'] as const).map(k=>{
 const period=data.rows.filter(r=>k==='monthly'||r.day===data.day);
 const rows=period.filter(r=>r.kind!=='relay'),relay=period.filter(r=>r.kind==='relay');
 const relayTotal=relay.reduce((s,r)=>s+r.cost,0),unknown=relay.reduce((s,r)=>s+r.missing,0);
 const sum=(key:'cost'|'calls'|'missing'|'held')=>rows.reduce((n,r)=>n+r[key],0);
 const max=limit?.[k],used=sum('cost')+sum('held');
 return <div key={k} style={{background:'rgba(110,140,128,.09)',borderRadius:12,padding:12}}>
 <strong>{k==='daily'?<LabelI18n text={"今日"}/>:<LabelI18n text={"本月"}/>} {money(sum('cost'))}</strong> · {sum('calls')} <LabelI18n text={"次"}/>
 <div>{['chat','voice'].map((kind,i)=><small key={kind}>{i?' · 语音 ':'问答 '}{money(rows.filter(r=>kind==='chat'?r.kind!=='voice':r.kind==='voice').reduce((s,r)=>s+r.cost,0))}</small>)}</div>
 {relay.length>0&&<div><LabelI18n text={"中转"}/> {money(relayTotal)} <LabelI18n text={"· 合计"}/> {money(relayTotal+sum('cost'))}{unknown?' · '+unknown+' 次中转费用未知':''}</div>}
 {sum('missing')>0&&<div>{sum('missing')} <LabelI18n text={"次未结算，预留"}/> {money(sum('held'))}</div>}
 {max!==undefined&&<><progress style={{width:"100%",height:8,accentColor:"#217660"}} aria-label={k==='daily'?'日预算':'月预算'} max={max||1} value={Math.min(used,max)}/><small>{max===0?<LabelI18n text={"已停用"}/>:used>=max?<LabelI18n text={"额度已用完"}/>:used>=max*.8?<LabelI18n text={"已使用至少 80%"}/>:'剩余 '+money(max-used)} / {money(max)}</small></>}
 </div>})}
 <details><summary style={{minHeight:44,lineHeight:"44px"}}><LabelI18n text={"最近 10 次调用"}/></summary>{!data.recent.length?<LabelI18n text={"本月暂无调用"}/>:data.recent.map((r,i)=><p key={i}>{new Date(r.created).toISOString().slice(5,16).replace('T',' ')} · {r.space} · {r.reason==='relay'?<LabelI18n text={"中转"}/>:r.reason==='quota'?<LabelI18n text={"订阅额度不足"}/>:r.reason==='offline'?<LabelI18n text={"中转离线"}/>:<LabelI18n text={"直连"}/>}<br/>{r.model} · {{chat:"问答",attachment:"附件",search:"联网",task:"任务",voice:"语音",relay:"中转"}[r.kind as "chat"]} · {r.micros===null?<LabelI18n text={"费用未知"}/>:money(r.micros)} {r.state==='failed'?'失败':r.state==='pending'?<LabelI18n text={"待结算"}/>:''}</p>)}</details>
 <details><summary style={{minHeight:44,lineHeight:"44px"}}><LabelI18n text={"设置直连预算"}/></summary>
 <small>{target==='*'?<LabelI18n text={"全站默认关闭，设置两项正数后才可调用。"}/>:<LabelI18n text={"未设置时共用全站预算。个人与全站额度同时生效。"}/>}<LabelI18n text={"0 表示停用。"}/></small>
 <label style={{display:"grid",gap:5,marginBlock:10}}><LabelI18n text={"每日上限"}/><ControlI18n as="input" aria-label="每日美元上限" inputMode="decimal" style={{minWidth:0,width:'100%',fontSize:16}} value={daily} onChange={e=>setDaily(e.target.value)}/></label>
 <label style={{display:"grid",gap:5,marginBlock:10}}><LabelI18n text={"每月上限"}/><ControlI18n as="input" aria-label="每月美元上限" inputMode="decimal" style={{minWidth:0,width:'100%',fontSize:16}} value={monthly} onChange={e=>setMonthly(e.target.value)}/></label>
 <button className="primary" type="button" disabled={busy||!valid(daily)||!valid(monthly)} onClick={()=>void load(true)}><LabelI18n text={"保存预算"}/></button></details>
 <small><LabelI18n text={"按用量估算，直连预算不限制中转。未结算调用按预留额占用预算。最终金额以供应商账单为准。"}/></small>
 </>}
 <button className="secondary" type="button" disabled={busy} onClick={()=>void load()}><LabelI18n text={"刷新费用"}/></button>
 <div role="status">{busy?<LabelI18n text={"正在读取费用…"}/>:msg}</div></>
}
