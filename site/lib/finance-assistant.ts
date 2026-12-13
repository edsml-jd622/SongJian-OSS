import { deviceToday } from './meal-diary';
import { assistantDateRange, type AssistantQuestion, type AssistantSource } from './private-assistant';
import { financeDateShift, financeKinds, financeMoney, financeStates, financeYearly, type FinanceCurrency, type FinanceGroup } from './finance';
import { financeGroupsStatement, readFinanceSubscriptions } from './finance-data';

const financeSourcePath = '/space?section=finance';
const subscriptionSourcePath = '/space?section=subscriptions';
const paymentHistory = /已(?:经)?扣|历史|已付|已入账|实际|花了|付了|支出|paid|spent/i;
const subscriptionTopic = /订阅|訂閱|續費|续费|\bsubscriptions?\b|\brenewals?\b/i;

export function financeAssistantTopic(question: string) {
 if (subscriptionTopic.test(question)) {
  const planned = /预计|预测|月均|年均|每年|未来|接下来|下个月|下月|下一笔|下次|forecast|estimated|upcoming/i.test(question);
  return !planned && paymentHistory.test(question) ? 'payments' : 'subscriptions';
 }
 if (/物品账本|物品.*(?:净成本|价格|花费)/.test(question) && !/流水|收支|记账/.test(question)) return null;
 if (/记账|流水|收支|收入|支出|开销|消费(?:了|统计|金额|多少)|账单|(?:这个月|本月|上个月|上月|这周|上周|今天|昨天|最近)\s*(?:一共|总共)?\s*花了多少|\b(?:ledger|spending|expenses?|income|cash flow)\b/i.test(question)) return 'ledger';
 return null;
}

const scope = (name: string, href: string, detail: string): AssistantSource[] => [{ name, href, detail }];
const writeRequest = /(?:帮我|替我|给我|请)\s*(?:删除|添加|新增|创建|修改|编辑|暂停|取消|恢复|记一笔|入账|确认扣款)|\b(?:delete|cancel|add|edit|create|pause) (?:my |a |the )?(?:subscriptions?|entries|expense|income)\b/i;
const listLimit = 8;

async function subscriptionAnswer(db: D1Database, question: string, today: string) {
 const allPlans = await readFinanceSubscriptions(db);
 const plans = allPlans.filter(plan => plan.state === 'active');
 const days = Number(question.match(/(?:未来|接下来|今后)\s*(\d{1,2})\s*天/)?.[1]) || 7;
 const range = assistantDateRange(question, today);
 const tomorrow = financeDateShift(today, 1);
 const nextMonday = financeDateShift(today, 7 - (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7);
 const lastDay = (month: string, offset: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) + offset, 0)).toISOString().slice(0, 10);
 const nextMonth = /下个月|下月/.test(question);
 const from = nextMonth ? financeDateShift(lastDay(today, 0), 1)
  : /下周/.test(question) ? nextMonday : /明天/.test(question) ? tomorrow : range?.from ?? today;
 const to = nextMonth ? lastDay(today, 1) : /本月|这个月/.test(question) ? lastDay(today, 0)
  : /下周/.test(question) ? financeDateShift(nextMonday, 6) : /明天/.test(question) ? tomorrow : range?.to ?? financeDateShift(today, Math.min(days, 90));
 const upcoming = plans.filter(plan => plan.dueDate >= from && plan.dueDate <= to);
 const overdue = plans.filter(plan => plan.dueDate < today);
 const quoted = question.match(/[「“"]([^」”"]{1,100})[」”"]/)?.[1].trim().toLowerCase();
 const inactive = /已暂停|已取消/.test(question) ? allPlans.filter(plan =>
  plan.state === 'paused' && question.includes('已暂停') || plan.state === 'cancelled' && question.includes('已取消')) : null;
 const selected = inactive ?? (quoted ? plans.filter(plan => plan.name.toLowerCase().includes(quoted))
  : /逾期|过期|overdue/i.test(question) ? overdue
   : /下一笔|最早|最近一笔/.test(question) ? plans.filter(plan => plan.dueDate >= today).slice(0, 1)
    : /到期|续费|扣款|未来|接下来|renew|upcoming/i.test(question) ? upcoming : plans);
 const totals = new Map<FinanceCurrency, number>();
 for (const plan of quoted ? selected : plans) totals.set(plan.currency, (totals.get(plan.currency) ?? 0) + financeYearly(plan));
 const list = selected.slice(0, listLimit).map(plan =>
  `${plan.name} · ${plan.dueDate}${plan.state !== 'active' ? '（' + financeStates[plan.state] + '）' : plan.dueDate < today ? '（逾期未确认）' : ''} · ${financeMoney(plan.amount, plan.currency)}`);
 const costs = [...totals].map(([currency, amount]) =>
  `${currency} 月均 ${financeMoney(amount / 12, currency)}，全年 ${financeMoney(amount, currency)}`);
 const overview = `当前 ${plans.length} 项订阅在追踪。${from} 至 ${to} 有 ${upcoming.length} 项计划续费，${overdue.length} 项逾期待确认。`;
 const upcomingLabel = inactive ? '已暂停或已取消' : selected === overdue ? '逾期待确认' : selected === upcoming ? '近期续费' : '追踪中的订阅';
 return {
  answer: [overview, selected.length ? [upcomingLabel, ...list, ...(selected.length > listLimit ? ['更多项目可打开订阅管理查看。'] : [])].join('\n')
    : inactive ? '没有符合所问状态的订阅。' : quoted ? '追踪中的订阅没有匹配该名称的项目。' : '', costs.length ? '预计费用\n' + costs.join('\n') : ''].filter(Boolean).join('\n\n'),
  sources: scope('订阅', subscriptionSourcePath, '按下次续费日和当前追踪状态'),
 };
}

