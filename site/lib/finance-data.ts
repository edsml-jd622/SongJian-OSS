import type { FinanceSubscription } from './finance';

export const financeEntryColumns = 'id,name,amount,currency,category,account,note,kind,entry_date AS date,subscription_id AS subscriptionId,scheduled_date AS scheduledDate,revision';
export const financeSubscriptionColumns = 'id,name,amount,currency,category,account,note,period,due_date AS dueDate,state,revision';

export function financeGroupsStatement(db: D1Database, from: string, to: string, subscriptionOnly = false) {
 return db.prepare(`SELECT currency,kind,category,SUM(amount) AS amount FROM finance_entries
  WHERE entry_date BETWEEN ? AND ? ${subscriptionOnly ? 'AND subscription_id IS NOT NULL' : ''}
  GROUP BY currency,kind,category ORDER BY amount DESC,currency,kind,category`).bind(from, to);
}

export async function readFinanceSubscriptions(db: D1Database) {
 const result = await db.prepare(`SELECT ${financeSubscriptionColumns} FROM finance_subscriptions ORDER BY due_date,id`).all<FinanceSubscription>();
 return result.results;
}
