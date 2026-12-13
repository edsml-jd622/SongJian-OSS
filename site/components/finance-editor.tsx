'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { spaceApi } from './use-space-data';
import type { AssistantExpenseDraft } from '@/lib/assistant-expense';
import {
 financeAmount, financeCurrencies, financeEntryInput, financeKinds, financeMoney, financePeriods, financeStates,
 type FinanceEntry, type FinanceEntryInput, type FinanceSubscription,
} from '@/lib/finance';

export type FinanceDraft =
 | { action: 'entry'; item?: FinanceEntry; assistant?: undefined }
 | { action: 'entry'; item?: undefined; assistant:AssistantExpenseDraft }
 | { action: 'subscription'; item?: FinanceSubscription }
 | { action: 'payment'; item: FinanceSubscription };

export async function assistantWriteId(id:string,revision:number|null,data:FinanceEntryInput) {
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(
  JSON.stringify(['assistant-expense',id,revision,data]),
 ))).slice(0,16);
 bytes[6]=bytes[6]&15|64;
 bytes[8]=bytes[8]&63|128;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
 return hex.replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
}

export default function FinanceEditor({ draft, today, onClose, onSaved }: {
 draft: FinanceDraft; today: string; onClose: () => void; onSaved: (notice:string,date?:string,receipt?:FinanceEntryInput)=>void;
}) {
 const dialog = useRef<HTMLDialogElement>(null);
 const inFlight = useRef(false);
 const writeId = useRef(crypto.randomUUID());
 const newId = useRef(crypto.randomUUID());
 const [pending, setPending] = useState(false);
 const [confirmDelete, setConfirmDelete] = useState(false);
 const [error, setError] = useState('');
 const { item, action } = draft;
 const entry = draft.action === 'entry' ? draft.item : undefined;
 const assistant = draft.action === 'entry' ? draft.assistant : undefined;
 const initial=assistant?.data??item;
 const correction=assistant?.before;
 const plan = draft.action === 'entry' ? undefined : draft.item;
 const subscription = action === 'subscription';
 const payment = action === 'payment';
 const title = correction ? '确认更正支出' : assistant ? '确认支出' : payment ? '记录订阅扣款' : subscription ? item ? '编辑订阅' : '新增订阅' : item ? '编辑流水' : '记一笔';
 useEffect(() => {
  const previous = document.activeElement;
  const node = dialog.current;
  node?.showModal();
  return () => {
   node?.close();
   if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
  };
 }, []);
 async function write(data:unknown,sentAction:string,notice:string,date?:string,receipt?:FinanceEntryInput) {
  if (inFlight.current) return;
  inFlight.current = true;
  setPending(true);
  setError('');
  try {
   const id=assistant?.id??item?.id??newId.current;
   const revision=assistant?.revision??item?.revision??null;
   const receiptId=assistant&&receipt ? await assistantWriteId(id,revision,receipt) : writeId.current;
   await spaceApi('/api/finance', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: sentAction, id, writeId:receiptId, revision, data }),
   });
   onSaved(notice,date,receipt);
  } catch (reason) {
   if (correction) window.dispatchEvent(new Event('songjian-finance-updated'));
   setError((reason as Error).message);
  } finally {
   inFlight.current = false;
   setPending(false);
  }
 }
 function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const get = (field: string) => String(fields.get(field) ?? '');
  const amount = financeAmount(get('amount'));
  if (!amount) {
   setError('请输入大于 0 的金额，最多保留两位小数。');
   event.currentTarget.querySelector<HTMLInputElement>('[name=amount]')?.focus();
   return;
  }
  const shared = { name: get('name'), amount, currency: get('currency'), category: get('category'), account: get('account'), note: get('note') };
  if (correction) {
   const checked=financeEntryInput.safeParse({...correction,amount,currency:get('currency')});
   if (!checked.success) {setError('请核对更正后的金额和币种。');return;}
   if (checked.data.amount===correction.amount&&checked.data.currency===correction.currency) {
    setError('请调整金额或币种后再确认。');return;
   }
   void write({amount:checked.data.amount,currency:checked.data.currency},'correct-expense',
    '支出已更正',checked.data.date,checked.data);
  } else if (assistant) {
   const checked=financeEntryInput.safeParse({...shared,date:get('date'),kind:'expense'});
   if (!checked.success) {setError('请核对名称、币种、金额和日期。');return;}
   void write(checked.data,action,'支出已入账',checked.data.date,checked.data);
  } else if (subscription) {
   void write({ ...shared, dueDate: get('date'), period: get('period'), state: get('state') }, action, '订阅已保存');
  } else if (payment) {
   void write({ ...shared, date: get('date'), dueDate: plan?.dueDate }, action, '扣款已入账，下次续费日期已更新');
  } else {
   void write({ ...shared, date: get('date'), kind: entry?.subscriptionId ? 'expense' : get('kind') }, action, '流水已保存', get('date'));
  }
 }
 return <dialog className="finance-dialog" ref={dialog} aria-labelledby="finance-editor-title" onCancel={event => {
  event.preventDefault();
  event.stopPropagation();
  if (!inFlight.current) onClose();
 }}>
  <form onSubmit={submit} aria-busy={pending}>
   <header>
    <h2 id="finance-editor-title">{title}</h2>
    <ControlI18n as="button" type="button" className="finance-icon" aria-label="关闭" disabled={pending} onClick={onClose}><X size={20}/></ControlI18n>
   </header>
   <div className="finance-dialog-body">
    {payment && <p className="finance-hint"><LabelI18n text={"本次计划于"}/> {plan?.dueDate} <LabelI18n text={"续费。请核对实际扣款日期与金额。"}/></p>}
    {correction&&<p className="finance-hint finance-correction-summary"><strong>{correction.name}</strong>
     <span><LabelI18n text={"原金额"}/> {financeMoney(correction.amount,correction.currency)}</span></p>}
    <fieldset disabled={pending}>
     {!correction&&<label className="finance-wide"><LabelI18n text={"名称"}/><input autoFocus name="name" required maxLength={100} defaultValue={initial?.name} placeholder={subscription ? '例如 云存储会员' : '例如 午餐'}/></label>}
     <label><LabelI18n text={"金额"}/><input name="amount" autoFocus={!!correction} inputMode="decimal" required maxLength={12} defaultValue={initial ? (initial.amount / 100).toFixed(2) : ''} placeholder="0.00"/></label>
     <label><LabelI18n text={"币种"}/><select name="currency" required defaultValue={initial?.currency ?? 'CNY'}>{assistant&&<option value=""><LabelI18n text={"请选择币种"}/></option>}{financeCurrencies.map(currency => <option key={currency}>{currency}</option>)}</select></label>
     {!correction&&<>
     <label className="finance-wide">{subscription ? '下次续费日' : payment ? '实际扣款日' : <LabelI18n text={"日期"}/>}<input name="date" type="date" required defaultValue={plan?.dueDate ?? entry?.date ?? assistant?.data.date ?? today}/></label>
     {subscription ? <>
      <label><LabelI18n text={"周期"}/><select name="period" defaultValue={plan?.period ?? 'monthly'}>{Object.entries(financePeriods).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label><LabelI18n text={"追踪状态"}/><select name="state" defaultValue={plan?.state ?? 'active'}>{Object.entries(financeStates).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
     </> : !payment && !entry?.subscriptionId && !assistant && <label className="finance-wide"><LabelI18n text={"类型"}/><select name="kind" defaultValue={entry?.kind ?? 'expense'}>{Object.entries(financeKinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
     <label><LabelI18n text={"分类"}/><ControlI18n as="input" name="category" required maxLength={40} defaultValue={initial?.category ?? (subscription ? '订阅' : '')} placeholder="例如 餐饮"/></label>
     <label><LabelI18n text={"账户"}/><ControlI18n as="input" name="account" maxLength={50} defaultValue={initial?.account} placeholder="可选，例如 微信"/></label>
     <label className="finance-wide"><LabelI18n text={"备注"}/><textarea name="note" rows={3} maxLength={500} defaultValue={initial?.note}/></label>
     </>}
    </fieldset>
    {error && <p role="alert" className="finance-error">{error}</p>}
    {entry && (confirmDelete ? <div className="finance-delete">
     <p>{entry.subscriptionId ? '删除这笔支出后，订阅的下次续费日仍为当前设置。确定删除？' : '确定删除这笔流水？'}</p>
     <button className="quiet" type="button" disabled={pending} onClick={() => setConfirmDelete(false)}><LabelI18n text={"保留流水"}/></button>
     <button className="quiet" type="button" disabled={pending} onClick={() => void write(undefined, 'delete-entry', '流水已删除')}><LabelI18n text={"确认删除"}/></button>
    </div> : <button className="quiet finance-delete-link" type="button" disabled={pending} onClick={() => setConfirmDelete(true)}><LabelI18n text={"删除流水"}/></button>)}
   </div>
   <footer>
    <button className="quiet" type="button" disabled={pending} onClick={onClose}><LabelI18n text={"取消"}/></button>
    <button className="primary" type="submit" disabled={pending || confirmDelete}>{pending ? <LabelI18n text={"正在保存…"}/> : correction ? '确认更正' : payment||assistant ? '确认入账' : <LabelI18n text={"保存"}/>}</button>
   </footer>
  </form>
 </dialog>;
}
