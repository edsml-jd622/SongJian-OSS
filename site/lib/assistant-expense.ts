import {spokenAction} from './assistant-spoken-action';
import { financeAmount, financeDate, financeDateShift, type FinanceCurrency, type FinanceEntryInput } from './finance';

type ExpenseInput=Omit<FinanceEntryInput,'currency'|'kind'>&{currency:FinanceCurrency|'';kind:'expense'};
export type AssistantExpenseDraft = {id:string;data:ExpenseInput}&
 ({before?:undefined;revision?:undefined}|{before:FinanceEntryInput;revision:number});

const command=/^(?:请|麻烦)?\s*(?:帮我|给我)?\s*(?:记(?:录|下)?一笔(?:支出)?|记支出|新增支出|记录支出|记账(?=\s|[:：，,]|今天|昨天|前天|$))/;
function expenseText(q:string){
 const text=q.normalize('NFKC').trim();
 const spoken=spokenAction(text);
 return spoken?.expense&&!command.test(text)?'记账:'+spoken.body:text;
}
export function isExpenseDraftRequest(question:string) {
 return command.test(expenseText(question));
}

const currencies:Record<string,FinanceCurrency> = {
 CNY:'CNY',RMB:'CNY','人民币':'CNY','元人民币':'CNY',
 GBP:'GBP','英镑':'GBP','£':'GBP',
 USD:'USD','美元':'USD','US$':'USD',
 EUR:'EUR','欧元':'EUR','€':'EUR',
 HKD:'HKD','港币':'HKD','港元':'HKD','HK$':'HKD',
};
const units=[...Object.keys(currencies),'元','块','块钱','¥','$'].sort((a,b)=>b.length-a.length)
 .map(value=>value.replace(/[$]/g,'\\$')).join('|');
const money=new RegExp('(?:('+units+')\\s*)?(\\d+(?:[.,]\\d+)*)(?:\\s*('+units+'))?','gi');
const dates=/([1-9]\d{3})[-年](\d{1,2})[-月](\d{1,2})日?|今天|昨天|昨日|前天/g;
const tagged=/^(分类|账户|备注|币种)\s*:\s*([\s\S]+)$/;
const trim=(value:string)=>value.trim().replace(/^[,，、:;；\s]+|[。.!！,，、;；\s]+$/g,'');

