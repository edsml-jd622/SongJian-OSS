'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { takeAssistantPageAction } from '@/lib/assistant-page-action';

import { useCallback,useEffect,useRef,useState } from 'react';
import { BarChart3,Bell,Box,Download,Search,Upload } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { deviceToday } from '@/lib/meal-diary';
import { displayMoney,possessionCosts,statusText,summarizePossession,type Possession,type PossessionAction,type PossessionInput,type PossessionSummary } from '@/lib/possessions';
import { possessionCurrency,sumPossessionsInCny,type RateSnapshot } from '@/lib/possession-rates';
import { PossessionStats,PossessionTasks } from './possessions-views';
import { exportPossessionsCsv } from '@/lib/possessions-csv';
import { spaceApi } from './use-space-data';
import ModuleNavigation from './module-navigation';
import ModuleTools from './module-tools';
import ModuleFilter from './module-filter';
import { CsvImport,EventEditor,ItemEditor,savePossession,downloadCsv } from './possessions-dialogs';
import { ItemCover,PossessionDetail } from './possessions-detail';
import '@/app/possessions.css';

const possessionTabs=[{id:'items',name:'物品',icon:Box},{id:'stats',name:'统计',icon:BarChart3},{id:'tasks',name:'待办',icon:Bell}] as const;
type PossessionTab=typeof possessionTabs[number]['id'];
const route='/api/possessions';
const fieldQuery=(item:PossessionSummary)=>[item.name,item.category].join(' ').normalize('NFKC').toLocaleLowerCase();
const output=new Intl.NumberFormat('zh-CN');

