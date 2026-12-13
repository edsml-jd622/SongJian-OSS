import { financeAmount, financeDate, financeEntryInput, type FinanceEntryInput } from './finance.ts';
import { parseCsv } from './csv.ts';

export const financeImportLimit = 500;
export const financeImportSources = { wechat: '微信支付', alipay: '支付宝', apple: 'Apple Card', bank: '银行卡 CSV' } as const;
type Source = keyof typeof financeImportSources;
type BillRow = { row: number; cells: string[] };
export type FinanceImportItem = { id: string; data: FinanceEntryInput; review: boolean };
type Issue = { row: number; message: string };
type Preview = { source: Source; items: FinanceImportItem[]; skipped: number; issues: Issue[] };
export type FinanceImportMatch = { id: string; match: 'existing' | 'possible' | 'new' };

const headerText = (value: string) => value.replace(/^\uFEFF/, '').trim().toLowerCase();
const clean = (value: string) => value.trim();
const absent = (value: string) => /^[-/—]*$/.test(value);
const headerIncludes = (columns: string[], names: string[]) => names.every(name => columns.includes(name));

function identify(row: string[]): Source | undefined {
 const header = row.map(headerText);
 if (headerIncludes(header, ['交易时间', '交易类型', '交易对方', '当前状态']) &&
     header.some(value => /^金额[（(]元[）)]$/.test(value))) return 'wechat';
 if (headerIncludes(header, ['交易时间', '交易分类', '交易对方', '交易状态']) && header.includes('金额')) return 'alipay';
 if (headerIncludes(header, ['transaction date', 'description', 'type', 'amount (usd)'])) return 'apple';
 if (headerIncludes(header, ['date', 'name', 'amount', 'currency', 'kind'])) return 'bank';
}

export function financeCsvRows(bytes: ArrayBuffer): BillRow[] {
 const encodings = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
 const candidates = encodings[0] === 255 && encodings[1] === 254 ? ['utf-16le']
  : encodings[0] === 254 && encodings[1] === 255 ? ['utf-16be'] : ['utf-8', 'gb18030'];
 let decoded: string | undefined;
 for (const encoding of candidates) {
  try { decoded = new TextDecoder(encoding, { fatal: true }).decode(bytes); break; }
  catch { /* Try the next encoding. */ }
 }
 if (!decoded || decoded.includes('\u0000')) throw Error('无法读取 CSV，请使用 UTF-8 或原平台导出的账单。');
 const newline = /\r\n|\r|\n/g;
 let start = 0;
 let row = 1;
 // Provider exports prepend human-readable text. Locate the table before parsing quoted data.
 for (let end = newline.exec(decoded); end && row <= 100; end = newline.exec(decoded)) {
  if (isCsvHeader(decoded.slice(start, end.index))) break;
  start = newline.lastIndex;
  row++;
 }
 if (row > 100 || !isCsvHeader(decoded.slice(start).split(/\r\n|\r|\n/, 1)[0])) return [];
 return parseCsv(decoded.slice(start)).map((cells, index) => ({ row: row + index, cells }));
}

function isCsvHeader(line: string) {
 try { return !!identify(parseCsv(line)[0] ?? []); }
 catch { return false; }
}

function normalizeDate(value: string, source: Source) {
 const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(value);
 const us = source === 'apple' ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value) : null;
 const fields = iso ? iso.slice(1) : us ? [us[3], us[1], us[2]] : [];
 return fields.map((field, index) => index ? field.padStart(2, '0') : field).join('-');
}

function money(value: string) {
 const parsed = /^([+-]?)([¥￥$£€]?\s*)(\d+|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/.exec(value);
 if (!parsed) return 0;
 return financeAmount(parsed[3].replaceAll(',', '') + (parsed[4] ?? '')) * (parsed[1] === '-' ? -1 : 1);
}

async function entryId(identity: unknown) {
 const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(['finance-import-v1', identity]))));
 bytes[6] = (bytes[6] & 15) | 128;
 bytes[8] = (bytes[8] & 63) | 128;
 const hex = Array.from(bytes.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
 return hex.replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
}

