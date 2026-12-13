import {spokenAction} from './assistant-spoken-action';
import { financeDate, financeDateShift } from './finance';
import type { ScheduleInput } from './life-organizer';

export type ScheduleEditTarget = { id:string; revision:number };
export type AssistantScheduleDraft = { id:string; data:ScheduleInput; timeZone:string } &
 ({ before?:undefined; revision?:undefined } | { before:ScheduleInput;revision:number });

const lead = /^(?:请|麻烦)?\s*(?:帮我|给我)?\s*(?:在日程里\s*)?(?:新增|添加|新建|创建|记个|记一条|记下)(?:一条|一个|一项)?\s*(日程|待办)\s*[:：，,]?\s*/;
const trailing = /^(?:请)?\s*(?:帮我)?\s*把\s*(.+?)\s*(?:添加|加入|加到|记到)(?:到)?(?:我的)?(日程|待办)(?:里|中)?[。！!]*$/;

function command(question: string) {
 const text = question.normalize('NFKC').trim();
 const prefix = text.match(lead);
 if (prefix) return { kind:prefix[1], text:text.slice(prefix[0].length) };
 const spoken=spokenAction(text);
 if(spoken&&(spoken.destination==='日程'||spoken.destination==='待办'))return {kind:spoken.destination,text:spoken.body.replace(/^(?:请)?(?:帮我)?把/,'')};
 const suffix = text.match(trailing);
 return suffix ? {kind:suffix[2],text:suffix[1]} : null;
}

export function isScheduleDraftRequest(question: string) {
 return command(question) !== null;
}

const dateText = /([1-9]\d{3})[-年](\d{1,2})[-月](\d{1,2})日?|今天|明天|后天|後天/g;
const dayPart = '(凌晨|早上|上午|中午|下午|傍晚|晚上)?';
const clock = '(\\d{1,2})(?::(\\d{1,2})|点(半|\\d{1,2}分?)?)';
const timeText = new RegExp(dayPart+'\\s*'+clock,'g');

function parseClock(match: RegExpMatchArray, previousPart = '') {
 let hour = Number(match[2]);
 const part = match[1] || (hour>=1&&hour<=12 ? previousPart : '');
 const minute = match[4] === '半' ? 30 : Number(match[3] ?? match[4]?.replace('分','') ?? 0);
 if (part) {
  if (hour < 1 || hour > 12) return null;
  if (['下午','傍晚','晚上','中午'].includes(part) && hour < 12) hour += 12;
  if (['凌晨','早上','上午'].includes(part) && hour === 12) hour = 0;
 }
 return hour < 24 && minute < 60 ? String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0') : null;
}

function readTiming(text:string,today:string,kind:ScheduleInput['kind']):
 {date:string;start:string;end:string;rest:string;allDay:boolean} | {answer:string} {
 const dates = [...text.matchAll(dateText)];
 if (dates.length > 1 || /(?:上|下|本|这)(?:周|星期)|每(?:天|周|月|年)|隔周|重复|(?:^|[^\d])\d{1,2}月\d{1,2}日/.test(text.replace(dateText,''))) {
  return {answer:'请一次提供一项安排，日期可以写「明天」或「2026-12-17」。'};
 }
 const dateMatch = dates[0];
 const date = !dateMatch ? '' : dateMatch[1]
  ? dateMatch[1]+'-'+dateMatch[2].padStart(2,'0')+'-'+dateMatch[3].padStart(2,'0')
  : financeDateShift(today,dateMatch[0]==='今天'?0:dateMatch[0]==='明天'?1:2);
 if (date && (!financeDate.safeParse(date).success || date<'1001-01-01' || date>'9998-12-31')) {
  return {answer:'这个日期无效，请核对年月日后再发一次。'};
 }
 let rest = text.replace(dateText,'').replace(/^[,，、:;；\s]+/,'');
 const allDay=rest.startsWith('全天');
 const times = [...rest.matchAll(timeText)];
 if (allDay&&times.length&&kind==='event') return {answer:'请选用全天或一个明确的时间段。'};
 if (kind==='task' && times.length) return {answer:'待办可以设置日期。需要具体时间的话，请用「新增日程」再发一次。'};
 let start='', end='';
 if (times.length) {
  const [first,second] = times;
  const firstEnd = first.index!+first[0].length;
  const range = !second || /^\s*(?:到|至|[-–—~])\s*$/.test(rest.slice(firstEnd,second.index));
  const a=parseClock(first), b=second ? parseClock(second,first[1]) : '';
  if (times.length>2 || !range || !a || b===null || b && b<a) {
   return {answer:'请用一个明确的时间段，例如「14:00–15:00」。跨日安排可分成两条。'};
  }
  start=a;end=b;
  rest=rest.slice(0,first.index)+rest.slice(second?second.index!+second[0].length:firstEnd);
 }
 if (/凌晨|早上|上午|中午|下午|傍晚|晚上|\d\s*[:：点時时]/.test(rest) && kind==='event'&&!allDay) {
  return {answer:'请写明具体开始时间，例如「下午3点」或「15:00」。全天安排可以写「全天」。'};
 }
 return {date,start,end,rest:allDay?rest.slice(2).trim():rest,allDay};
}

