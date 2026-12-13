'use client';
import { useLanguage, UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import ApiCostPanel from './api-cost-panel';
import {Mic,MessagesSquare,X,ChevronRight} from 'lucide-react';
import './member-controls.css';
import {useState,useEffect,useRef} from 'react';
type Member={id:string,email:string,enabled:boolean,ai:boolean};
type Usage={used:number,max:number,remaining:number,cost:number,missing:number};
type Report={voice:Usage,chat:Usage,monthly?:{kind:string;calls:number;cost:number;missing:number;today:number;unknownToday:number}[]};
export default function Members({scope,owner,close}:{scope:string;owner:boolean;close:()=>void}){
 const {language}=useLanguage();
 const unknownCost=(n:number)=>language==='en'?'Cost unknown for '+n+(n===1?' call':' calls'):'另有 '+n+' 次费用未知';
 const ref=useRef<HTMLDialogElement>(null);
 const [members,setMembers]=useState<Member[]>([]),[email,setEmail]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[target,setTarget]=useState(scope),[usage,setUsage]=useState<Report>();
 const selected=members.find(m=>m.id===target);
 async function post(data:object,endpoint='/auth/members'){
  const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify(data)});
  const json=await result.json() as Report&{members:Member[];error?:string};if(!result.ok)throw Error(json.error||'操作失败');return json;
 }
 async function run(fn:()=>Promise<void>){
  setBusy(true);setMsg('');
  try{await fn()}catch(error){setMsg(error instanceof Error?error.message:'操作失败')}finally{setBusy(false)}
 }
 const [limits,setLimits]=useState({voice:'',chat:''});
 const [failed,setFailed]=useState(false);
 const dirty=!!usage&&owner&&(limits.voice!==String(usage.voice.max)||limits.chat!==String(usage.chat.max));
 const endpoint='/api/private-assistant/voice/live';
 function showReport(report:Report){
  setUsage(report);
  setLimits({voice:String(report.voice.max),chat:String(report.chat.max)});
 }
 async function refresh(){
  setFailed(false);
  try{
   if(owner)setMembers((await post({action:'list'})).members);
   showReport(await post({op:'usage',...(owner?{target}:{})},endpoint));
  }catch(e){setFailed(true);throw e}
 }
 useEffect(()=>{ref.current?.showModal()},[]);
 useEffect(()=>{setUsage(undefined);void run(refresh)},[target]);
 function discard(){return !dirty||confirm('放弃未保存的额度修改？')}
 function dismiss(){
  if(busy||!discard())return;
  ref.current?.close();close();
 }
 function toggle(key:'enabled'|'ai'){
  if(!selected||target==='owner')return;
  if(key==='enabled'&&selected.enabled&&!confirm('停用后将退出该成员的所有设备，确定继续？'))return;
  const next={...selected,[key]:!selected[key]};
  void run(async()=>{
   await post({action:'change',target,enabled:next.enabled,ai:next.ai});
   setMembers(rows=>rows.map(m=>m.id===target?next:m));
  });
 }
 function save(){
  if(!dirty||busy)return;
  void run(async()=>{
   showReport(await post({op:'usage',target,limits:{voice:Number(limits.voice),chat:Number(limits.chat)}},endpoint));
   setMsg('额度已保存');
  });
 }
 function remove(){
  if(!email.trim()||!confirm('确定永久注销并清除个人数据？此操作无法撤回。'))return;
  void run(async()=>{
   await post({action:'close',confirm:email.trim().toLowerCase()});
   for(const store of [localStorage,sessionStorage])for(const key of Object.keys(store))if(key.split(/[.:/]/).includes(scope))store.removeItem(key);
   location.replace('/login');
  });
 }
 const missing=usage?usage.voice.missing+usage.chat.missing:0;
 return <dialog ref={ref} className="space-nav-settings member-panel" aria-labelledby="member-title" onCancel={e=>{e.preventDefault();dismiss()}}>
  <form onSubmit={e=>{e.preventDefault();if((e.nativeEvent as SubmitEvent).submitter)save()}} onKeyDown={e=>{if(e.key==='Enter'&&e.target instanceof HTMLInputElement&&e.target.closest('.member-api-cost'))e.preventDefault()}}>
   <header><h2 id="member-title">{owner?<LabelI18n text={"成员与用量"}/>:<LabelI18n text={"账号与用量"}/>}</h2>
    <ControlI18n as="button" className="icon-button" type="button" disabled={busy} aria-label="关闭" onClick={dismiss}><X size={20}/></ControlI18n>
   </header>
   <div className="space-nav-settings-body">
    {owner&&<fieldset disabled={busy} className="member-profile">
     <label htmlFor="member-picker"><LabelI18n text={"成员"}/></label>
     <select id="member-picker" value={target} onChange={e=>{if(discard())setTarget(e.target.value)}}>
      {members.map(m=><option key={m.id} value={m.id}>{m.email}{m.id==='owner'?' · 站主':m.enabled?'':' · 已停用'}</option>)}
     </select>
     {selected&&target!=='owner'&&<div className="member-access">
      {(['enabled','ai'] as const).map(key=><button key={key} type="button" role="switch" aria-checked={selected[key]} onClick={()=>toggle(key)}>
       {key==='enabled'?<LabelI18n text={"账号"}/>:<LabelI18n text={"AI 助手"}/>}<span aria-hidden="true"/>
      </button>)}
     </div>}
    </fieldset>}
    {usage&&<section className="member-usage" aria-labelledby="member-usage-title">
     <div className="member-section-title"><h3 id="member-usage-title"><LabelI18n text={"今日中转用量"}/></h3><small>UTC</small></div>
     {(['voice','chat'] as const).map(key=>{
      const row=usage[key],Icon=key==='voice'?Mic:MessagesSquare,name=key==='voice'?'语音':'备用问答';
      return <div className="member-meter" key={key}>
       <div className="member-service"><Icon size={17}/><strong>{name}</strong></div>
       <span className="member-cost">{row.missing&&!row.cost?<LabelI18n text={"费用未知"}/>:'≈ $'+row.cost.toFixed(4)}</span>
       <div className="member-count">
        <span><LabelI18n text={"已用"}/> <b>{row.used}</b> <LabelI18n text="· 可用"/> <b>{row.remaining}</b></span>
        <progress aria-label={name+'个人额度使用量'} max={row.max||1} value={Math.min(row.used,row.max)}/>
       </div>
       {owner?<label className="member-limit"><LabelI18n text={"日限"}/>
        <input type="number" inputMode="numeric" aria-label={name+'每日个人上限'} required disabled={busy} min={0} max={1000} step={1} value={limits[key]}
         onChange={e=>{setLimits({...limits,[key]:e.target.value});setMsg('')}}/>
       </label>:<small><LabelI18n text={"日限"}/> {row.max}</small>}
      </div>
     })}
     {!!missing&&<small>{unknownCost(missing)}</small>}
     <details><summary><ChevronRight size={15}/><LabelI18n text={"额度与计费说明"}/></summary>
      <p><LabelI18n text={"可用次数受全站上限影响。费用按音频时长或模型用量估算，不含工具费用。"}/></p>
     </details>
    </section>}
 {owner&&<ApiCostPanel member={target}/>}
 {owner&&usage?.monthly&&<fieldset style={{minWidth:0}}><legend>{<LabelI18n text={"中转 · 全站本月估算"}/>}</legend>
 {usage.monthly.length===0?<LabelI18n text="本月暂无中转计费记录"/>:usage.monthly.map(r=><p key={r.kind}>{r.kind==='voice'?<LabelI18n text={"语音"}/>:<LabelI18n text="问答"/>} {<LabelI18n text={"· 今日 $"}/>}{r.today.toFixed(4)} {<LabelI18n text={"· 本月 $"}/>}{r.cost.toFixed(4)} {<LabelI18n text={"美元 ·"}/>} {r.calls} {<LabelI18n text={"次"}/>}{r.missing?' ('+unknownCost(r.missing)+')':''}</p>)}
 </fieldset>}
    {!owner&&<details className="member-delete"><summary><ChevronRight size={15}/><LabelI18n text={"注销账号"}/></summary>
     <p><LabelI18n text={"注销后立即退出，私人记录与文件将永久清除。请先导出数据，验证邮箱后 5 分钟内确认。"}/></p>
     <a className="text-link" href="/auth/email/start?return_to=/space"><LabelI18n text={"重新验证邮箱"}/></a>
     <ControlI18n as="input" type="email" autoComplete="off" aria-label="确认账号邮箱" placeholder="输入账号邮箱" value={email} onChange={e=>setEmail(e.target.value)}/>
     <button type="button" className="secondary danger" disabled={busy||!email.trim()} onClick={remove}><LabelI18n text={"永久注销账号"}/></button>
    </details>}
    <div role="status" className="member-message">{busy?<LabelI18n text={"处理中…"}/>:msg}</div>
    {failed&&!busy&&<button className="secondary" type="button" onClick={()=>void run(refresh)}><LabelI18n text={"重试"}/></button>}
   </div>
   {dirty&&<footer>
    <button className="secondary" type="button" disabled={busy} onClick={()=>showReport(usage!)}><LabelI18n text={"取消"}/></button>
    <button className="primary" type="submit" disabled={busy}><LabelI18n text={"保存额度"}/></button>
   </footer>}
  </form>
 </dialog>
}
