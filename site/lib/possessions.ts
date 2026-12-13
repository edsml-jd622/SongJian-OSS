import { z } from 'zod';

export const moneyCodes=['CNY','GBP','EUR','USD','HKD'] as const;
export const possessionId=z.string().uuid();
export const possessionDate=z.string().refine(value=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;
},'日期无效');
const amount=z.number().int().min(0).max(10000000000);
const eventFields={id:possessionId,date:possessionDate,note:z.string().trim().max(300).default('')};
export const possessionEvent=z.discriminatedUnion('type',[
 z.object({...eventFields,type:z.literal('use'),count:z.number().int().min(1).max(10000)}),
 z.object({...eventFields,type:z.literal('expense'),amount:amount.min(1)}),
 z.object({...eventFields,type:z.literal('retire')}),
 z.object({...eventFields,type:z.literal('sale'),amount}),
]);
export const possessionCare=z.object({
 seller:z.string().trim().max(120).optional(),
 returnBy:possessionDate.optional(),
 warrantyUntil:possessionDate.optional(),
 expiresOn:possessionDate.optional(),
 openedOn:possessionDate.optional(),
 openMonths:z.number().int().min(1).max(120).optional(),
 proof:possessionId.optional(),
});
export const attachmentKinds=['凭证','说明书','其他'] as const;
export const attachmentMimeTypes=['application/pdf','image/jpeg','image/png','image/webp'] as const;
export const attachmentCountLimit=20;
export const attachmentByteLimit=10*1024*1024;
export const attachmentNameLimit=180;
export const possessionAttachmentName=z.string().trim().min(1).max(attachmentNameLimit).refine(value=>!/[\x00-\x1f\x7f/\\]/u.test(value));
const possessionAttachment=z.object({
 id:possessionId,name:possessionAttachmentName,
 kind:z.enum(attachmentKinds),mime:z.enum(attachmentMimeTypes),size:z.number().int().min(1).max(attachmentByteLimit),
});
export type PossessionAttachment=z.infer<typeof possessionAttachment>;

const attachmentExtensions:Record<PossessionAttachment['mime'],readonly [string,...string[]]>={
 'application/pdf':['.pdf'],'image/jpeg':['.jpg','.jpeg'],'image/png':['.png'],'image/webp':['.webp'],
};

export function attachmentNameParts(name:string,mime:PossessionAttachment['mime']){
 const match=/^(.*)(\.[a-z][a-z0-9]{0,11})$/i.exec(name.trim());
 const extensions=attachmentExtensions[mime];
 const extension=match&&extensions.includes(match[2].toLowerCase())?match[2]:extensions[0];
 const stem=(match?.[1]??name).trim().slice(0,attachmentNameLimit-extension.length).trimEnd()||'附件';
 return {stem,extension};
}

export function attachmentFilename(name:string,mime:PossessionAttachment['mime']){
 const {stem,extension}=attachmentNameParts(name,mime);
 return stem+extension;
}
export const possessionFields=z.object({
 name:z.string().trim().min(1).max(120),purchaseDate:possessionDate,price:amount,currency:z.enum(moneyCodes),
 category:z.string().trim().max(60).default(''),notes:z.string().trim().max(3000).default(''),
 cover:possessionId.nullable().default(null),
 pinned:z.boolean().optional(),trackingSince:possessionDate.optional(),care:possessionCare.optional(),
 attachments:z.array(possessionAttachment).max(attachmentCountLimit).optional(),
});
export const possessionInput=possessionFields.extend({events:z.array(possessionEvent).max(2000).default([])});
export type PossessionInput=z.infer<typeof possessionInput>;
export type PossessionFields=z.infer<typeof possessionFields>;
export type PossessionEvent=z.infer<typeof possessionEvent>;
export type Possession=PossessionInput & {id:string;revision:number};
export type PossessionSummary=Omit<PossessionFields,'notes'|'care'|'attachments'> & {
 care?:Omit<NonNullable<PossessionFields['care']>,'proof'>;lastUsed?:string;id:string;revision:number;status:'active'|'retired'|'sold';endDate:string|null;net:number;fees:number;sale:number;uses:number;useDays:number;
};
export const statusText={active:'使用中',retired:'已退役',sold:'已卖出'} as const;
export const eventText={use:'使用',expense:'费用',retire:'退役',sale:'卖出'} as const;
export type PossessionAction=Exclude<PossessionEvent['type'],'use'>;
export function possessionEventChoices(status:PossessionSummary['status']):PossessionAction[]{
 return (['expense','retire','sale'] as const).filter(action=>action==='retire'?status==='active':action==='sale'?status!=='sold':true);
}

