'use client';
import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import {UiText} from './language';
import {Count} from './studio-motion';
import { takeAssistantPageAction } from '@/lib/assistant-page-action';

import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, Upload, Repeat, Sparkles, Wallet } from 'lucide-react';
import FinanceEditor, { type FinanceDraft } from './finance-editor';
import ModuleTools from './module-tools';
import FinanceImport from './finance-import';
import SpaceThemeIcon from './space-theme-icon';
import { spaceApi } from './use-space-data';
import { deviceToday } from '@/lib/meal-diary';
import ModuleNavigation from './module-navigation';
import {
 financeDateShift, financeKinds, financeMoney, financeMonth, financePeriods, financeStates, financeYearly,
 type FinanceCurrency, type FinancePage, type FinanceSubscription,
} from '@/lib/finance';
import '@/app/finance.css';

type View = 'ledger' | 'subscriptions';
const financeDock = [{ id: 'finance', name: '流水', icon: Wallet }] as const;
const subscriptionsDock = [{ id: 'subscriptions', name: '订阅', icon: Repeat }] as const;

function LedgerTotals({ groups }: { groups: FinancePage['groups'] }) {
 const totals = new Map<FinanceCurrency, { income: number; expense: number }>();
 for (const group of groups) {
  const total = totals.get(group.currency) ?? { income: 0, expense: 0 };
  total[group.kind] += group.amount;
  totals.set(group.currency, total);
 }
 const summaries = [...totals].map(([currency, total]) =>
  <div className="finance-metric-group" key={currency}>
   <dl>
    <div><dt><LabelI18n text={"支出"}/></dt><dd><Count text={financeMoney(total.expense, currency)}/></dd></div>
    <div><dt><LabelI18n text={"收入"}/></dt><dd><Count text={financeMoney(total.income, currency)}/></dd></div>
    <div><dt><LabelI18n text={"结余"}/></dt><dd><Count text={financeMoney(total.income - total.expense, currency)}/></dd></div>
   </dl>
   <details><summary><LabelI18n text={"分类汇总"}/></summary>
    <ul>{groups.filter(group => group.currency === currency).map(group =>
     <li key={group.kind + group.category}><span>{group.category} · {financeKinds[group.kind]}</span><b>{financeMoney(group.amount, currency)}</b></li>)}</ul>
   </details>
  </div>);
 if (!summaries.length) return null;
 return <div className="finance-metrics">{summaries.length === 1 ? summaries :
  <details className="finance-summary"><summary><LabelI18n text={"收支汇总 ·"}/> {summaries.length} <LabelI18n text={"种币种"}/></summary>
   <div className="finance-summary-groups">{summaries}</div>
  </details>}</div>;
}

function SubscriptionTotals({ plans, today }: { plans: FinanceSubscription[]; today: string }) {
 const yearly = new Map<FinanceCurrency, number>();
 for (const plan of plans) yearly.set(plan.currency, (yearly.get(plan.currency) ?? 0) + financeYearly(plan));
 const nextWeek = financeDateShift(today, 7);
 const next=plans.find(p=>p.dueDate>=today);
 const overdue = plans.filter(plan => plan.dueDate < today).length;
 const imminent = plans.filter(plan => plan.dueDate >= today && plan.dueDate <= nextWeek).length;
 return <div className="finance-metrics">
  <div className="finance-due-summary">
   {next&&<div className="renew-next"><span>{next.dueDate===today?<UiText text='今天续费'/>:<><UiText text='下次续费'/> · {next.dueDate}</>}</span><strong>{next.name}</strong><b>{financeMoney(next.amount,next.currency)}</b></div>}
   <div className="renew-cost">{[...yearly].map(([currency,amount])=><span key={currency}><LabelI18n text={"月均估算"}/> <b>{financeMoney(amount/12,currency)}</b></span>)}</div>
   {imminent>1&&<span><LabelI18n text={"未来 7 天"}/> {imminent} <LabelI18n text={"项"}/></span>}
   {overdue>0&&<strong role="status"><LabelI18n text={"逾期未确认"}/> {overdue} <LabelI18n text={"项"}/></strong>}
  </div>
  <details className="finance-summary"><summary><LabelI18n text={"全年估算"}/></summary>
   <div className="finance-summary-groups">{[...yearly].map(([currency, amount]) =>
    <div className="finance-metric-group" key={currency}><dl>

     <div><dt><LabelI18n text={"全年估算"}/></dt><dd><Count text={financeMoney(amount, currency)}/></dd></div>
    </dl></div>)}</div>
  </details>
 </div>;
}

