'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect,useState } from 'react';
import { displayMoney,type Possession,type PossessionSummary } from '@/lib/possessions';
import { daysBetween,possessionDeadlines,possessionMonth } from '@/lib/possessions-insights';
import { spaceApi } from './use-space-data';

export function PossessionTasks({rows,today,loading,open}:{rows:PossessionSummary[];today:string;loading:boolean;open:(id:string)=>void}) {
 const deadlines=rows.filter(item=>item.status==='active').flatMap(item=>possessionDeadlines(item)
  .map(deadline=>({...deadline,item,remaining:daysBetween(today,deadline.date)})))
  .sort((a,b)=>a.date.localeCompare(b.date)||a.item.name.localeCompare(b.item.name,'zh-CN'));
 const groups=[
  {name:'已过期限',entries:deadlines.filter(entry=>entry.remaining<0)},
  {name:'未来 30 天',entries:deadlines.filter(entry=>entry.remaining>=0&&entry.remaining<=30)},
  {name:'之后到期',entries:deadlines.filter(entry=>entry.remaining>30)},
 ];
 return <ControlI18n as="section" className="possession-view" aria-label="物品待办">
  <h2><LabelI18n text={"到期待办"}/></h2>
  {!deadlines.length&&<p role="status">{loading?'正在读取账本…':'在物品详情填写退货、保修或保质期，就能在这里查看。'}</p>}
  {groups.filter(group=>group.entries.length).map(group=><section key={group.name}>
   <h3>{group.name}</h3>
   <ul className="possession-view-list">{group.entries.map(({item,kind,label,date,remaining})=><li key={item.id+':'+kind}>
    <button type="button" className="possession-view-row" onClick={()=>open(item.id)}>
     <span><strong>{item.name}</strong><small>{label} · <time dateTime={date}>{date}</time></small></span>
     <span className={remaining<0?'possessions-danger':undefined}>{remaining<0?'已过 '+(-remaining)+' 天':remaining===0?<LabelI18n text={"今天"}/>:'剩 '+remaining+' 天'}</span>
    </button>
   </li>)}</ul>
  </section>)}
 </ControlI18n>;
}

export function PossessionStats({today,version}:{today:string;version:PossessionSummary[]}) {
 const [month,setMonth]=useState(today.slice(0,7));
 const [items,setItems]=useState<Possession[]|null>(null);
 const [error,setError]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{
  const request=new AbortController();
  setError('');
  spaceApi<Possession[]>('/api/possessions/export',{signal:request.signal}).then(data=>{
   if(!request.signal.aborted)setItems(data);
  }).catch(e=>{if(!request.signal.aborted)setError((e as Error).message);});
  return ()=>request.abort();
 },[reload,version]);
 const report=items&&possessionMonth(items,month);
 return <ControlI18n as="section" className="possession-view" aria-label="物品统计">
  <div className="possession-view-header"><h2><LabelI18n text={"物品统计"}/></h2>
   <label><LabelI18n text={"月份"}/> <input type="month" max={today.slice(0,7)} value={month} onChange={event=>{if(/^\d{4}-\d{2}$/.test(event.target.value)&&event.target.value<=today.slice(0,7))setMonth(event.target.value);}}/></label>
  </div>
  {error&&<p className="possessions-error" role="alert">{error} <button type="button" className="quiet" onClick={()=>setReload(number=>number+1)}><LabelI18n text={"重试"}/></button></p>}
  {!report&&!error&&<p role="status"><LabelI18n text={"正在读取统计…"}/></p>}
  {report&&<>
   <section>
    <h3><LabelI18n text={"当月收支"}/></h3>
    {!report.totals.size&&<p><LabelI18n text={"这个月没有物品收支记录。"}/></p>}
    <div className="possession-stat-totals">{Array.from(report.totals.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([currency,amount])=><section key={currency}>
     <h4>{currency}</h4>
     <dl>{[['买入',amount.purchases],['费用',amount.expenses],['卖出回款',amount.sales],['净支出',amount.purchases+amount.expenses-amount.sales]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{displayMoney(Number(value),currency)}</dd></div>)}</dl>
    </section>)}</div>
   </section>
  </>}
 </ControlI18n>;
}
