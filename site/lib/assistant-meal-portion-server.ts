import { relatedFoodName } from './assistant-food-names';
import { appendBase, assistantMealRows, type AssistantAppendRow } from './assistant-meal-append';
import { compositionSchema } from './meal-composition';
import { convertFoodQuantity } from './food-units';
import { recordRevision } from './record';
import type { MealPortionDraft, MealPortionRequest, mealPortionWrite, mealRemovalWrite, mealRemovalRequest } from './assistant-meal-portion';
import type { z } from 'zod';

const key=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const fail=(error:string,status:number)=>Response.json({error},{status,headers:{'Cache-Control':'private, no-store'}});

export async function draftMealPortion(db:D1Database,id:string,request:MealPortionRequest|NonNullable<ReturnType<typeof mealRemovalRequest>>,requireMatch=false) {
 const removing='remove' in request;
 if(!removing&&(request.amount<=0||request.amount>100000))return {answer:'请填写大于零且有效的食用量。'};
 const rows=await assistantMealRows(db,request.date,request.slot);
 const requested=key(request.food);
 const choices:MealPortionDraft['choices']=[];
 const possible:MealPortionDraft['choices']=[];
 const unavailable=new Set<string>();
 const names=new Set<string>();
 const units=new Set<string>();
 let needsReview=false;
 for(const [index,row] of rows.entries()){
  let entries;
  try {entries=appendBase(row).composition.entries;} catch {needsReview=true;continue;}
  let revision:string|undefined;
  for(const entry of entries){
   const name=entry.food.name;
   names.add(name);
   const saved=key(name);
   const matched=relatedFoodName(requested,saved);
   if(!matched&&(removing||requested.length<2||!saved.endsWith(requested)))continue;
   const basisUnit=entry.food.basis.unit;
   const quantity=removing?entry.quantity:convertFoodQuantity(entry.food,request.amount,request.unit,basisUnit);
   if(!removing&&(!Number.isFinite(quantity)||quantity<=0||quantity>100000)){
    if(!matched)continue;
    units.add(basisUnit);
    unavailable.add('「'+name+'」');
    continue;
   }
   revision??=await recordRevision(row);
   (matched?choices:possible).push({mealId:row.id,entryId:entry.id,revision,label:rows.length>1?'第 '+(index+1)+' 条 · '+row.title:row.title,
    food:name,before:entry.quantity,after:quantity,basisUnit});
  }
 }
 const context=request.date+' 的'+request.slot;
 const conversionNote=!removing&&unavailable.size
  ? ' '+[...unavailable].slice(0,5).join('、')+'缺少「'+request.unit+'」的换算或换算后的数量超出范围。'
  : '';
 if(removing){
  if(!choices.length)return {answer:context+'没有找到可移除的「'+request.food+'」。'+(names.size?'已记录'+[...names].slice(0,6).join('、')+'。':'')+(needsReview?'请先在饮食页核对已有草稿。':'')};
  const mealPortionDraft:MealPortionDraft={id,date:request.date,slot:request.slot,remove:true,choices};
  return {mealPortionDraft,answer:choices.length>1?'有多项匹配，请选择一项，再确认移除。':'请核对要从这餐移除的食物。'};
 }
 const suggest=!choices.length&&!units.size&&!needsReview&&possible.length>0;
 if(suggest)choices.push(...possible);
 if(!choices.length){
  if(units.size)return {answer:'请使用原记录的单位（'+[...units].join('、')+'）给出份量。'+conversionNote};
  if(requireMatch)return null;
  if(needsReview)return {answer:'这餐有待确认的营养草稿。请先确认已有草稿，再调整份量。'};
  if(!names.size)return {answer:context+'还没有可调整份量的食物条目。'};
  const sample=[...names].slice(0,6).map(name=>'「'+name+'」').join('、');
  return {answer:'在 '+context+'里没有找到和「'+request.food+'」对应的食物。这餐已记录'+sample+(names.size>6?'等食物':'')+'。你想调整哪一项？'};
 }
 const mealPortionDraft:MealPortionDraft={id,date:request.date,slot:request.slot,amount:request.amount,unit:request.unit,choices:choices.slice(0,30)};
 if(suggest&&choices.length===1){
  mealPortionDraft.suggested=true;
  return {mealPortionDraft,answer:context+'里，你说的「'+request.food+'」是「'+choices[0].food+'」吗？'};
 }
 const answer=choices.length>1?'在'+request.slot+'里找到了多项相关食物，请选择要改的那一项。':'在'+request.slot+'里找到了「'+choices[0].food+'」。请核对份量后确认。';
 return {mealPortionDraft,answer:answer+conversionNote};
}

const readMeal=(db:D1Database,id:string)=>db.prepare("SELECT id,title,date,status,detail,published,image_id,created_at FROM records WHERE id=? AND kind='meal'").bind(id)
 .first<AssistantAppendRow & {image_id:string|null;created_at:string}>();
const readReceipt=(db:D1Database,id:string)=>db.prepare('SELECT * FROM assistant_meal_portion_receipts WHERE id=?').bind(id)
 .first<{meal_id:string;request_key:string;before_detail:string;after_revision:string;image_id:string|null;record_created:string;undone:number}>();
