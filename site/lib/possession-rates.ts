import { z } from 'zod';
import { moneyCodes,possessionDate } from './possessions.ts';

export const possessionCurrency='CNY';
const otherCurrencies=moneyCodes.filter(code=>code!==possessionCurrency);
export type RateSnapshot={date:string;rates:Record<(typeof moneyCodes)[number],number>};
const quote=z.object({date:possessionDate,base:z.literal(possessionCurrency),quote:z.enum(moneyCodes).refine(code=>code!==possessionCurrency),rate:z.number().finite().positive()});

export function parsePossessionRates(value:unknown):RateSnapshot {
 const rows=z.array(quote).parse(value);
 const date=rows[0]?.date;
 const rates:RateSnapshot['rates']={CNY:1,GBP:0,EUR:0,USD:0,HKD:0};
 if(rows.length!==otherCurrencies.length||rows.some(row=>row.date!==date))throw Error('汇率数据不完整。');
 for(const row of rows)rates[row.quote]=row.rate;
 if(otherCurrencies.some(code=>!rates[code]))throw Error('汇率数据不完整。');
 return {date,rates};
}

export function sumPossessionsInCny(
 entries:Iterable<readonly [(typeof moneyCodes)[number],{net:number;daily:number}]>, snapshot:RateSnapshot|null,
) {
 const totals={net:0,daily:0};
 for(const [code,amount] of entries){
  const rate=code===possessionCurrency?1:snapshot?.rates[code];
  if(!rate)return null;
  totals.net+=amount.net/rate;
  totals.daily+=amount.daily/rate;
 }
 return totals;
}
