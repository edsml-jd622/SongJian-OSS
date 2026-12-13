import { readFinanceSubscriptions } from './finance-data';
import { financeDate, financeDateShift, financeMoney } from './finance';
import { daysFrom } from './life-organizer';
import { deviceToday } from './meal-diary';
import { scheduleAssistantAnswer } from './organizer-assistant';
import { assistantDateRange, type AssistantQuestion } from './private-assistant';

function briefRange(question: string, today: string) {
 const upcoming = question.match(/(?:接下来|未来|今后)\s*(\d{1,3})\s*天/);
 if (upcoming) return { from: today, count: Number(upcoming[1]) };

 const week = question.match(/下下周|下周|本周|这周/);
 if (week) {
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const offset = week[0] === '下下周' ? 14 : week[0] === '下周' ? 7 : 0;
  return { from: financeDateShift(today, offset - weekday), count: 7 };
 }

 if (/下个?月|本月|这个月/.test(question)) {
  const next = /下个?月/.test(question);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1 + Number(next);
  return { from: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
   count: new Date(Date.UTC(year, month + 1, 0)).getUTCDate() };
 }

 for (const [, year, month, day] of question.matchAll(/(\d{4})[-年](\d{1,2})[-月](\d{1,2})/g)) {
  if (!financeDate.safeParse(year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0')).success) return null;
 }
 const range = assistantDateRange(question, today);
 if (!range && /\d{4}[-年]|(?:接下来|未来|今后).*天/.test(question)) return null;
 return range ? { from: range.from, count: (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1 }
  : { from: today, count: 7 };
}

export async function upcomingAssistantBrief(db: D1Database, input: AssistantQuestion) {
 const { question } = input;
 const reads = /简报|看看|看一下|查看|查一下|列出|汇总|总结|有哪些|有什么|有哪几|一览/.test(question);
 const writes = /取消|删除|暂停|恢复|新增|添加|确认扣款|改期|修改|帮我记/.test(question);
 if (!reads || writes || !/日程|待办/.test(question) || !/订阅|續費|续费/.test(question)) return null;

 const range = briefRange(question, deviceToday(new Date(), input.timeZone));
 if (!range || range.count < 1 || range.count > 31) {
  return { answer: '请给一个有效日期范围，例如接下来 7 天或具体起止日期。每份简报最多查看 31 天。', sources: [] };
 }

 const dates = daysFrom(range.from, range.count);
 const last = dates.at(-1)!;
 const [schedule, subscriptions] = await Promise.all([
  scheduleAssistantAnswer(db, dates, 8),
  readFinanceSubscriptions(db),
 ]);
 const renewals = subscriptions.filter(item => item.state === 'active' && item.dueDate >= range.from && item.dueDate <= last);
 const renewalLines = renewals.slice(0, 6).map(item =>
  item.dueDate + ' · ' + item.name + ' · ' + financeMoney(item.amount, item.currency));
 if (renewals.length > 6) renewalLines.push('其余 ' + (renewals.length - 6) + ' 项可在订阅页查看。');

 return {
  answer: [
   range.from + ' 至 ' + last,
   '日程与待办\n' + schedule.answer,
   '计划续费\n' + (renewalLines.length ? renewalLines.join('\n') : '这段时间没有计划续费的订阅。'),
  ].join('\n\n'),
  sources: [...schedule.sources, { name: '订阅', href: '/space?section=subscriptions', detail: '按范围内的下次续费日查询' }],
 };
}