export async function financeAssistantAnswer(db: D1Database, input: AssistantQuestion, topic: NonNullable<ReturnType<typeof financeAssistantTopic>>, now = new Date()) {
 const today = deviceToday(now, input.timeZone);
 const question = input.question;
 if (writeRequest.test(question)) {
  return {
   answer: topic==='ledger'?'请说明要修改的流水名称、日期和变更内容。':'请说明订阅名称和操作。已发生的扣款可以说「某某今天已经续费了，帮我入账」。',
   sources: scope(topic === 'ledger' ? '记账' : '订阅', topic === 'ledger' ? financeSourcePath : subscriptionSourcePath, '前往管理'),
  };
 }
 if (topic === 'subscriptions') return subscriptionAnswer(db, question, today);
 const range = assistantDateRange(question, today) ?? { from: today.slice(0, 7) + '-01', to: today };
 const result = await financeGroupsStatement(db, range.from, range.to, topic === 'payments').all<FinanceGroup>();
 const totals = new Map<FinanceCurrency, { income: number; expense: number }>();
 for (const group of result.results) {
  const total = totals.get(group.currency) ?? { income: 0, expense: 0 };
  total[group.kind] += group.amount;
  totals.set(group.currency, total);
 }
 const amounts = [...totals].map(([currency, total]) => topic === 'payments'
  ? `${currency} 订阅支出 ${financeMoney(total.expense, currency)}`
  : `${currency} 收入 ${financeMoney(total.income, currency)}，支出 ${financeMoney(total.expense, currency)}，结余 ${financeMoney(total.income - total.expense, currency)}`);
 const dates = `${range.from} 至 ${range.to}`;
 const categories = /分类|类别|category/i.test(question) ? [...totals.keys()].flatMap(currency =>
  result.results.filter(group => group.currency === currency).slice(0, 4).map(group =>
   `${group.category}（${financeKinds[group.kind]}） · ${financeMoney(group.amount, group.currency)}`)) : [];
 return {
  answer: [dates + (amounts.length ? '的已记流水' : '没有已记' + (topic === 'payments' ? '订阅扣款。' : '收支流水。')),
   amounts.join('\n'), categories.length ? '各币种金额较大的分类\n' + categories.join('\n') : ''].filter(Boolean).join('\n\n'),
  sources: scope('记账', financeSourcePath + '&financeMonth=' + range.from.slice(0, 7), dates + ' · 已入账流水'),
 };
}
