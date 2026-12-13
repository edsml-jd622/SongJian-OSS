import { z } from 'zod';
import { financeEntryInput, financeId } from './finance';
import { financeImportLimit, type FinanceImportMatch } from './finance-import';

const entry = z.object({ id: financeId, data: financeEntryInput });
const matchEntry = entry.extend({ data: financeEntryInput.pick({ date: true, kind: true, currency: true, amount: true }) });
const schemas = z.discriminatedUnion('action', [
 z.object({ action: z.literal('preview'), entries: z.array(matchEntry).min(1).max(financeImportLimit) }),
 z.object({ action: z.literal('import'), entries: z.array(entry).min(1).max(financeImportLimit) }),
]);

export async function writeFinanceImport(db: D1Database, body: unknown) {
 const result = schemas.safeParse(body);
 if (!result.success) return null;
 const { entries } = result.data;
 const payload = JSON.stringify(entries);
 if (result.data.action === 'preview') {
  const rows = await db.prepare(
   "SELECT json_extract(item.value,'$.id') AS id," +
   " CASE WHEN EXISTS (SELECT 1 FROM finance_entries WHERE id=json_extract(item.value,'$.id')) THEN 'existing'" +
   " WHEN EXISTS (SELECT 1 FROM finance_entries WHERE entry_date=json_extract(item.value,'$.data.date')" +
   " AND amount=json_extract(item.value,'$.data.amount') AND currency=json_extract(item.value,'$.data.currency')" +
   " AND kind=json_extract(item.value,'$.data.kind')) THEN 'possible' ELSE 'new' END AS match" +
   " FROM json_each(?) AS item",
  ).bind(payload).all<FinanceImportMatch>();
  return { matches: rows.results };
 }
 // One statement makes selection atomic, and retries cannot insert a second copy.
 const inserted = await db.prepare(
  "INSERT INTO finance_entries (id,name,amount,currency,category,account,note,kind,entry_date,write_id)" +
  " SELECT json_extract(value,'$.id'),json_extract(value,'$.data.name'),json_extract(value,'$.data.amount')," +
  " json_extract(value,'$.data.currency'),json_extract(value,'$.data.category'),json_extract(value,'$.data.account')," +
  " json_extract(value,'$.data.note'),json_extract(value,'$.data.kind'),json_extract(value,'$.data.date'),json_extract(value,'$.id')" +
  " FROM json_each(?) WHERE 1 ON CONFLICT(id) DO NOTHING RETURNING entry_date AS date",
 ).bind(payload).all<{ date: string }>();
 const latest = inserted.results.map(row => row.date).sort().at(-1);
 return { inserted: inserted.results.length, existing: entries.length - inserted.results.length, latest };
}