export function validateTimeline(item:PossessionInput) {
 const cutoff=new Date(Date.now()+86400000).toISOString().slice(0,10);
 if(item.attachments&&new Set(item.attachments.map(file=>file.id)).size!==item.attachments.length)return '附件不能重复。';
 if(item.care?.openMonths&&!item.care.openedOn)return '请填写开封日期，以计算开封后期限。';
 if(item.care?.openedOn&&item.care.openedOn>cutoff)return '开封日期不能在未来。';
 if(item.trackingSince&&item.trackingSince>cutoff)return '使用追踪日期不能在未来。';
 if(item.purchaseDate>cutoff || item.events.some(event=>event.date>cutoff))return '购买或事件日期不能在未来。';
 const retire=item.events.filter(event=>event.type==='retire');
 const sale=item.events.filter(event=>event.type==='sale');
 if(retire.length>1||sale.length>1)return '一件物品只能退役或卖出一次。';
 if(retire[0]&&sale[0]&&retire[0].date>sale[0].date)return '退役日期不能晚于卖出日期。';
 const last=retire[0]?.date??sale[0]?.date;
 const ids=new Set<string>();
 for(const event of item.events){
  if(ids.has(event.id))return '同一事件不能重复记录。';
  ids.add(event.id);
  if(event.date<item.purchaseDate)return '事件日期不能早于购买日期。';
  if(event.type==='use'&&last&&event.date>last)return '使用记录不能晚于退役或卖出日期。';
 }
 return '';
}

export function summarizePossession(item:PossessionInput,id:string,revision:number):PossessionSummary {
 const {events,notes,care,attachments,...fields}=item;
 const {proof,...dates}=care??{};
 const retired=events.find(event=>event.type==='retire');
 const sold=events.find(event=>event.type==='sale');
 const fees=events.reduce((total,event)=>total+(event.type==='expense'?event.amount:0),0);
 const sale=sold?.amount??0;
 const use=events.filter(event=>event.type==='use');
 const lastUsed=use.reduce((latest,event)=>event.date>latest?event.date:latest,'');
 return {...fields,care:care?dates:undefined,lastUsed:lastUsed||undefined,id,revision,status:sold?'sold':retired?'retired':'active',endDate:retired?.date??sold?.date??null,
  net:item.price+fees-sale,fees,sale,uses:use.reduce((n,event)=>n+event.count,0),useDays:new Set(use.map(event=>event.date)).size};
}

export function possessionCosts(item:PossessionSummary,today:string) {
 const end=item.endDate&&item.endDate<today?item.endDate:today;
 const days=Math.max(1,Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(item.purchaseDate+'T00:00:00Z'))/86400000)+1);
 return {days,daily:item.net/days,perUse:item.uses?item.net/item.uses:null};
}

export function minorUnits(value:string) {
 const raw=value.trim();
 if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw))return null;
 const [whole,fraction='']=raw.split('.');
 const result=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 return result<=10000000000?result:null;
}

export const decimalMoney=(cents:number)=>(cents/100).toFixed(2);
export function displayMoney(cents:number,currency:PossessionFields['currency']) {
 return new Intl.NumberFormat('zh-CN',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2}).format(cents/100);
}
