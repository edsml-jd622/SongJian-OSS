import {z} from 'zod';
const weight=z.number().min(0.001).max(100000);
const name=z.string().trim().min(1).max(60);
export const preparation=z.object({
 main:z.string().trim().min(1).max(100), grams:weight, method:z.string().trim().max(600),
 rows:z.array(z.object({name,amount:weight,unit:name.max(12)}).strict()).min(1).max(30)
}).strict();
export type Preparation=z.infer<typeof preparation>;
export function scale(p:Preparation,grams:number){
 if(!weight.safeParse(grams).success)return [];
 return p.rows.map(row=>({...row,display:String(Number((row.amount*grams/p.grams).toPrecision(5)))}));
}
export function asksPreparation(q:string){
 return /怎么腌|如何腌|怎么调配|怎么做|配方|腌料|腌制比例/.test(q)&&!/(记入|记录|加到|修改|删除|保存|新建|添加)/.test(q);
}
export function answerPreparation(q:string,foods:{name:string;preparations?:Preparation[]}[]){
 const matches=foods.filter(f=>f.preparations?.length&&q.includes(f.name));
 const candidates=matches.length?matches.filter(f=>!matches.some(m=>m.name!==f.name&&m.name.includes(f.name))):
 foods.filter(f=>f.preparations?.length&&q.includes(f.preparations[0].main));
 if(!candidates.length)return;
 if(candidates.length>1)return '找到多个配方，请指定食物名称。'+candidates.map(f=>f.name).join('、');
 const f=candidates[0],p=f.preparations![0];
 const weights=[...q.normalize('NFKC').matchAll(/(-?\d+(?:\.\d+)?)\s*(公斤|千克|kg|克|g|斤)/gi)];
 if(weights.length>1)return '请只提供主料的重量。';
 if(!weights.length&&/斤|公斤|千克|克|\d/.test(q))return '请用数字和克数告诉我主料重量。';
 const grams=weights.length?Number(weights[0][1])*(weights[0][2]==='斤'?500:/公斤|千克|kg/i.test(weights[0][2])?1000:1):p.grams;
 const rows=scale(p,grams);
 return rows.length?[f.name+' · '+p.main+' '+grams+' g',...rows.map(r=>r.name+' '+r.display+' '+r.unit),p.method].filter(Boolean).join('\n'):'请核对主料重量（0.001–100000 克）。';
}