export function expenseDraftFromQuestion(question:string,today:string):
 {data:AssistantExpenseDraft['data'];answer:string}|{answer:string}|null {
 const full=expenseText(question);
 const match=full.match(command);
 if (!match) return null;
 const [description,...attributes]=trim(full.slice(match[0].length)).split(/[,;]\s*(?=(?:分类|账户|备注|币种)\s*:)/);
 if (/^(?:收入|进账|收款|收到|工资到账|退款|转账)|(?:到账|收到了|收到退款|(?:还没|没有|未曾)(?:支付|付钱|花钱|扣款))/.test(description)) {
  return {answer:'请给出一笔已发生的普通支出，例如「记账：今天午餐 CNY 28.50」。'};
 }
 const datesFound=[...description.matchAll(dates)];
 if (datesFound.length>1 || /(?:上|下|本|这)(?:周|星期)|(?:^|[^\d])\d{1,2}月\d{1,2}日/.test(description.replace(dates,''))) {
  return {answer:'请给出一个明确的入账日期，例如「昨天」或「2026-12-17」。'};
 }
 const when=datesFound[0];
 const date=!when ? today : when[1] ? when[1]+'-'+when[2].padStart(2,'0')+'-'+when[3].padStart(2,'0')
  : financeDateShift(today,when[0]==='今天'?0:when[0]==='前天'?-2:-1);
 if (!financeDate.safeParse(date).success) return {answer:'请核对入账日期。'};
 const rest=description.replace(dates,'').trim();
 if (/日元|日圆|加元|澳元|新加坡元|韩元|瑞士法郎|\b(?:JPY|CAD|AUD|SGD|KRW|CHF)\b/i.test(rest)) {
  return {answer:'当前账本支持 CNY、GBP、USD、EUR 和 HKD。'};
 }
 const matches=[...rest.matchAll(money)];
 if (matches.length!==1) return {answer:'请一次给出一笔支出和一个确切金额，例如「记账：昨天午餐 CNY 28.50」。'};
 const item=matches[0];
 const left=rest.slice(0,item.index).trim();
 const right=rest.slice(item.index!+item[0].length).trim();
 const amount=financeAmount(item[2]);
 if (!amount || /[-+−]\s*$/.test(left) || /(?:大约|大概|约|最多|至少)\s*$/.test(left) || /^(?:[多余左右上下万千百]|[kw](?:\s|$))/i.test(right)) {
  return {answer:'请提供确切金额，最多两位小数。'};
 }
 const prefix=currencies[item[1]?.toUpperCase()??''];
 const suffix=currencies[item[3]?.toUpperCase()??''];
 if (prefix&&suffix&&prefix!==suffix) return {answer:'发现了不同币种，请标明这笔支出的币种。'};
 const name=trim([left.replace(/(?:花了|花费|支付了?|付了|金额|花掉了?)\s*$/,''),right].filter(Boolean).join(' '));
 const meta=new Map<string,string>();
 for (const attribute of attributes) {
  const field=attribute.trim().match(tagged);
  if (!field||meta.has(field[1])) return {answer:'请分别填写一次分类、账户、备注或币种。'};
  meta.set(field[1],field[2].trim());
 }
 const explicit=meta.get('币种');
 const chosen=explicit?currencies[explicit.toUpperCase()]:undefined;
 if (explicit&&!chosen) return {answer:'当前账本支持 CNY、GBP、USD、EUR 和 HKD。'};
 if (chosen&&(prefix&&prefix!==chosen||suffix&&suffix!==chosen)) {
  return {answer:'发现了不同币种，请标明这笔支出的币种。'};
 }
 const currency=prefix??suffix??chosen??'';
 const category=meta.get('分类')||'未分类',account=meta.get('账户')||'',note=meta.get('备注')||'';
 if (!name||name.length>100||category.length>40||account.length>50||note.length>500) {
  return {answer:'请提供支出名称并缩短过长的分类、账户或备注。'};
 }
 return {
  data:{name,amount,currency,date,category,account,note,kind:'expense'},
  answer:currency?'核对支出草稿后即可入账。':'请在核对时选择这笔支出的币种。',
 };
}

const correctionLead=/^(?:请|麻烦)?\s*(?:帮我)?\s*(?:(?:把)?(?:这笔(?:支出)?|金额|币种)\s*)?(?:改成|改为|更正为|修正为|设为)\s*/;
export function expenseCorrectionFromQuestion(question:string,before:FinanceEntryInput):
 {data:AssistantExpenseDraft['data'];answer:string}|{answer:string} {
 const text=trim(question.normalize('NFKC')).replace(correctionLead,'').trim();
 const onlyCurrency=currencies[text.toUpperCase()];
 const matches=[...text.matchAll(money)];
 const item=matches.length===1&&matches[0][0].trim()===text?matches[0]:undefined;
 const amount=onlyCurrency?before.amount:item?financeAmount(item[2]):0;
 const prefix=item?.[1],suffix=item?.[3];
 const fromPrefix=prefix?currencies[prefix.toUpperCase()]:undefined;
 const fromSuffix=suffix?currencies[suffix.toUpperCase()]:undefined;
 if (!amount) return {answer:'请提供要更正的金额或币种，例如「改成 CNY 32.50」或「币种改成 GBP」。'};
 if (prefix&&!fromPrefix||suffix&&!fromSuffix||fromPrefix&&fromSuffix&&fromPrefix!==fromSuffix) {
  return {answer:'请给出明确的币种，例如「CNY」或「GBP」。只改金额时，可以只输入数字。'};
 }
 const currency=onlyCurrency??fromPrefix??fromSuffix??before.currency;
 if (amount===before.amount&&currency===before.currency) return {answer:'这笔支出已经是这个金额和币种。'};
 return {
  data:{...before,amount,currency,kind:'expense'},
  answer:currency===before.currency?'核对原金额和新金额后即可保存。':'核对新金额和币种。更正会按你确认的数值保存。',
 };
}
