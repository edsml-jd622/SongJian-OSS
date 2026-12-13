import { type Possession,type PossessionSummary } from './possessions.ts';

const dayMs=86_400_000;
const utc=(date:string)=>Date.parse(date+'T00:00:00Z');
export const daysBetween=(from:string,to:string)=>Math.round((utc(to)-utc(from))/dayMs);

export function addCalendarMonths(date:string,months:number) {
 const end=new Date(utc(date));
 const day=end.getUTCDate();
 end.setUTCDate(1);
 end.setUTCMonth(end.getUTCMonth()+months);
 const finalDay=new Date(end);
 finalDay.setUTCMonth(finalDay.getUTCMonth()+1,0);
 end.setUTCDate(Math.min(day,finalDay.getUTCDate()));
 return end.getUTCFullYear()>9999?'9999-12-31':end.toISOString().slice(0,10);
}

export function possessionDeadlines(item:Pick<PossessionSummary,'care'>) {
 const care=item.care;
 if(!care)return [];
 const afterOpening=care.openedOn&&care.openMonths?addCalendarMonths(care.openedOn,care.openMonths):undefined;
 const earlier=afterOpening&&(!care.expiresOn||afterOpening<care.expiresOn);
 return [
  {kind:'return',label:'退货截止',date:care.returnBy},
  {kind:'warranty',label:'保修到期',date:care.warrantyUntil},
  {kind:'expiry',label:earlier?'开封后到期':'保质期到期',date:earlier?afterOpening:care.expiresOn},
 ].flatMap(({date,...deadline})=>date?[{...deadline,date}]:[]);
}

export function possessionMonth(items:Possession[],month:string) {
 const totals=new Map<Possession['currency'],{purchases:number;expenses:number;sales:number}>();
 for(const item of items){
  const amount=totals.get(item.currency)??{purchases:0,expenses:0,sales:0};
  if(item.purchaseDate.startsWith(month))amount.purchases+=item.price;
  for(const event of item.events){
   if(!event.date.startsWith(month))continue;
   if(event.type==='expense')amount.expenses+=event.amount;
   if(event.type==='sale')amount.sales+=event.amount;
  }
  if(amount.purchases||amount.expenses||amount.sales)totals.set(item.currency,amount);
 }
 return {totals};
}