export async function previewFinanceRows(rows: BillRow[]): Promise<Preview> {
 const headerIndex = rows.findIndex(row => !!identify(row.cells));
 if (headerIndex < 0) throw Error('未找到支持的账单表头。请选择个人对账文件或使用 CSV 模板。');
 const header = rows[headerIndex].cells.map(headerText);
 const source = identify(header)!;
 const lines = rows.slice(headerIndex + 1).filter(({ cells }) => cells.some(value => value.trim()));
 if (lines.length > financeImportLimit) throw Error('每次最多读取 500 行流水，请缩短导出时间范围。');
 const preview: Preview = { source, items: [], skipped: 0, issues: [] };
 const occurrences = new Map<string, number>();
 const transactionIds = new Set<string>();
 const pending: Array<{ identity: unknown; data: FinanceEntryInput; review: boolean }> = [];
 for (const { row, cells } of lines) {
  const cell = (key: string) => clean(cells[header.indexOf(key)] ?? '');
  if (/^[-—\s]+$/.test(cells[0]) || /^(?:共\s*\d+\s*笔|合计|总计|收支汇总|温馨提示)/.test(clean(cells[0]))) continue;
  try {
   let dateText: string, name: string, kind: string, amount: number, currency: string, category: string;
   let note = '', account: string = financeImportSources[source], transaction = '', review = false;
   if (source === 'wechat' || source === 'alipay') {
    const status = cell(source === 'wechat' ? '当前状态' : '交易状态');
    const type = cell(source === 'wechat' ? '交易类型' : '交易分类');
    const direction = cell('收/支') || cell('收支');
    const detail = cell(source === 'wechat' ? '商品' : '商品说明');
    const merchant = cell('交易对方');
    const refund = /退款|退回/.test(type) || (!absent(detail) && /^(?:退款[：:]|退款成功)/.test(detail));
    const refundCredit = refund && /^(?:收入|不计收支|\/|-|)$/.test(direction);
    if (/关闭|失败|取消|待支付|未支付|待收款|待确认|未领取|已过期|处理中|退款中|已撤销/.test(status) ||
        (!refundCredit && /^(?:不计收支|\/|-)$/.test(direction)) ||
        /^(?:充值|提现|零钱提现|信用卡还款|余额宝转入|余额宝转出|零钱通转入|零钱通转出)/.test(type)) {
     preview.skipped++;
     continue;
    }
    const amountColumn = source === 'wechat' ? header.find(value => /^金额[（(]元[）)]$/.test(value))! : '金额';
    amount = money(cell(amountColumn));
    currency = (cell('币种') || cell('货币') || 'CNY').toUpperCase();
    if (currency === '人民币' || currency === '元') currency = 'CNY';
    dateText = cell('交易时间');
    kind = refundCredit || direction === '收入' ? 'income' : direction === '支出' ? 'expense' : '';
    review = !/成功|已收款|已到账|已入账|已存入|已领取|已退款|全额退款|部分退款|已全额退款/.test(status) ||
     (kind === 'expense' && /退款|退回/.test(status));
    category = refundCredit ? '退款' : absent(type) ? '未分类' : type;
    name = absent(merchant) ? detail : merchant;
    if (absent(name)) name = category;
    transaction = cell(source === 'wechat' ? '交易单号' : '交易订单号');
   } else if (source === 'apple') {
    const type = cell('type').toLowerCase();
    if (/(?:^|\s)(?:payment|autopay)(?:$|\s)/.test(type)) { preview.skipped++; continue; }
    const charge = money(cell('amount (usd)'));
    dateText = cell('transaction date');
    currency = 'USD';
    name = cell('merchant') || cell('description');
    kind = /^(?:refund|return|credit|adjustment)$/.test(type) && charge < 0 ? 'income' : /^(?:purchase|interest|fee)$/.test(type) && charge > 0 ? 'expense' : '';
    amount = Math.abs(charge);
    category = kind === 'income' ? '退款及返还' : cell('category') || '未分类';
   } else {
    dateText = cell('date');
    name = cell('name');
    amount = money(cell('amount'));
    currency = cell('currency').toUpperCase();
    kind = cell('kind').toLowerCase();
    category = cell('category') || '未分类';
    account = cell('account') || account;
    note = cell('note');
    transaction = cell('transaction_id');
   }
   const date = normalizeDate(dateText, source);
   if (!financeDate.safeParse(date).success) throw Error('日期无效。');
   const checked = financeEntryInput.safeParse({
    date, kind, amount, currency, name: name.slice(0, 100), category: category.slice(0, 40),
    account: account.slice(0, 50), note: note.slice(0, 500),
   });
   if (!checked.success) throw Error('金额、币种、名称或收支类型无法识别。');
   const data = checked.data;
   let identity: unknown;
   // Preserve distinct purchases with identical details when the format has no transaction number.
   if (!absent(transaction) && !/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(transaction)) {
    identity = [source, account, kind, transaction];
    const key = JSON.stringify(identity);
    if (transactionIds.has(key)) throw Error('文件里有相同交易编号，已跳过重复行。');
    transactionIds.add(key);
   } else {
    const key = JSON.stringify([source, data.account, dateText, data.name, amount, currency, kind,
     source === 'apple' ? cell('description') : '']);
    const occurrence = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, occurrence);
    identity = [key, occurrence];
   }
   pending.push({ identity, data, review });
  } catch (error) { preview.issues.push({ row, message: (error as Error).message }); }
 }
 preview.items = await Promise.all(pending.map(async ({ identity, data, review }) => ({
  id: await entryId(identity), data, review,
 })));
 return preview;
}