const mealGuard="id=? AND kind='meal' AND date=? AND title=? AND status=? AND detail=? AND published=? AND image_id IS ? AND created_at=? AND NOT EXISTS(SELECT 1 FROM analysis_jobs WHERE id=records.id AND state IN ('queued','processing'))";
const guardValues=(row:NonNullable<Awaited<ReturnType<typeof readMeal>>>)=>[row.id,row.date,row.title,row.status,row.detail,row.published,row.image_id,row.created_at];
const savedReceipt=(date:string,undone:number)=>Response.json({ok:true,date,duplicate:true,undo:!undone,restored:!!undone});

export async function undoMealPortion(db:D1Database,id:string,mealId:string){
 const receipt=await readReceipt(db,id);
 if(!receipt||receipt.meal_id!==mealId)return fail('找不到这次餐食修改。',404);
 if(receipt.undone)return savedReceipt('',1);
 const row=await readMeal(db,mealId);
 if(row&&row.image_id===receipt.image_id&&row.created_at===receipt.record_created&&await recordRevision(row)===receipt.after_revision){
  await db.batch([
   db.prepare('UPDATE records SET detail=? WHERE '+mealGuard+' AND EXISTS(SELECT 1 FROM assistant_meal_portion_receipts WHERE id=? AND undone=0)')
    .bind(receipt.before_detail,...guardValues(row),id),
   db.prepare("UPDATE assistant_meal_portion_receipts SET undone=1,before_detail='' WHERE id=? AND changes()=1").bind(id),
  ]);
 }
 return (await readReceipt(db,id))?.undone?Response.json({ok:true,restored:true,undo:false}):fail('这餐已更新或仍在分析，无法撤回这次修改。',409);
}

export async function saveMealPortion(db:D1Database,input:z.infer<typeof mealPortionWrite>|z.infer<typeof mealRemovalWrite>) {
 const row=await readMeal(db,input.mealId);
 if(!row)return fail('原餐食已删除，请重新选择。',404);
 const detail=JSON.parse(row.detail);
 const previous=Array.isArray(detail.assistantMealPortionReceipts)?detail.assistantMealPortionReceipts:[];
 const removing=input.action==='meal-remove-entry';
 const receipt=removing?[input.id,input.entryId,'remove'].join(':'):[input.id,input.entryId,input.amount,input.unit].join(':');
 const replay=async()=>{
  const stored=await readReceipt(db,input.id);
  if(!stored)return null;
  return stored.meal_id===row.id&&stored.request_key===receipt?savedReceipt(row.date,stored.undone):fail('这张草稿已用于其他修改。',409);
 };
 const prior=await replay();
 if(prior)return prior;
 if(previous.includes(receipt))return Response.json({ok:true,date:row.date,duplicate:true});
 if(await recordRevision(row)!==input.revision)return fail('这餐已更新，请让奥莉重新生成餐食草稿。',409);
 let base;
 try{base=appendBase(row);}catch(cause){return fail(cause instanceof Error?cause.message:'无法读取这餐。',409);}
 const entry=base.composition.entries.find(item=>item.id===input.entryId);
 if(!entry)return fail('找不到这项食物，请重新选择。',409);
 const quantity=removing?entry.quantity:convertFoodQuantity(entry.food,input.amount,input.unit,entry.food.basis.unit);
 if(!Number.isFinite(quantity)||quantity<=0||quantity>100000)return fail('用量超出上限，或单位缺少换算。',400);
 const changed=compositionSchema.safeParse({...base.composition,entries:removing?base.composition.entries.filter(item=>item.id!==entry.id):base.composition.entries.map(item=>item.id===entry.id?{...item,quantity}:item)});
 if(!changed.success)return fail('新份量使本餐营养超过上限。',400);
 const withoutEntry=(map:Record<string,unknown>)=>Object.fromEntries(Object.entries(map).filter(([id])=>id!==entry.id));
 const composition={...detail.composition,...changed.data};
 if(removing&&composition.entryReasons)composition.entryReasons=withoutEntry(composition.entryReasons);
 const manualIds=Array.isArray(detail.mealManualEntryIds)?detail.mealManualEntryIds:[];
 const next={...detail,analysis:undefined,composition,
  ...(removing&&detail.sharedFoodRefs?{sharedFoodRefs:withoutEntry(detail.sharedFoodRefs)}:{}),
  mealManualEntryIds:removing?manualIds.filter((id:string)=>id!==entry.id):[...new Set([...manualIds,entry.id])],
  assistantMealPortionReceipts:[...previous,receipt].slice(-64)};
 const serialized=JSON.stringify(next);
 const after=await recordRevision({...row,detail:serialized});
 const [written]=await db.batch([
  db.prepare('UPDATE records SET detail=? WHERE '+mealGuard+' AND NOT EXISTS(SELECT 1 FROM assistant_meal_portion_receipts WHERE id=?)')
   .bind(serialized,...guardValues(row),input.id),
  db.prepare('INSERT INTO assistant_meal_portion_receipts(id,meal_id,request_key,before_detail,after_revision,image_id,record_created) SELECT ?,?,?,?,?,?,? WHERE changes()=1')
   .bind(input.id,row.id,receipt,row.detail,after,row.image_id,row.created_at),
 ]);
 if(written.meta.changes)return Response.json({ok:true,date:row.date,undo:true});
 const concurrent=await replay();
 if(concurrent)return concurrent;
 return fail('这餐已更新或仍在分析，请稍后重新查询。',409);
}
