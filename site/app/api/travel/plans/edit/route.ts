import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { planDatabase, planError, getTravelPlan, planJson } from '@/lib/travel-plan-data';
import { activeTravelDraft, reviseTravelDraft, type StoredTravelDraft } from '@/lib/travel-draft-data';
import { applyPlanChanges, planId, planStop, readPlanProposal, travelPlan, type PlanDay } from '@/lib/travel-plan';
import { transitBatchSize } from '@/lib/travel-transit';
import { commitTravelEdit, getTravelReceipt, travelCommitReview } from '@/lib/assistant-travel-commit';
import { travelIdentity } from '@/lib/travel-calendar-identity';
import { reviewTravelEdit, savedTravelEditSources } from '@/lib/travel-edit-review';

export const dynamic = 'force-dynamic';
const base = z.object({
 tripId:planId,revision:z.number().int().nonnegative(),writeId:planId,draft:z.literal(true).optional(),
});
const transit = planStop.shape.transit.unwrap().refine(value=>!!value.start&&!!value.end);
const adoption = z.object({stopId:planId,transit});
const command=z.union([
 base.extend({dayId:planId,changes:z.array(z.unknown()).min(1).max(8),
  sync:z.array(z.number().int().min(0).max(7)).max(8).refine(items=>new Set(items).size===items.length).optional(),
  review:z.literal(true).optional(),expected:z.string().regex(/^[a-f0-9]{64}$/).optional(),
 }).strict().refine(value=>(!value.review||!value.expected)&&(!value.sync||(!value.draft&&!!value.expected&&!value.review))),
 base.extend({dayId:planId,adoption:adoption.strict()}).strict(),
 base.extend({adoptions:z.array(adoption.extend({dayId:planId}).strict()).min(1).max(transitBatchSize)
  .refine(rows=>new Set(rows.map(row=>row.stopId)).size===rows.length),
 }).strict(),
]);

function adopt(day:PlanDay|undefined, {stopId,transit:selected}:z.infer<typeof adoption>) {
 const stop=day?.stops.find(row=>row.id===stopId);
 if(!day||!stop||stop.kind!=='transport'||stop.flight||stop.locked||selected.date!==day.date)return null;
 const address=(selected.from+' → '+selected.to).slice(0,240);
 const next=planStop.parse({...stop,start:selected.start,end:selected.end,address,transit:selected,
  ...(address!==stop.address?{mapUrl:'',point:null}:{}),
 });
 return {...day,stops:day.stops.map(row=>row.id===stopId?next:row)};
}

export async function POST(request: Request) {
 const db=await planDatabase(request,true);
 if(db instanceof Response)return db;
 const parsed=command.safeParse(await smallBody(request,220000).catch(()=>null));
 if(!parsed.success)return planError('行程修改无效。',400);
 const data=parsed.data;
 const {tripId,revision,writeId}=data;
 const preview='changes' in data && data.review;
 const sync='sync' in data ? data.sync??[] : [];
 const confirmed='changes' in data && !data.draft && !!data.expected;
 const requestKey=confirmed&&'changes' in data?JSON.stringify([data.expected,[...sync].sort((a,b)=>a-b)]):'';
 if(confirmed){
  const prior=await getTravelReceipt(db,writeId);
  if(prior)return prior.undone_at===null&&prior.trip_id===tripId&&prior.request_key===requestKey
   ?planJson({revision:prior.revision,synced:JSON.parse(prior.calendar).length})
   :planError('这次修改已经处理，请重新打开原行程。',409);
 }
 const receipt=()=>db.prepare('SELECT revision FROM travel_plans WHERE id=? AND write_id=?').bind(tripId,writeId).first<{revision:number}>();
 let stored:StoredTravelDraft|null=null;
 if(data.draft){
  stored=await activeTravelDraft(db,tripId);
  if(!stored)return planError('行程草稿已过期或已正式保存，请重新打开。',409);
  if(!preview&&stored.value.writeId===writeId)return planJson({revision:stored.value.revision});
 }else if(!preview){
  const previous=await receipt();
  if(previous)return planJson(previous);
 }
 const saved=stored?{...stored.value.plan,revision:stored.value.revision}:await getTravelPlan(db,tripId);
 if(!saved||saved.revision!==revision)return planError('行程已经更新，请重新打开后再修改。',409);

 let plan;
 let inspected:Awaited<ReturnType<typeof travelCommitReview>>|undefined;
 let originalDay:PlanDay|undefined;
 try{
  const days=new Map(saved.days.map(day=>[day.id,day]));
  if('changes' in data){
   const day=days.get(data.dayId);
   if(!day)return planError('行程日期已改变，请重新打开。',409);
   const proposal=readPlanProposal(JSON.stringify({summary:'奥莉修改草稿',changes:data.changes}),day);
   const newIds=await Promise.all(proposal.changes.filter(change=>change.action==='add').map((_,index)=>travelIdentity('assistant/travel-stop',writeId,String(index))));
   const revised = applyPlanChanges(day,proposal.changes,newIds);
   if (data.review || data.expected) {
    originalDay=day;
    inspected=!data.draft?await travelCommitReview(db,{...saved,id:tripId},day,revised,proposal.changes,newIds):undefined;
    const review=inspected?.view??await reviewTravelEdit(db,day,revised,proposal.changes);
    if (data.review) return planJson(review);
    if (data.expected !== review.signature) return planError('日程冲突有变化，请重新核对后再确认。',409);
   }
   const publicSources = data.expected ? await savedTravelEditSources(db, { tripId, dayId: day.id, revision, draft: data.draft }, writeId, day, proposal.changes) : undefined;
   days.set(day.id, publicSources ? { ...revised, publicSources } : revised);
  }else{
   const selected='adoptions' in data?data.adoptions:[{...data.adoption,dayId:data.dayId}];
   for(const item of selected){
    const day=adopt(days.get(item.dayId),item);
    if(!day)return planError('所选交通含已锁定、日期已改变或不适用的安排，请重新打开行程。',409);
    days.set(day.id,day);
   }
  }
  plan=travelPlan.parse({...saved,days:[...days.values()]});
 }catch(cause){
  const error=cause instanceof Error&&cause.message.startsWith('修改标题时')?cause.message
   :'请核对草稿中的变化，已锁定的安排不能由奥莉修改。';
  return planError(error,409);
 }
 if(stored)return reviseTravelDraft(db,stored,plan,writeId);
 const payload=JSON.stringify(plan);
 if(new TextEncoder().encode(payload).length>210000)return planError('这份行程内容过长，请缩短备注。',400);
 if(confirmed&&inspected&&originalDay){
  try{
   const result=await commitTravelEdit(db,{...saved,id:tripId},payload,originalDay,inspected,sync,writeId,requestKey);
   return result?planJson(result):planError('行程或日程已变化，请重新核对后再确认。',409);
  }catch{
   return planError('暂时无法确认提交结果，请在任务记录核对后重试。',503);
  }
 }
 await db.prepare('UPDATE travel_plans SET payload=?,revision=revision+1,write_id=?,updated_at=? WHERE id=? AND revision=? AND write_id<>?')
  .bind(payload,writeId,new Date().toISOString(),tripId,revision,writeId).run();
 const applied=await receipt();
 return applied?planJson(applied):planError('行程已经更新，请重新打开后再修改。',409);
}
