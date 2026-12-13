'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { financeCsvRows, financeImportSources, previewFinanceRows, type FinanceImportMatch } from '@/lib/finance-import';
import { financeKinds, financeMoney } from '@/lib/finance';
import { spaceApi } from './use-space-data';

const route = '/api/finance?view=import';
const pageSize = 25;
const csvTemplate = 'data:text/csv;charset=utf-8,date,name,amount,currency,kind,category,account,note,transaction_id%0D%0A';
type Preview = Awaited<ReturnType<typeof previewFinanceRows>> & { matches: Record<string, FinanceImportMatch['match']> };

export default function FinanceImport({ initialFile, onClose, onSaved }: { initialFile?:File;
 onClose: () => void; onSaved: (message: string, date?: string) => void;
}) {
 const dialog = useRef<HTMLDialogElement>(null);
 const inFlight = useRef(false);
 const heading = useId();
 const guidance = useId();
 const [preview, setPreview] = useState<Preview>();
 const [selected, setSelected] = useState<Set<string>>(new Set());
 const [page, setPage] = useState(0);
 const [error, setError] = useState('');
 const [pending, setPending] = useState<'read' | 'write'>();
 const body = useRef<HTMLDivElement>(null);
 useEffect(() => {
  const previous = document.activeElement;
  const node = dialog.current;
  node?.showModal();
  return () => {
   node?.close();
   if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
  };
 }, []);

 const adopted=useRef<File|null>(null);
 useEffect(()=>{if(initialFile&&initialFile!==adopted.current){adopted.current=initialFile;void read(initialFile);}},[initialFile]);
 async function read(file: File) {
  if (inFlight.current) return;
  inFlight.current = true;
  setPending('read');
  setPreview(undefined);
  setError('');
  setSelected(new Set());
  setPage(0);
  try {
   if (/\.zip$/i.test(file.name)) throw Error('请先解压账单，再选择里面的 CSV 或 XLSX。');
   if (!file.size || file.size > 4 * 1024 * 1024) throw Error('请选择非空且不超过 4 MB 的账单文件。');
   const rows = /\.csv$/i.test(file.name) ? financeCsvRows(await file.arrayBuffer())
    : /\.xlsx$/i.test(file.name) ? await (await import('@/lib/finance-xlsx')).financeXlsxRows(file) : null;
   if (!rows) throw Error('请选择 CSV 或 XLSX 格式的账单。');
   const parsed = await previewFinanceRows(rows);
   const result = parsed.items.length ? await spaceApi<{ matches: FinanceImportMatch[] }>(route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'preview', entries: parsed.items.map(({ id, data: { date, amount, kind, currency } }) => ({
     id, data: { date, amount, kind, currency },
    })) }),
   }) : { matches: [] };
   const matches = Object.fromEntries(result.matches.map(({ id, match }) => [id, match]));
   setPreview({ ...parsed, matches });
   setSelected(new Set(parsed.items.filter(item => !item.review && matches[item.id] === 'new').map(item => item.id)));
  } catch (reason) {
   setError((reason as Error).message || '无法读取账单。');
  } finally {
   inFlight.current = false;
   setPending(undefined);
  }
 }

 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (!preview || !selected.size || inFlight.current) return;
  inFlight.current = true;
  setPending('write');
  setError('');
  try {
   const result = await spaceApi<{ inserted: number; existing: number; latest?: string }>(route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'import', entries: preview.items.filter(item => selected.has(item.id)).map(({ id, data }) => ({ id, data })) }),
   });
   onSaved('已导入 ' + result.inserted + ' 笔流水' + (result.existing ? '，跳过 ' + result.existing + ' 笔已入账流水' : ''), result.latest);
  } catch (reason) {
   setError((reason as Error).message);
  } finally {
   inFlight.current = false;
   setPending(undefined);
  }
 }

 const duplicates = preview?.items.filter(item => preview.matches[item.id] === 'existing').length ?? 0;
 const review = preview?.items.filter(item => preview.matches[item.id] !== 'existing' && (item.review || preview.matches[item.id] === 'possible')).length ?? 0;
 const visibleRows = preview?.items.slice(page * pageSize, (page + 1) * pageSize) ?? [];
 function selectPage(next: number) {
  setPage(next);
  body.current?.scrollTo({ top: 0 });
 }

 return <dialog className="finance-dialog finance-import-dialog" ref={dialog} aria-labelledby={heading} onCancel={event => {
  event.preventDefault();
  event.stopPropagation();
  if (!inFlight.current) onClose();
 }}>
  <form onSubmit={submit} aria-busy={!!pending}>
   <header>
    <h2 id={heading}><LabelI18n text={"导入账单"}/></h2>
    <ControlI18n as="button" type="button" className="finance-icon" aria-label="关闭" disabled={!!pending} onClick={onClose}><X size={20}/></ControlI18n>
   </header>
   <div className="finance-dialog-body" ref={body}>
    <label><LabelI18n text={"选择账单文件"}/>
     <input type="file" data-assistant-import accept=".csv,.xlsx" aria-describedby={guidance} disabled={!!pending} autoFocus
      onClick={event => { event.currentTarget.value = ''; }}
      onChange={event => {
       const file = event.currentTarget.files?.[0];
       if (file) void read(file);
      }}/>
    </label>
    <p id={guidance} className="finance-import-help"><LabelI18n text={"支持微信、支付宝个人对账文件、Apple Card CSV 和银行卡 CSV 模板。ZIP 账单请先解压。"}/></p>
    <details className="finance-import-help">
     <summary><LabelI18n text={"银行卡 CSV 格式"}/></summary>
     <p><LabelI18n text={"适用于银行卡流水，包括使用 Apple Pay 的交易。日期用 YYYY-MM-DD，金额填正数，币种用 CNY、GBP、USD、EUR 或 HKD，收支填 expense 或 income。导入多个账户时请填写 account。"}/></p>
     <a href={csvTemplate} download="松间账单导入模板.csv"><LabelI18n text={"下载 CSV 模板"}/></a>
    </details>
    {pending === 'read' && <p role="status"><LabelI18n text={"正在读取和核对账单…"}/></p>}
    {error && <p className="finance-error" role="alert">{error}</p>}
    {preview && <>
     <p className="finance-hint finance-import-summary" role="status">
      {financeImportSources[preview.source]} · {preview.items.length} <LabelI18n text={"笔"}/>
      {duplicates ? ' · 已入账 ' + duplicates + ' 笔' : ''}
      {review ? ' · 待核对 ' + review + ' 笔' : ''}
      {preview.skipped ? ' · 跳过 ' + preview.skipped + ' 笔（如充值、提现或未完成交易）' : ''}
     </p>
     {review > 0 && <p className="finance-import-help"><LabelI18n text={"同日同金额的流水可能来自另一张账单或手动记账。请核对后再勾选。"}/></p>}
     {preview.issues.length > 0 && <details className="finance-import-help" open={!preview.items.length}>
      <summary><LabelI18n text={"未读取"}/> {preview.issues.length} <LabelI18n text={"行"}/></summary>
      <ul>{preview.issues.map(issue => <li key={issue.row}><LabelI18n text={"第"}/> {issue.row} <LabelI18n text={"行 ·"}/> {issue.message}</li>)}</ul>
     </details>}
     <ul className="finance-import-list">
      {visibleRows.map(({ id, data, review: uncertain }) => {
       const match = preview.matches[id];
       return <li key={id}>
        <label>
         <input type="checkbox" checked={selected.has(id)} disabled={!!pending || match === 'existing'} onChange={event => {
          const checked = event.currentTarget.checked;
          setSelected(current => {
           const next = new Set(current);
           if (checked) next.add(id);
           else next.delete(id);
           return next;
          });
         }}/>
         <span className="finance-import-item">
          <strong>{data.name}</strong>
          <small>{data.date} · {data.category}{data.account ? ' · ' + data.account : ''}</small>
          <span>{financeKinds[data.kind]} {financeMoney(data.amount, data.currency)}</span>
          {data.note && <small>{data.note}</small>}
          {match === 'existing' ? <small><LabelI18n text={"已入账"}/></small> : <>
           {match === 'possible' && <small><LabelI18n text={"可能重复"}/></small>}
           {uncertain && <small><LabelI18n text={"请核对交易状态"}/></small>}
          </>}
         </span>
        </label>
       </li>;
      })}
     </ul>
     {preview.items.length > pageSize && <ControlI18n as="nav" className="finance-pages" aria-label="预览分页">
      <button type="button" className="quiet" disabled={page === 0} onClick={() => selectPage(page - 1)}><LabelI18n text={"上一页"}/></button>
      <span>{page + 1} / {Math.ceil(preview.items.length / pageSize)}</span>
      <button type="button" className="quiet" disabled={(page + 1) * pageSize >= preview.items.length} onClick={() => selectPage(page + 1)}><LabelI18n text={"下一页"}/></button>
     </ControlI18n>}
    </>}
   </div>
   <footer>
    <button type="button" className="quiet" disabled={!!pending} onClick={onClose}><LabelI18n text={"取消"}/></button>
    <button type="submit" className="primary" disabled={!selected.size || !!pending}>{pending === 'write' ? '正在导入…' : selected.size ? '导入 ' + selected.size + ' 笔' : '确认导入'}</button>
   </footer>
  </form>
 </dialog>;
}

