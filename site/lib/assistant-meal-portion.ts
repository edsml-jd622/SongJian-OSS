import { z } from 'zod';
import { mealNames, shiftMealDate } from './meal-diary';

const slotNames = {早餐:'早餐',早饭:'早餐',午餐:'午餐',午饭:'午餐',晚餐:'晚餐',晚饭:'晚餐',加餐:'加餐',夜宵:'加餐'} as const;
const lead = /^(?:(?:奥莉|请|麻烦|帮我|替我|能不能|可以|能|想|把|将)[\s，,：:]*)+/;
const command = /^(?:(\d{4}-\d{2}-\d{2}|今天|今日|昨天|昨日|前天)\s*的?)?\s*(早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵)(?:记录)?(?:里面的|中的|里的|里|的)?\s*(.{1,100}?)\s*(?:的?(?:食用量|份量|分量|数量|重量|用量))?\s*(?:调整成|调整为|调整到|改成|改为|改到|调到|设为|设置为|改)(\d+(?:\.\d+)?)\s*([\p{L}()（）· ]{1,20})$/u;

export function mealPortionRequest(question:string,today:string) {
 const value=question.normalize('NFKC').trim().replace(lead,'')
  .replace(/(?:可以吗|行吗|好吗|吗|吧|么)?[?？！!。]*$/,'').replace(/\s+/g,'');
 const match=command.exec(value);
 if(!match||/怎么|如何|不要|不用|先别|删除|加上|增加到|卖|支出/.test(value))return null;
 const [,day,label,food,number,rawUnit]=match;
 if(day&&/^\d/.test(day)&&!z.string().date().safeParse(day).success)return null;
 const date=day&&z.string().date().safeParse(day).success ? day : shiftMealDate(today,/昨天|昨日/.test(day??'')?-1:day==='前天'?-2:0);
 return {date,slot:slotNames[label as keyof typeof slotNames],food:food.replace(/^["“「《]|["”」》]$/g,''),amount:Number(number),unit:rawUnit.trim()};
}

export function mealRemovalRequest(question:string,today:string){
 const value=question.normalize('NFKC').trim().replace(/[。！!]+$/,'').replace(/\s+/g,'');
 if(/不要|不想|先别|取消|所有|全部|整餐|如果|怎么|如何|[?？吗]|然后|并且/.test(value))return null;
 const cleaned=value.replace(/^(?:奥莉[，,]?|请|麻烦|帮我|替我)*/,'');
 const verb='(?:去掉|移除|删掉|删除|拿掉|减掉)';
 const target='(\\d{4}-\\d{2}-\\d{2}|今天|今日|昨天|昨日|前天)?的?(早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵)(?:记录)?(?:里面|里|中)?(?:的)?';
 const prefix=new RegExp('^(?:从)?'+target+verb+'(.{1,100})$');
 const suffix=new RegExp('^(?:把|将)?'+target+'(.{1,100}?)'+verb+'$');
 const first=new RegExp('^'+verb+target+'(.{1,100})$');
 const match=prefix.exec(cleaned)??suffix.exec(cleaned)??first.exec(cleaned);
 if(!match)return null;
 const [,day,label,raw]=match;
 const food=raw.replace(/^(?:那份|那项|那条)|^[「“]|[」”]$/g,'');
 if(!food||/别|不要|不用|以及|、|[，,]|里的全部/.test(food))return null;
 if(day&&/^\d/.test(day)&&!z.string().date().safeParse(day).success)return null;
 const date=day&&/^\d/.test(day)?day:shiftMealDate(today,/昨天|昨日/.test(day??'')?-1:day==='前天'?-2:0);
 return {remove:true as const,date,slot:slotNames[label as keyof typeof slotNames],food};
}

export function mealPortionClarification(answer:string) {
 const match=/^在 (\d{4}-\d{2}-\d{2}) 的(早餐|午餐|晚餐|加餐)里没有找到和「[\s\S]+」对应的食物。这餐已记录[\s\S]+。你想调整哪一项？$/u.exec(answer);
 if(!match||!z.string().date().safeParse(match[1]).success)return null;
 return {date:match[1],slot:match[2]};
}

export function mealPortionFollowupRequest(question:string,previous?:{question:string;answer:string}):MealPortionRequest|null {
 if(!previous)return null;
 const asked=mealPortionClarification(previous.answer);
 if(!asked)return null;
 const pending=mealPortionRequest(previous.question,asked.date);
 if(!pending||pending.slot!==asked.slot)return null;
 const food=question.normalize('NFKC').trim().replace(/^(?:那就|我选|就选|选|是)\s*/,'')
  .replace(/[。！!]+$/,'').trim().replace(/^["“「《]|["”」》]$/g,'').trim();
 if(!food||food.length>100||/[?？。\r\n]/u.test(food))return null;
 return {...pending,date:asked.date,food};
}

export const mealPortionWrite=z.object({
 action:z.literal('meal-quantity'),
 id:z.string().uuid(),
 mealId:z.string().uuid(),
 entryId:z.string().uuid(),
 revision:z.string().regex(/^[a-f0-9]{64}$/),
 amount:z.number().finite().positive().max(100000),
 unit:z.string().trim().min(1).max(20),
}).strict();

export const mealRemovalWrite=mealPortionWrite.omit({amount:true,unit:true}).extend({action:z.literal('meal-remove-entry')}).strict();

export type MealPortionRequest=NonNullable<ReturnType<typeof mealPortionRequest>>;
export type MealPortionDraft={
 suggested?:boolean;
 id:string;date:string;slot:typeof mealNames[number];
 choices:{mealId:string;entryId:string;revision:string;label:string;food:string;before:number;after:number;basisUnit:string}[];
} & ({remove:true}|{remove?:false;amount:number;unit:string});