export function scheduleDraftFromQuestion(question: string, today: string):
 {data: ScheduleInput; answer: string} | {answer: string} | null {
 const parsed = command(question);
 if (!parsed) return null;
 const kind = parsed.kind === '待办' ? 'task' : 'event';
 const repeating=/[,，;；]\s*(?:重复\s*[:：]\s*)?(每周|每月)[。！!\s]*$/.exec(parsed.text);

 const repeat=repeating?.[1]==='每周'?'weekly':repeating?.[1]==='每月'?'monthly':'none';
 const timing=readTiming(repeating?parsed.text.slice(0,repeating.index):parsed.text,today,kind);
 if ('answer' in timing) return timing;
 const {date,start,end,rest}=timing;
 if(repeating&&kind==='task'&&!date)return {answer:'请提供重复待办的首次日期。'};
 const [titleText,place=''] = rest.split(/[，,;；]\s*地点\s*[:：]\s*/);
 const title = titleText.trim().replace(/^[,，、:;；\s]+|[。.!！,，、;；\s]+$/g,'');
 if (!title || title.length>120 || place.length>240) return {answer:'请提供一项安排的标题，最多 120 字。'};
 return {
  answer:kind==='event'&&!date ? '请补选日期，再确认保存。' : '核对下方草稿后即可保存。',
  data:{title,kind,date,start,end,repeat,place:place.trim(),note:'',done:false},
 };
}

const rescheduleLead=/^(?:请|麻烦)?\s*(?:帮我)?\s*(?:把(?:这条|这个|该)(?:日程|安排)\s*)?(?:改到|改成|改为|移到|挪到|调整到|推迟到|提前到)\s*/;

function minutes(time:string) {
 const [hour,minute]=time.split(':').map(Number);
 return hour*60+minute;
}

export function rescheduleDraft(question:string,today:string,before:ScheduleInput):
 {data:ScheduleInput;answer:string} | {answer:string} {
 const input=question.normalize('NFKC').trim().replace(rescheduleLead,'').replace(/[。！!]+$/,'');
 const timing=readTiming(input,today,'event');
 if ('answer' in timing) return timing;
 const {date,start,end,rest,allDay}=timing;
 if (rest.replace(/[\s,，、]+/g,'') || !(date||start||allDay)) {
  return {answer:'请给出这条日程的新日期或时间，例如「改到明天下午4点」或「改为全天」。'};
 }
 const next={...before,date:date||before.date};
 if (allDay) { next.start='';next.end=''; }
 else if (start) {
  next.start=start;next.end=end;
  if (!end&&before.start&&before.end) {
   const finishing=minutes(start)+minutes(before.end)-minutes(before.start);
   if (finishing>=1440) return {answer:'按原时长会跨到第二天。请写明同日的结束时间，例如「改成 22:00 到 23:30」。'};
   next.end=String(Math.floor(finishing/60)).padStart(2,'0')+':'+String(finishing%60).padStart(2,'0');
  }
 }
 return next.date===before.date&&next.start===before.start&&next.end===before.end
  ? {answer:'这条日程已经是这个日期和时间。'}
  : {data:next,answer:'核对改动前后的时间，再确认保存。'};
}
