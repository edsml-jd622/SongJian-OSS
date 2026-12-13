import { writeFinanceImport } from '@/lib/finance-import-data';
import { z } from 'zod';
import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { smallBody } from '@/lib/bridge';
import { financeEntryColumns, financeGroupsStatement, readFinanceSubscriptions } from '@/lib/finance-data';
import {
 financeDate, financeEntryInput, financeExpenseCorrection, financeMonth, financePaymentInput, financeSubscriptionInput, financeWrite, nextFinanceDue,
 type FinanceEntry, type FinanceEntryInput, type FinanceGroup, type FinanceSubscription,
} from '@/lib/finance';

import { assistantWriteId, applied } from '@/lib/assistant-write-context';
export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
const fail = (error: string, status: number) => json({ error }, status);
const conflict = () => fail('此记录已更新。请关闭表单并刷新账本，再试一次。', 409);
const ok = () => json({ ok: true });
const pageSize = 50;

const commandSchema = z.discriminatedUnion('action', [
 financeWrite.extend({action:z.literal('correct-expense'),expectedWriteId:z.string().uuid().optional(),revision:z.number().int().nonnegative(),data:financeExpenseCorrection}).strict(),
 financeWrite.extend({ action: z.literal('entry'), data: financeEntryInput }),
 financeWrite.extend({ action: z.literal('subscription'), data: financeSubscriptionInput }),
 financeWrite.extend({ action: z.literal('payment'), revision: z.number().int().nonnegative(), data: financePaymentInput }),
 financeWrite.extend({ action: z.literal('delete-entry'), revision: z.number().int().nonnegative() }),
]);

async function database(request: Request, write = false) {
 if (await authorize(request, write)) return fail('无法访问此私人空间。', 403);
 if (request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) return fail('登录账号已改变，请刷新后继续。', 409);
 return env.DB ?? fail('记账服务暂不可用。', 503);
}

export async function GET(request: Request) {
 const db = await database(request);
 if (db instanceof Response) return db;
 const params = new URL(request.url).searchParams;
 if (params.get('view') === 'subscriptions') {
  return json(await readFinanceSubscriptions(db));
 }
 const month = financeMonth.safeParse(params.get('month'));
 const page = z.coerce.number().int().min(0).max(1000000).safeParse(params.get('page') ?? 0);
 if (!month.success || !page.success) return fail('请选择有效的月份和页码。', 400);
 const start = month.data + '-01';
 const end = month.data + '-31';
 if (params.get('view') === 'export') {
  const result = await db.prepare(`SELECT ${financeEntryColumns} FROM finance_entries WHERE entry_date BETWEEN ? AND ? ORDER BY entry_date DESC,id DESC`)
   .bind(start, end).all<FinanceEntry>();
  return json({ month: month.data, entries: result.results });
 }
 const [entries, groups] = await db.batch([
  db.prepare(`SELECT ${financeEntryColumns} FROM finance_entries WHERE entry_date BETWEEN ? AND ? ORDER BY entry_date DESC,id DESC LIMIT ? OFFSET ?`)
   .bind(start, end, pageSize + 1, page.data * pageSize),
  financeGroupsStatement(db, start, end),
 ]);
 return json({ entries: entries.results.slice(0, pageSize) as FinanceEntry[], groups: groups.results as FinanceGroup[], more: entries.results.length > pageSize });
}

function commonValues(data: Pick<FinanceEntryInput, 'name' | 'amount' | 'currency' | 'category' | 'account' | 'note'>) {
 return [data.name, data.amount, data.currency, data.category, data.account, data.note];
}

