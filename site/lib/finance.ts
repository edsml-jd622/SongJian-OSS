import { z } from 'zod';

export const financeCurrencies = ['CNY', 'GBP', 'USD', 'EUR', 'HKD'] as const;
export const financePeriods = { weekly: '每周', monthly: '每月', quarterly: '每季', yearly: '每年' } as const;
export const financeStates = { active: '续费中', paused: '已暂停', cancelled: '已取消' } as const;
export const financeKinds = { expense: '支出', income: '收入' } as const;

export const financeId = z.string().uuid();
export const financeMonth = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
export const financeDate = z.string().refine(value => {
 if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])-\d{2}$/.test(value)) return false;
 const date = new Date(value + 'T00:00:00Z');
 return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
});
const common = z.object({
 name: z.string().trim().min(1).max(100),
 amount: z.number().int().positive().max(99999999999),
 currency: z.enum(financeCurrencies),
 category: z.string().trim().min(1).max(40),
 account: z.string().trim().max(50),
 note: z.string().trim().max(500),
});
export const financeExpenseCorrection=common.pick({amount:true,currency:true}).strict();
export const financeEntryInput = common.extend({ kind: z.enum(['expense', 'income']), date: financeDate });
export const financeSubscriptionInput = common.extend({
 period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']), dueDate: financeDate, state: z.enum(['active', 'paused', 'cancelled']),
});
export const financePaymentInput = financeEntryInput.omit({ kind: true }).extend({ dueDate: financeDate });
export const financeWrite = z.object({ id: financeId, writeId: financeId, revision: z.number().int().nonnegative().nullable() });
export type FinanceEntryInput = z.infer<typeof financeEntryInput>;
export type FinanceSubscriptionInput = z.infer<typeof financeSubscriptionInput>;
export type FinanceEntry = FinanceEntryInput & { id: string; revision: number; subscriptionId: string | null; scheduledDate: string | null };
export type FinanceSubscription = FinanceSubscriptionInput & { id: string; revision: number };
export type FinanceCurrency = FinanceEntry['currency'];
export type FinanceGroup = Pick<FinanceEntry, 'currency' | 'kind' | 'category' | 'amount'>;
export type FinancePage = { entries: FinanceEntry[]; groups: FinanceGroup[]; more: boolean };

export function financeAmount(value: string) {
 const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim());
 return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : 0;
}
export function financeMoney(amount: number, currency: FinanceCurrency) {
 return new Intl.NumberFormat('zh-CN', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount / 100);
}
export function financeDateShift(date: string, days: number) {
 const value = new Date(date + 'T00:00:00Z');
 value.setUTCDate(value.getUTCDate() + days);
 return value.toISOString().slice(0, 10);
}
export function nextFinanceDue(date: string, period: FinanceSubscription['period'], anchorMonth: number, anchorDay: number) {
 if (period === 'weekly') return financeDateShift(date, 7);
 const year = Number(date.slice(0, 4));
 const month = Number(date.slice(5, 7));
 const target = period === 'yearly' ? new Date(Date.UTC(year + 1, anchorMonth - 1, 1))
  : new Date(Date.UTC(year, month - 1 + (period === 'quarterly' ? 3 : 1), 1));
 const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
 target.setUTCDate(Math.min(anchorDay, last));
 return target.toISOString().slice(0, 10);
}
export function financeYearly(subscription: FinanceSubscription) {
 return subscription.amount * { weekly: 52, monthly: 12, quarterly: 4, yearly: 1 }[subscription.period];
}
