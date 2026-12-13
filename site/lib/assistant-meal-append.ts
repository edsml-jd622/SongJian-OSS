import { compositionSchema, legacyEntries, type SavedComposition } from './meal-composition';
import { mealSchema } from './meal';
import { recordRevision } from './record';
import type { AssistantMealDraft } from './assistant-health-actions';

const labels = {早餐:['早餐','早饭'],午餐:['午餐','午饭'],晚餐:['晚餐','晚饭'],加餐:['加餐','夜宵','零食']};
export type AssistantAppendRow = {id:string;title:string;date:string;status:string;detail:string;published:number};
type Slot=NonNullable<AssistantMealDraft['title']>;

export async function assistantMealRows(db:D1Database,date:string,slot:Slot) {
 const rows=await db.prepare("SELECT id,title,date,status,detail,published FROM records WHERE kind='meal' AND date=? ORDER BY created_at,id").bind(date).all<AssistantAppendRow>();
 return rows.results.filter(row=>labels[slot].some(label=>row.title.includes(label)));
}

export async function assistantMealAppendTargets(db:D1Database,date:string,slot:Slot) {
 const matching=await assistantMealRows(db,date,slot);
 return Promise.all(matching.slice(0,20).map(async (row,index)=>{
  const detail=JSON.parse(row.detail);
  const entryNames=(detail.composition?.entries??[]).slice(0,4).map((entry:{food:{name:string}})=>entry.food.name).join('、');
  const summary=entryNames||String(detail.notes??'').slice(0,70);
  return {id:row.id,revision:await recordRevision(row),label:((matching.length>1?'第 '+(index+1)+' 条 · ':'')+row.title+(summary?' · '+summary.slice(0,100):'')).slice(0,260)};
 }));
}

export function appendBase(row:AssistantAppendRow) {
 const detail=JSON.parse(row.detail);
 if(detail.composition?.proposals)throw Error('请先在饮食页确认这餐已有的营养草稿，再修改这一餐。');
 const legacy=mealSchema.safeParse(detail.analysis);
 const entries=detail.composition?.entries??(legacy.success?legacyEntries(legacy.data).map((entry,index)=>({
  ...entry,id:row.id.slice(0,24)+(index+1).toString(16).padStart(12,'0'),
 })):[]);
 const parsed=compositionSchema.safeParse({version:1,entries,analysisImageIds:detail.composition?.analysisImageIds??[]});
 if(!parsed.success)throw Error('这条餐食需要先在饮食页检查后才能追加。');
 return {detail,composition:parsed.data as SavedComposition};
}