export async function POST(request: Request) {
 const db = await database(request, true);
 if (db instanceof Response) return db;
 if (new URL(request.url).searchParams.get('view') === 'import') {
  const body = await smallBody(request, 2 * 1024 * 1024).catch(() => null);
  const imported = await writeFinanceImport(db, body);
  return imported ? json(imported) : fail('账单导入内容无效或超过 500 笔。', 400);
 }
 const body = await smallBody(request, 8192).catch(() => null);
 const checked = commandSchema.safeParse(body);
 if (!checked.success) return fail('请检查日期、金额和必填项。', 400);
 const { id, revision, writeId } = checked.data;
 const command = checked.data;
 if (command.action === 'delete-entry') {
  const result = await db.prepare('DELETE FROM finance_entries WHERE id=? AND revision=?').bind(id, revision).run();
  const existing = result.meta.changes ? null : await db.prepare('SELECT id FROM finance_entries WHERE id=?').bind(id).first();
  return existing ? conflict() : ok();
 }
 if (command.action==='correct-expense') {
  const {amount,currency}=command.data;
  const updated=await db.prepare(`UPDATE finance_entries SET amount=?,currency=?,write_id=?,revision=revision+1
   WHERE id=? AND revision=? AND kind='expense' AND subscription_id IS NULL AND (? IS NULL OR write_id=?)`)
   .bind(amount,currency,writeId,id,command.revision,command.expectedWriteId??null,command.expectedWriteId??null).run();
  const receipt=updated.meta.changes||await db.prepare(`SELECT id FROM finance_entries
   WHERE id=? AND write_id=? AND revision=? AND amount=? AND currency=? AND kind='expense' AND subscription_id IS NULL`)
   .bind(id,writeId,command.revision+1,amount,currency).first();
  return receipt?ok():conflict();
 }
 if (command.action === 'entry') {
  const { data } = command;
  const values = [...commonValues(data), data.kind, data.date, writeId];
  const result = revision === null
   ? await db.prepare('INSERT INTO finance_entries (name,amount,currency,category,account,note,kind,entry_date,write_id,id) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(...values, id).run()
   : await db.prepare('UPDATE finance_entries SET name=?,amount=?,currency=?,category=?,account=?,note=?,kind=?,entry_date=?,write_id=?,revision=revision+1 WHERE id=? AND revision=? AND (subscription_id IS NULL OR ?=\'expense\')')
    .bind(...values, id, revision, data.kind).run();
  const saved = result.meta.changes || await db.prepare('SELECT id FROM finance_entries WHERE id=? AND write_id=?').bind(id, writeId).first();
  return saved ? ok() : conflict();
 }
 if (command.action === 'subscription') {
  const { data } = command;
  const values = [
   ...commonValues(data), data.period, data.dueDate, data.state, writeId,
  ];
  const anchor = [Number(data.dueDate.slice(5, 7)), Number(data.dueDate.slice(8, 10))];
  const result = revision === null
   ? await db.prepare('INSERT INTO finance_subscriptions (name,amount,currency,category,account,note,period,due_date,state,write_id,anchor_month,anchor_day,id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(...values, ...anchor, id).run()
   : await db.prepare(`UPDATE finance_subscriptions SET
      anchor_month=CASE WHEN due_date=? THEN anchor_month ELSE ? END,
      anchor_day=CASE WHEN due_date=? THEN anchor_day ELSE ? END,
      name=?,amount=?,currency=?,category=?,account=?,note=?,period=?,due_date=?,state=?,write_id=?,revision=revision+1 WHERE id=? AND revision=?`)
    .bind(data.dueDate, anchor[0], data.dueDate, anchor[1], ...values, id, revision).run();
  const saved = result.meta.changes || await db.prepare('SELECT id FROM finance_subscriptions WHERE id=? AND write_id=?').bind(id, writeId).first();
  return saved ? ok() : conflict();
 }

 const { data } = command;
 const paid = await db.prepare('SELECT id FROM finance_entries WHERE id=? AND subscription_id=? AND scheduled_date=?').bind(writeId, id, data.dueDate).first();
 if (paid) return ok();
 const plan = await db.prepare("SELECT period,anchor_month,anchor_day FROM finance_subscriptions WHERE id=? AND revision=? AND due_date=? AND state='active'")
  .bind(id, revision, data.dueDate).first<{ period: FinanceSubscription['period']; anchor_month: number; anchor_day: number }>();
 if (!plan) {
  const retry = await db.prepare('SELECT id FROM finance_entries WHERE id=? AND subscription_id=? AND scheduled_date=?').bind(writeId, id, data.dueDate).first();
  return retry ? ok() : conflict();
 }
 const next = nextFinanceDue(data.dueDate, plan.period, plan.anchor_month, plan.anchor_day);
 if (!financeDate.safeParse(next).success) return fail('下次续费日期超出范围。', 400);
 // D1 batch is atomic. Both statements are guarded by the same current plan revision.
 const job=assistantWriteId(request);
 const [insert, advance] = await db.batch([
  db.prepare(`INSERT INTO finance_entries (id,name,amount,currency,category,account,note,kind,entry_date,subscription_id,scheduled_date,write_id)
   SELECT ?,?,?,?,?,?,?,'expense',?,id,due_date,? FROM finance_subscriptions WHERE id=? AND revision=? AND due_date=? AND state='active'
   ON CONFLICT DO NOTHING`)
   .bind(writeId, ...commonValues(data), data.date, writeId, id, revision, data.dueDate),
  db.prepare(`UPDATE finance_subscriptions SET due_date=?,revision=revision+1,write_id=? WHERE id=? AND revision=? AND due_date=?
   AND EXISTS (SELECT 1 FROM finance_entries WHERE id=? AND subscription_id=? AND scheduled_date=?)`)
   .bind(next, writeId, id, revision, data.dueDate, writeId, id, data.dueDate),
  ...(job?[applied(db,job,{before:{due:data.dueDate},revision,subscription:id})]:[]),
 ]);
 if (insert.meta.changes && advance.meta.changes) return ok();
 if (insert.meta.changes) throw Error('Finance renewal invariant failed');
 const retry = await db.prepare('SELECT id FROM finance_entries WHERE id=? AND subscription_id=? AND scheduled_date=?').bind(writeId, id, data.dueDate).first();
 if (retry) return ok();
 const occupied = await db.prepare('SELECT id FROM finance_entries WHERE subscription_id=? AND scheduled_date=?').bind(id, data.dueDate).first();
 return occupied ? fail('这个续费周期已有入账记录。请核对流水，或修改订阅的下次续费日期。', 409) : conflict();
}
