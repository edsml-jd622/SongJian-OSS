'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {personalResults} from '@/lib/personal-food-search';
import {useEffect,useState,useRef,useMemo} from 'react';
import {UiText} from './language';
import {ScanBarcode,Plus} from 'lucide-react';
import {createPortal} from 'react-dom';
import {basicSearch,fromRow,norm,score,barcodeValid,type CatalogRow,type Choice} from '@/lib/basic-food';
import {sharedCoverUrl,sharedFoodApi,type SharedFoodGroup,type SharedFoodCatalog} from '@/lib/shared-food';
import {FoodCover,FoodSheet,foodApi,FoodBasis,foodFormat} from './food-ui';
import type {FoodDefinition,LibraryFood} from '@/lib/meal-composition';
import './catalog-choices.css';

let source:Promise<CatalogRow[]>|undefined;
import type {History} from '@/lib/portion-suggestions';
export function OriginTag({kind,group}:{kind:'personal'|'shared'|'catalog';group?:string}){
 const text={personal:'个人保存',shared:'共享库',catalog:'系统收录'}[kind];
 return <span className={'food-source-chip '+kind} title={group}><UiText text={text}/></span>
}
export function useChoices(foods:LibraryFood[],query:string,enabled:boolean,includeAll=false){
 const [pending,setPending]=useState(false),[missing,setMissing]=useState(false),[retry,again]=useState(0);
 const [catalogs,setCatalogs]=useState<SharedFoodCatalog[]>([]);
 const [rows,setRows]=useState<CatalogRow[]>([]),[history,setHistory]=useState<History[]>([]),[error,setError]=useState(false);
 const searching=!!query.trim();
 useEffect(()=>{
  if(!enabled)return;
  let live=true;
  source??=fetch('/food-catalog-v1.json').then(r=>{if(!r.ok)throw Error();return r.json()});
  source.then(d=>{if(live)setRows(d)}).catch(()=>{source=undefined;if(live)setError(true)});
  foodApi<History[]>('/api/foods?recent=1').then(d=>{if(live)setHistory(d)}).catch(()=>{});
  return ()=>{live=false};
 },[enabled]);
 useEffect(()=>{
  if(!enabled||(!includeAll&&!searching))return;
  let live=true;
  setPending(true);setMissing(false);
  foodApi<SharedFoodGroup[]>(sharedFoodApi).then(async groups=>{
   const found=await Promise.allSettled(groups.filter(g=>g.role==='owner'||g.role==='member').map(g=>
    foodApi<SharedFoodCatalog>(sharedFoodApi+'?library='+encodeURIComponent(g.id)+'&portions=1')));
   if(!live)return;
   setCatalogs(found.flatMap(r=>r.status==='fulfilled'?[r.value]:[]));
   setMissing(found.some(r=>r.status==='rejected'));
  }).catch(()=>{if(live)setMissing(true)}).finally(()=>{if(live)setPending(false)});
  return ()=>{live=false;setCatalogs([])};
 },[enabled,includeAll,includeAll?false:searching,retry]);
 const shared=useMemo(()=>catalogs.flatMap(data=>data.foods.map(item=>({...item,id:data.group.id+':'+item.id,origin:data.group.name,sharedId:item.id,cover:sharedCoverUrl(data.group.id,item),last:data.portions.find(p=>p.foodId===item.id&&p.unit===item.food.basis.unit)?.quantity}))),[catalogs]);
 const results=useMemo(()=>{
  const rank=new Map(history.map((r,i)=>[r.id,r.count*3+10/(1+i)]));
  const sort=(a:Choice,b:Choice)=>(rank.get(b.id)??0)-(rank.get(a.id)??0);
  const matched=basicSearch(rows,query,30);const hits=new Set(matched.map(r=>r[1]));
  const personal:Choice[]=personalResults(foods,query,rank,hits);
  const names=new Set(foods.map(x=>norm(x.food.name)));
  const recent=searching?[]:rows.filter(r=>rank.has(r[0]));
  const selected=[...new Set([...recent,...matched])];
  const basics:Choice[]=selected.filter(r=>!names.has(norm(r[1]))).map(r=>({id:r[0],food:fromRow(r),revision:'',origin:'基础',last:history.find(h=>h.id===r[0])?.quantity}));
  if(!searching) return {choices:[...personal,...shared,...basics].sort(sort),error,ready:!!rows.length};
  return {choices:[...personal,...shared.filter(x=>score(x.food.name,query)),...basics.sort((a,b)=>Number(norm(b.food.name)===norm(query))-Number(norm(a.food.name)===norm(query))||sort(a,b))],error,ready:!!rows.length};
 },[foods,history,shared,rows,query,error,searching]);
 return {...results,history,catalogs,pending,missing,retryShared:()=>again(n=>n+1)};
}
export function Facts({food,amount}:{food:FoodDefinition;amount:number}){
 const f=food.facts;if(!f)return null;
 const labels={fiber:'膳食纤维',sugar:'糖',sodium:'钠',saturated:'饱和脂肪'};
 const k=Number.isFinite(amount)&&amount>0?amount/food.basis.amount:1;
 return <details className="catalog-facts"><summary><LabelI18n text={"营养详情与来源"}/></summary>
 {Object.entries(labels).map(([id,label])=>{const val=f[id as keyof typeof labels];return val==null?null:<div key={id}>{label} · {foodFormat(val*k)} {id==='sodium'?'mg':'g'}</div>})}
 {f.source==='OFF'?<a href={'https://world.openfoodfacts.org/product/'+f.code} target="_blank" rel="noreferrer"><LabelI18n text="Open Food Facts · ODbL · 请核对包装"/></a>:f.source==='recipe'?<div><LabelI18n text="自制 · 共"/> {f.servings} <LabelI18n text={"份"}/>{f.ingredients?.map((i,j)=><div key={j}>{i.name} · {i.amount} {i.unit}</div>)}</div>:<div>{f.source==='TFDA'?<LabelI18n text="台湾食药署 · 食品营养成分资料集"/>:'USDA · FoodData Central'} · {f.code}</div>}
 {f.source==='TFDA'&&<a href="https://data.gov.tw/dataset/8543" target="_blank" rel="noreferrer"><LabelI18n text="卫生福利部食品药物管理署 · 政府资料开放授权条款第 1 版 · 已简化整理"/></a>}
 {f.code==='168878'&&<div><LabelI18n text="一碗按 150 克估算，可切换为克。"/></div>}
 </details>
}
export function Scanner({choose}:{choose:(item:Choice)=>void}){
 const [open,setOpen]=useState(false),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 async function lookup(value:string){
  setCode(value);setError('');
  if(!barcodeValid(value)){setError('请核对条形码数字。');return}
  setBusy(true);
  try{const food=await foodApi<FoodDefinition>('/api/foods?barcode='+value);setOpen(false);choose({id:'off'+value,origin:'包装',food,revision:''})}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function scan(file:File){
  setBusy(true);setError('');
  const url=URL.createObjectURL(file);
  try{
   const w=window as Window & {readFoodCode?:(img:HTMLImageElement)=>Promise<string>};
   if(!w.readFoodCode)await new Promise<void>((resolve,reject)=>{const s=document.createElement('script');s.src='/food-scan.js';s.onload=()=>resolve();s.onerror=reject;document.head.appendChild(s)});
   const img=new Image();img.src=url;await img.decode();
   await lookup(await w.readFoodCode!(img));
  }catch{setError('没读到条码，请靠近拍清或输入数字。')}finally{URL.revokeObjectURL(url);setBusy(false)}
 }
 return <><button className="text-link catalog-scan" type="button" onClick={()=>{setOpen(true);setError('');setCode('')}}><ScanBarcode size={17}/><LabelI18n text={"扫码"}/></button>
 {open&&createPortal(<FoodSheet title="查包装食品" busy={busy} onClose={()=>setOpen(false)}><div className="form-content catalog-tools">
 <input ref={input} type="file" hidden accept="image/*" capture="environment" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void scan(f)}}/>
 <button type="button" disabled={busy} className="secondary" onClick={()=>input.current?.click()}><LabelI18n text={"拍摄条形码"}/></button>
 <ControlI18n as="input" inputMode="numeric" aria-label="条形码数字" placeholder="或输入条形码数字" maxLength={14} value={code} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void lookup(code)}}}/>
 <small><LabelI18n text={"图片仅在本机识别，条码将发送至 Open Food Facts。"}/></small>
 {error&&<p role="alert">{error}</p>}
 <button type="button" disabled={busy||!code} className="primary" onClick={()=>void lookup(code)}>{busy?<LabelI18n text={"查询中…"}/>:<LabelI18n text={"查询"}/>}</button>
 </div></FoodSheet>,document.body)}</>
}
export function ChoiceRow({item,choose}:{item:Choice;choose:(item:Choice)=>void}){
 return <button type="button" className="food-picker-row catalog-row" onClick={()=>choose(item)}>{item.sharedId&&item.cover&&<FoodCover food={item.food} src={item.cover}/>}<span className="food-card-copy"><b>{item.food.name}</b><FoodBasis food={item.food}/>{item.sharedId&&<small>{item.origin}</small>}</span><OriginTag kind={item.sharedId?'shared':item.origin?'catalog':'personal'} group={item.origin}/><Plus size={16}/></button>
}