export default function Finance({ view }: { view: View }) {
 const [today, setToday] = useState(deviceToday);
 const [link] = useState(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search));
 const [month, setMonth] = useState(() => financeMonth.safeParse(link.get('financeMonth')).data ?? today.slice(0, 7));
 const [page, setPage] = useState(0);
 const [version, setVersion] = useState(0);
 const [result, setResult] = useState<{ key: string; ledger?: FinancePage; plans?: FinanceSubscription[]; error?: string }>();
 const [draft, setDraft] = useState<FinanceDraft>();
 const [notice, setNotice] = useState('');
 const [exportError, setExportError] = useState('');
 const [exporting, setExporting] = useState(false);
 const [importing, setImporting] = useState(false);
 useSetting('finance',()=>setImporting(true),view==='ledger');
 useEffect(()=>{if(view==='ledger'&&takeAssistantPageAction('finance-import'))setImporting(true);},[view]);
 const path = view === 'ledger' ? '/api/finance?month=' + month + '&page=' + page : '/api/finance?view=subscriptions';
 const key = path + ':' + version;
 const current = result?.key === key ? result : undefined;
 const ledger = current?.ledger;
 const plans = current?.plans;
 const active = (plans?.filter(plan => plan.state === 'active') ?? []).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
 const inactive = plans?.filter(plan => plan.state !== 'active') ?? [];
 useEffect(() => {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const request = view === 'ledger'
   ? spaceApi<FinancePage>(path, options).then(ledger => ({ key, ledger }))
   : spaceApi<FinanceSubscription[]>(path, options).then(plans => ({ key, plans }));
  void request.then(value => { if (!controller.signal.aborted) setResult(value); }).catch(reason => {
   if (!controller.signal.aborted) setResult({ key, error: reason.message });
  });
  return () => controller.abort();
 }, [key, path, view]);
 useEffect(() => {
  const refreshDate = () => setToday(deviceToday());
  const interval = window.setInterval(refreshDate, 60000);
  window.addEventListener('focus', refreshDate);
  return () => { window.clearInterval(interval); window.removeEventListener('focus', refreshDate); };
 }, []);
 useEffect(()=>{
  if (view!=='ledger') return;
  const refresh=()=>{setPage(0);setVersion(value=>value+1);};
  window.addEventListener('songjian-finance-updated',refresh);
  return ()=>window.removeEventListener('songjian-finance-updated',refresh);
 },[view]);
 function add() {
  setNotice('');
  setDraft(view==='ledger'?{action:'entry'}:{action:'subscription'});
 }
 function selectMonth(next: string) {
  setMonth(next);
  setPage(0);
  const url = new URL(window.location.href);
  url.searchParams.set('financeMonth', next);
  window.history.replaceState(window.history.state, '', url);
 }
 function saved(message: string, date?: string) {
  if (date) selectMonth(date.slice(0, 7));
  setPage(0);
  setVersion(value => value + 1);
  setDraft(undefined);
  setNotice(message);
 }
 async function exportData() {
  setExportError('');
  setExporting(true);
  try {
   const data = view === 'ledger'
    ? await spaceApi('/api/finance?view=export&month=' + month)
    : await spaceApi('/api/finance?view=subscriptions');
   const file = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
   const link = document.createElement('a');
   link.href = file;
   link.download = view === 'ledger' ? '松间流水-' + month + '.json' : '松间订阅.json';
   link.click();
   window.setTimeout(() => URL.revokeObjectURL(file), 1000);
  } catch (reason) { setExportError((reason as Error).message); }
  finally { setExporting(false); }
 }
 function subscriptionRow(plan: FinanceSubscription) {
  const status = plan.state !== 'active' ? financeStates[plan.state]
   : plan.dueDate < today ? '逾期未确认' : plan.dueDate === today ? '今天续费' : '下次续费';
  return <li className="finance-row" key={plan.id}>
   <button type="button" className="finance-row-open" onClick={() => setDraft({ action: 'subscription', item: plan })}>
    <span className="finance-row-icon"><Repeat size={17}/></span>
    <span className="finance-row-text"><strong>{plan.name}</strong><small>{plan.category} · {status} {plan.dueDate}</small></span>
    <span className="finance-row-value"><b>{financeMoney(plan.amount, plan.currency)}</b><small>{financePeriods[plan.period]}</small></span>
   </button>
   {plan.state === 'active' && <button type="button" className="quiet finance-pay" onClick={() => setDraft({ action: 'payment', item: plan })}><LabelI18n text={"记扣款"}/><span className="finance-visually-hidden"> {plan.name}</span></button>}
  </li>;
 }
 return <section className="finance" aria-label={view === 'ledger' ? '记账' : '订阅'}>
  <header className="finance-heading" data-view={view}>
   <h2>{view === 'ledger' ? <LabelI18n text={"记账"}/> : <LabelI18n text={"订阅"}/>}</h2>
   {view === 'ledger' && <div className="finance-month">
    <ControlI18n as="input" type="month" aria-label="月份" value={month} onChange={event => {
     if (financeMonth.safeParse(event.target.value).success) { selectMonth(event.target.value); setNotice(''); }
    }}/>
   </div>}
   <div className="finance-heading-actions"><ModuleTools label={view==="ledger"?"记账工具":"订阅工具"}>
    {view === 'ledger' && <ControlI18n as="button" type="button" className="quiet" aria-label="导入账单" title="导入账单" onClick={() => setImporting(true)}><Upload size={17}/><LabelI18n text={"导入账单"}/></ControlI18n>}
    <ControlI18n as="button" type="button" className="quiet" aria-label={view === 'ledger' ? '导出整月流水' : '导出订阅'} title="导出 JSON" disabled={!current || !!current.error || exporting} onClick={() => void exportData()}><Download size={17}/>{view==="ledger"?"导出整月流水":"导出订阅"}</ControlI18n></ModuleTools>
   </div>
  </header>
  {notice && <p role="status" className="finance-hint">{notice}</p>}
  {exportError && <p role="alert" className="finance-error">{exportError}</p>}
  {!current && <p role="status" className="finance-empty"><LabelI18n text={"正在读取"}/>{view === 'ledger' ? '账本' : <LabelI18n text={"订阅"}/>}…</p>}
  {current?.error && <div role="alert" className="finance-error">{current.error} <button className="quiet" type="button" onClick={() => setVersion(value => value + 1)}><LabelI18n text={"重试"}/></button></div>}
  {ledger && <>
   <LedgerTotals groups={ledger.groups}/>
   {ledger.entries.length === 0 && <p className="finance-empty">{page ? '这一页没有流水。' : '这个月还没有流水。'}</p>}
   <ul className="finance-list">{ledger.entries.map(entry =>
    <li className="finance-row" key={entry.id}><button type="button" className="finance-row-open" onClick={() => setDraft({ action: 'entry', item: entry })}>
     <span className="finance-row-icon" data-kind={entry.kind}>{entry.kind === 'income' ? <ArrowDownLeft size={17}/> : <ArrowUpRight size={17}/>}</span>
     <span className="finance-row-text"><strong>{entry.name}</strong><small>{entry.date} · {entry.category}{entry.account ? ' · ' + entry.account : ''}{entry.subscriptionId ? ' · 订阅扣款' : ''}</small></span>
     <span className="finance-row-value" data-kind={entry.kind}><b>{entry.kind === 'income' ? '+' : '−'}{financeMoney(entry.amount, entry.currency)}</b><small className="finance-visually-hidden">{financeKinds[entry.kind]}</small></span>
    </button>
    {entry.kind==='expense'&&entry.subscriptionId===null&&<ControlI18n as="button" type="button" className="finance-icon finance-correct"
     aria-label={'奥莉更正 '+entry.name} title="奥莉更正支出" onClick={event=>{
      window.dispatchEvent(new CustomEvent('songjian-assistant-open',{detail:{
       trigger:event.currentTarget,expenseTarget:{id:entry.id,revision:entry.revision,title:entry.name},
      }}));
     }}><SpaceThemeIcon slot="assistant" fallback={Sparkles} size={17} strokeWidth={2}/></ControlI18n>}
    </li>)}</ul>
   {(page > 0 || ledger.more) && <ControlI18n as="nav" className="finance-pages" aria-label="流水分页">
    <button className="quiet" type="button" disabled={!page} onClick={() => setPage(page - 1)}><LabelI18n text={"上一页"}/></button>
    <span><LabelI18n text={"第"}/> {page + 1} <LabelI18n text={"页"}/></span>
    <button className="quiet" type="button" disabled={!ledger.more} onClick={() => setPage(page + 1)}><LabelI18n text={"下一页"}/></button>
   </ControlI18n>}
  </>}
  {plans && <>
   {!!active.length && <SubscriptionTotals plans={active} today={today}/>}
   {active.length ? <ul className="finance-list">{active.map(subscriptionRow)}</ul> : <p className="finance-empty"><LabelI18n text={"当前没有续费中的订阅。"}/></p>}
   {!!inactive.length && <details className="finance-inactive"><summary><LabelI18n text={"已暂停和已取消（"}/>{inactive.length}）</summary><ul className="finance-list">{inactive.map(subscriptionRow)}</ul></details>}
  </>}
  {importing && view === 'ledger' && <FinanceImport onClose={() => setImporting(false)} onSaved={(message, date) => {
   setImporting(false);
   saved(message, date);
  }}/>}
  {draft && <FinanceEditor draft={draft} today={today} onClose={() => setDraft(undefined)} onSaved={saved}/>}
  <ModuleNavigation portal label={view === 'ledger' ? '记账导航' : '订阅导航'}
   items={view === 'ledger' ? financeDock : subscriptionsDock} value={view === 'ledger' ? 'finance' : 'subscriptions'}
   onChange={() => window.scrollTo({ top: 0, behavior: 'instant' })} onAdd={add} addLabel={view === 'ledger' ? '记一笔' : '新增订阅'}/>
 </section>;
}

import {useSetting} from "./settings-target";