export default function Possessions() {
 const [rows,setRows]=useState<PossessionSummary[]>([]),[selected,setSelected]=useState<Possession|null>(null);
 const [editor,setEditor]=useState<Possession|null|undefined>(),[eventAction,setEventAction]=useState<PossessionAction|null>(null),[importing,setImporting]=useState(false);
 useEffect(()=>{if(takeAssistantPageAction('possessions-import'))setImporting(true);},[]);
 const [query,setQuery]=useState(''),[tab,setTab]=useState<PossessionTab>('items'),[status,setStatus]=useState(''),[currency,setCurrency]=useState(''),[sort,setSort]=useState('newest'),[limit,setLimit]=useState(30);
 const [category,setCategory]=useState<string|null>(null);
 const [rates,setRates]=useState<RateSnapshot|null>(null),[rateError,setRateError]=useState(false),[rateAttempt,setRateAttempt]=useState(0);
 const [showAttachments,setShowAttachments]=useState(false);
 const [loading,setLoading]=useState(true),[opening,setOpening]=useState(false),[saving,setSaving]=useState(false),[exporting,setExporting]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[today,setToday]=useState(deviceToday);
 const refreshRequest=useRef<AbortController|null>(null);
 const pendingMutation=useRef<{key:string;item:PossessionInput;revision:number;writeId:string}|null>(null);
 const writing=useRef(false);
 const activeDay=useRef(today);activeDay.current=today;
 const refresh=useCallback(async()=>{
  refreshRequest.current?.abort();pendingMutation.current=null;
  const controller=new AbortController();refreshRequest.current=controller;
  setLoading(true);setError('');
  try{
   const data=await spaceApi<PossessionSummary[]>(route,{signal:controller.signal});
   if(!controller.signal.aborted)setRows(data);
  }catch(e){if(!controller.signal.aborted)setError((e as Error).message);}
  finally{if(!controller.signal.aborted)setLoading(false);}
 },[]);
 useEffect(()=>{
  void refresh();
  const tick=()=>setToday(deviceToday());
  const timer=setInterval(tick,60000);
  const updateFromAssistant=()=>{void refresh();};
  window.addEventListener('songjian-possessions-updated',updateFromAssistant);
  window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);
  return()=>{window.removeEventListener('songjian-possessions-updated',updateFromAssistant);refreshRequest.current?.abort();clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick);};
 },[refresh]);
 const update=useCallback((item:Possession)=>{
  const row=summarizePossession(item,item.id,item.revision);
  setRows(items=>[...items.filter(value=>value.id!==row.id),row]);setSelected(item);
 },[]);
 const setFilter=()=>setLimit(30);
 const search=query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const currencies=Array.from(new Set(rows.map(row=>row.currency))).sort();
 const categories=new Map<string,number>();
 for(const item of rows)categories.set(item.category,(categories.get(item.category)??0)+1);
 const visible=rows.filter(item=>(!status||item.status===status)&&(category===null||item.category===category)&&(!currency||item.currency===currency)&&search.every(word=>fieldQuery(item).includes(word)))
  .map(item=>({item,...possessionCosts(item,today)})).sort((a,b)=>{
   const side=a.item.currency.localeCompare(b.item.currency);
   switch(sort){
    case 'daily': return side||b.daily-a.daily;
    case 'price': return side||b.item.price-a.item.price;
    case 'longest': return b.days-a.days;
    default:return b.item.purchaseDate.localeCompare(a.item.purchaseDate)||a.item.name.localeCompare(b.item.name,'zh-CN');
   }
  });

 async function open(id:string){
  if(opening||writing.current)return;
  setOpening(true);setError('');setNotice('');
  try{const data=await spaceApi<Possession>(route+'/'+id);pendingMutation.current=null;setTab('items');setSelected(data);if(matchMedia('(max-width:720px)').matches)window.scrollTo({top:0,behavior:'instant'});}
  catch(e){setError((e as Error).message);}
  finally{setOpening(false);}
 }

 async function removeEvent(removed:string){
  if(!selected||writing.current||opening)return;
  const {id,revision}=selected;
  const key=[id,revision,removed].join(':');
  let attempt=pendingMutation.current;
  if(attempt?.key!==key){
   attempt={key,revision,item:{...selected,events:selected.events.filter(event=>event.id!==removed)},writeId:crypto.randomUUID()};
   pendingMutation.current=attempt;
  }
  writing.current=true;setSaving(true);setError('');setNotice('');
  try{
   const response=await savePossession(id,attempt.revision,attempt.item,attempt.writeId);
   if(response.item){update(response.item);setNotice('事件已移除。');}
   pendingMutation.current=null;
  }catch(e){setError((e as Error).message);}
  finally{writing.current=false;setSaving(false);}
 }

 async function removeItem(){
  if(!selected||writing.current||!confirmInterface('删除这件物品及其关联记录？'))return;
  writing.current=true;setSaving(true);setError('');
  try{
   await spaceApi(route+'/'+selected.id+'?revision='+selected.revision,{method:'DELETE'});
   setRows(items=>items.filter(item=>item.id!==selected.id));setSelected(null);setNotice('物品已删除。');
  }catch(e){setError((e as Error).message);}
  finally{writing.current=false;setSaving(false);}
 }

 async function saveCsv(){
  if(exporting)return;
  setExporting(true);setError('');
  try{downloadCsv(exportPossessionsCsv(await spaceApi<Possession[]>(route+'/export')),'松间物品账本-'+activeDay.current+'.csv');}
  catch(e){setError((e as Error).message);}
  finally{setExporting(false);}
 }

 const amounts=new Map<PossessionSummary['currency'],{net:number;daily:number}>();
 for(const {item,daily} of visible){
  const amount=amounts.get(item.currency)??{net:0,daily:0};
  amount.net+=item.net;
  amount.daily+=daily;
  amounts.set(item.currency,amount);
 }
 const totals=sumPossessionsInCny(amounts,rates);
 const needsRates=tab==='items'&&!selected&&Array.from(amounts.keys()).some(code=>code!==possessionCurrency);
 useEffect(()=>{
  if(!needsRates||rates)return;
  const request=new AbortController();
  setRateError(false);
  spaceApi<RateSnapshot>(route+'/rates',{signal:request.signal})
   .then(snapshot=>{if(!request.signal.aborted)setRates(snapshot);})
   .catch(()=>{if(!request.signal.aborted)setRateError(true);});
  return ()=>request.abort();
 },[needsRates,rates,rateAttempt]);
 const filterApplied=category!==null||!!(status||currency||sort!=='newest');
 const tools=<ModuleTools label="物品工具">
  <button className="quiet" type="button" onClick={()=>setImporting(true)} disabled={loading}><Upload size={16}/><LabelI18n text={"导入 CSV"}/></button>
  <button className="quiet" type="button" onClick={()=>void saveCsv()} disabled={exporting}><Download size={16}/>{exporting?'正在导出…':'导出 CSV'}</button>
 </ModuleTools>;
 return <ControlI18n as="section" className="possessions" aria-label="私人物品" data-detail={!!selected}>
  {error&&<p role="alert" className="possessions-error">{error} <button className="quiet" type="button" onClick={()=>selected?void open(selected.id):void refresh()}><LabelI18n text={"刷新"}/></button></p>}
  {notice&&<p role="status" className="possessions-notice">{notice}</p>}
  {tab!=='items'&&<div className="possessions-view-tools">{tools}</div>}
  {tab==='stats'&&<PossessionStats today={today} version={rows}/>}
  {tab==='tasks'&&<PossessionTasks rows={rows} today={today} loading={loading} open={id=>void open(id)}/>}
  {tab==='items'&&<>
  <div className="possessions-grid">
   <ControlI18n as="section" className="possessions-list" aria-label="物品列表">
    <div className="possessions-filters">
     <label className="possessions-search"><Search size={18} aria-hidden="true"/><ControlI18n as="input" type="search" aria-label="搜索物品" placeholder="搜索物品" value={query} onChange={event=>{setQuery(event.target.value);setFilter();}}/></label>
     <ModuleFilter label="筛选与排序" active={filterApplied}>
       {categories.size>0&&<fieldset className="possession-category-filter">
        <legend><LabelI18n text={"分类"}/></legend>
        <div className="possession-categories">
         <button type="button" className="module-filter-choice" aria-pressed={category===null} onClick={()=>{setCategory(null);setFilter();}}><LabelI18n text={"全部"}/> <small>{rows.length}</small></button>
         {Array.from(categories).sort(([a],[b])=>a&&b?a.localeCompare(b,'zh-CN'):a?-1:b?1:0).map(([key,count])=><button
          key={key} type="button" className="module-filter-choice" aria-pressed={category===key} onClick={()=>{setCategory(key);setFilter();}}>{key||'未分类'} <small>{count}</small></button>)}
        </div>
       </fieldset>}
       <label><LabelI18n text={"状态"}/><ControlI18n as="select" aria-label="筛选状态" value={status} onChange={event=>{setStatus(event.target.value);setFilter();}}>
        <option value=""><LabelI18n text={"全部状态"}/></option>{Object.entries(statusText).map(([value,label])=><option key={value} value={value}>{label}</option>)}
       </ControlI18n></label>
       <label><LabelI18n text={"币种"}/><ControlI18n as="select" aria-label="筛选币种" value={currency} onChange={event=>{setCurrency(event.target.value);setFilter();}}><option value=""><LabelI18n text={"全部币种"}/></option>{currencies.map(value=><option key={value}>{value}</option>)}</ControlI18n></label>
       <label><LabelI18n text={"排序"}/><ControlI18n as="select" aria-label="排序" value={sort} onChange={event=>{setSort(event.target.value);setFilter();}}>
        <option value="newest"><LabelI18n text={"最近购买"}/></option><option value="daily"><LabelI18n text={"日均成本最高"}/></option><option value="price"><LabelI18n text={"购买价最高"}/></option><option value="longest"><LabelI18n text={"持有时间最长"}/></option>
       </ControlI18n></label>
       <button type="button" className="module-filter-action" onClick={()=>{setCategory(null);setStatus('');setCurrency('');setSort('newest');setFilter();}}><LabelI18n text={"重置筛选"}/></button>
     </ModuleFilter>
     {tools}
    </div>
    {!selected&&rows.length>0&&<ControlI18n as="section" className="possession-overview" aria-label="当前物品概览">
     <ControlI18n as="dl" aria-label="当前筛选的物品数量与人民币成本">
      <div><dt><LabelI18n text={"物品"}/></dt><dd>{output.format(visible.length)}<small> <LabelI18n text={"件"}/></small></dd></div>
      <div><dt><LabelI18n text={"净投入"}/></dt><dd>{totals?displayMoney(totals.net,possessionCurrency):'—'}</dd></div>
      <div><dt><LabelI18n text={"合计日均"}/></dt><dd>{totals?displayMoney(totals.daily,possessionCurrency):'—'}{totals&&<small><LabelI18n text={"／天"}/></small>}</dd></div>
     </ControlI18n>
      {needsRates&&(rates?<small className="possession-rate-note"><LabelI18n text={"参考汇率 ·"}/> {rates.date}</small>:
       <div className="possession-rate-note"><span role="status">{rateError?'暂时无法换算人民币':'正在换算人民币…'}</span>
        {rateError&&<button className="quiet" type="button" onClick={()=>setRateAttempt(value=>value+1)}><LabelI18n text={"重试汇率"}/></button>}</div>)}
    </ControlI18n>}
    {['daily','price'].includes(sort)&&!currency&&currencies.length>1&&<p className="possessions-notice"><LabelI18n text={"不同币种分别排序。"}/></p>}
    {!visible.length&&<p className="possessions-notice" role="status">{loading?'正在加载物品…':rows.length?'没有符合条件的物品。':<LabelI18n text={"还没有物品。"}/>}</p>}
    <div className="possessions-rows">{visible.slice(0,limit).map(({item,days,daily})=>
     <button key={item.id} className="possession-row" type="button" aria-current={selected?.id===item.id||undefined} disabled={opening||saving} onClick={()=>void open(item.id)}>
      <span className="possession-card-top">
       <ItemCover item={item}/>
       <small className={item.status==='active'?'sr-only':'possession-state'} data-status={item.status}>{statusText[item.status]}</small>
      </span>
      <strong className="possession-card-name" title={item.name}>{item.name}</strong>
      <span className="possession-card-meta">
       <small>{displayMoney(item.price,item.currency)} · {output.format(days)} <LabelI18n text={"天"}/></small>
       {item.category&&<small className="possession-card-category">{item.category}</small>}
      </span>
      <span className="possession-rate"><b>{displayMoney(daily,item.currency)}</b><small><LabelI18n text={"／天"}/></small></span>
     </button>)}</div>
    {visible.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+30)}><LabelI18n text={"加载更多"}/></button>}
   </ControlI18n>
   {selected&&<PossessionDetail key={selected.id} item={selected} today={today} disabled={saving||opening}
    onBack={()=>{setSelected(null);setError('');setNotice('');}}
    onEdit={()=>{setShowAttachments(false);setEditor(selected);}}
    onManage={()=>{setShowAttachments(true);setEditor(selected);}}
    onEvent={setEventAction} onRemoveEvent={removeEvent} onDelete={removeItem}/>}
  </div>
  </>}
  {editor!==undefined&&<ItemEditor item={editor??undefined} initialCategory={category??''} showAttachments={showAttachments} onClose={()=>setEditor(undefined)} onSave={item=>{update(item);setTab('items');setEditor(undefined);setNotice('物品已保存。');}}/>}
  {eventAction&&selected&&<EventEditor item={selected} initialType={eventAction} onClose={()=>setEventAction(null)} onSave={item=>{update(item);setEventAction(null);setNotice('事件已记录。');}}/>}
  {importing&&<CsvImport onClose={()=>setImporting(false)} onImported={()=>void refresh()}/>}
  <ModuleNavigation portal label="物品导航" items={possessionTabs} value={tab} onChange={value=>{if(value===tab&&!selected)return;setTab(value);setSelected(null);setNotice('');setFilter();window.scrollTo({top:0,behavior:'instant'});}} onAdd={()=>{setShowAttachments(false);setEditor(null);}} addLabel="添加物品" addDisabled={loading} disabled={saving||opening}/>
 </ControlI18n>;
}
