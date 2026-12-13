import { serviceState, wakeService } from './task-notify';
import { z } from 'zod';
import { foodLabelResultSchema, foodLabelAiResultSchema } from './food-label';

export const labelId = z.string().uuid();
export const LABEL_TTL = 15*60*1000, LABEL_LEASE = 120000, LABEL_MAX_BYTES = 8*1024*1024;
type Store = {db:D1Database;bucket:R2Bucket};
type Job = {id:string;object_key:string|null;state:string;lease_token:string|null;lease_until:number|null;result:string|null;error:string|null;expires_at:number};
const json = (body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function cleanLabels({db,bucket}:Store,now=Date.now()) {
 const rows = await db.prepare("SELECT id,object_key,expires_at FROM food_label_jobs WHERE expires_at<=? OR (object_key IS NOT NULL AND state IN ('done','failed','cancelled')) LIMIT 20").bind(now).all<{id:string;object_key:string|null;expires_at:number}>();
 for(const row of rows.results){
  try{
   if(row.object_key) await bucket.delete(row.object_key);
   if(row.expires_at<=now) await db.prepare('DELETE FROM food_label_jobs WHERE id=? AND expires_at<=?').bind(row.id,now).run();
   else await db.prepare('UPDATE food_label_jobs SET object_key=NULL WHERE id=? AND object_key=?').bind(row.id,row.object_key).run();
  }catch{ /* Preserve the key/row so cleanup retries after storage recovers. */ }
 }
}
export async function createLabel(request:Request,store:Store,now=Date.now()) {
 const {db,bucket}=store, id=labelId.safeParse(request.headers.get('x-ocr-request-id'));
 if(!id.success)return json({error:'识别请求编号无效。'},400);
 await cleanLabels(store,now);
 const existing=await db.prepare('SELECT id FROM food_label_jobs WHERE id=?').bind(id.data).first();
 if(existing)return json({id:id.data},202);
 const status=await db.prepare("SELECT last_seen,ready,version FROM food_label_status WHERE id='local'").first<{last_seen:number;ready:number;version:number}>();
 const localReady=(await serviceState('ocr', !!status?.ready && status.version===1 && now-status.last_seen<=45000)).ready;
 if(!localReady && !await labelAiReady(store,now))return json({error:'本地识别与 AI 暂未就绪，可稍后重试或直接填写。'},503);
 if(request.headers.get('content-type')?.split(';')[0]!=='image/jpeg')return json({error:'照片格式转换失败，请重新选择。'},415);
 const reader=request.body?.getReader();if(!reader)return json({error:'没有收到照片。'},400);
 let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>LABEL_MAX_BYTES)return json({error:'转换后的照片须小于8 MB。'},413);chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const image=new Uint8Array(size);let offset=0;for(const chunk of chunks){image.set(chunk,offset);offset+=chunk.length;}
 if(size<4 || image[0]!==255 || image[1]!==216 || image[2]!==255)return json({error:'照片格式转换失败，请重新选择。'},400);
 const key=`food-labels/${id.data}.jpg`;
 const inserted=await db.prepare("INSERT OR IGNORE INTO food_label_jobs(id,object_key,state,created_at,expires_at) SELECT ?,?,'uploading',?,? WHERE (SELECT COUNT(*) FROM food_label_jobs WHERE state IN ('uploading','queued','processing','ai_queued','ai_processing') AND expires_at>?)<8").bind(id.data,key,now,now+LABEL_TTL,now).run();
 if(!inserted.meta.changes)return json({error:'识别请求较多，请稍后再试。'},429);
 try{
  await bucket.put(key,image,{httpMetadata:{contentType:'image/jpeg'}});
  const changed=await db.prepare("UPDATE food_label_jobs SET state=? WHERE id=? AND state='uploading'").bind(localReady?'queued':'ai_queued',id.data).run();
  if(!changed.meta.changes){await bucket.delete(key);return json({error:'识别已取消。'},409);}
 }catch{
  // Keep a terminal row if object deletion fails, so the next cleanup retries.
  await db.prepare("UPDATE food_label_jobs SET state='failed',error='照片传输失败，请重试。' WHERE id=?").bind(id.data).run();
  await cleanLabels(store,now).catch(()=>{});
  return json({error:'照片传输失败，请重试。'},503);
 }
 return json({id:id.data},202);
}
export async function labelStatus(id:string,store:Store,now=Date.now()) {
 // Revoke the local lease before falling back; a late OCR result cannot win.
 const stalled=await store.db.prepare("SELECT id FROM food_label_jobs WHERE id=? AND state IN ('queued','processing') AND created_at<=? AND expires_at>?").bind(id,now-45000,now).first();
 if(stalled)await queueLabelAi(store,id,now);
 await store.db.prepare("UPDATE food_label_jobs SET state='failed',error='AI 分析超时，原表单已保留。' WHERE id=? AND state='ai_processing' AND lease_until<=?").bind(id,now).run();
 await cleanLabels(store,now);
 const row=await store.db.prepare('SELECT state,result,error FROM food_label_jobs WHERE id=? AND expires_at>?').bind(id,now).first<{state:string;result:string|null;error:string|null}>();
 return row?json({state:row.state,result:row.result?JSON.parse(row.result):null,error:row.error}):json({error:'本次识别已结束或过期，请重新选择照片。'},404);
}
export async function cancelLabel(id:string,store:Store) {
 await store.db.prepare("UPDATE food_label_jobs SET state='cancelled',result=NULL,error=NULL,lease_token=NULL,lease_until=NULL WHERE id=?").bind(id).run();
 await cleanLabels(store);
 // Preserve the cancellation tombstone until expiry so retries cannot revive it.
 return json({ok:true});
}
export async function labelBridge(action:string,data:Record<string,unknown>,store:Store,now=Date.now()) {
 const {db,bucket}=store;
 await cleanLabels(store,now);
 if(action==='heartbeat'){
  if(data.version!==1)return json({error:'识别服务版本不兼容。'},400);
  await db.prepare("INSERT INTO food_label_status(id,last_seen,ready,version) VALUES('local',?,?,1) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,ready=excluded.ready,version=excluded.version").bind(now,Number(data.ready===true)).run();
  if(data.id!==undefined || data.leaseToken!==undefined){
   const ref=z.object({id:labelId,leaseToken:labelId}).safeParse(data);
   if(!ref.success)return json({error:'识别任务凭据无效。'},400);
   const changed=await db.prepare("UPDATE food_label_jobs SET lease_until=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?").bind(now+LABEL_LEASE,ref.data.id,ref.data.leaseToken,now,now).run();
   if(!changed.meta.changes)return json({error:'识别任务已取消或过期。'},409);
  }
  return json({ok:true});
 }
 if(action==='claim'){
  if(data.version!==1)return json({error:'识别服务版本不兼容。'},400);
  await db.prepare("UPDATE food_label_jobs SET state='failed',error='识别超时，请重新选择照片。' WHERE state='processing' AND lease_until<=? AND attempts>=2").bind(now).run();
  const lease=crypto.randomUUID();
  const row=await db.prepare("UPDATE food_label_jobs SET state='processing',lease_token=?,lease_until=?,attempts=attempts+1 WHERE id=(SELECT id FROM food_label_jobs WHERE (state='queued' OR (state='processing' AND lease_until<=?)) AND expires_at>? AND attempts<2 ORDER BY created_at LIMIT 1) RETURNING id,lease_token").bind(lease,now+LABEL_LEASE,now,now).first<{id:string;lease_token:string}>();
  return json({job:row?{id:row.id,leaseToken:row.lease_token}:null});
 }
 const ref=z.object({id:labelId,leaseToken:labelId}).safeParse(data);
 if(!ref.success)return json({error:'识别任务凭据无效。'},400);
 const row=await db.prepare('SELECT * FROM food_label_jobs WHERE id=?').bind(ref.data.id).first<Job>();
 if(!row || row.lease_token!==ref.data.leaseToken || row.expires_at<=now)return json({error:'识别任务不存在或已过期。'},409);
 if(action==='complete' && row.state==='done')return json({ok:true,duplicate:true});
 if(row.state!=='processing' || !row.lease_until || row.lease_until<=now)return json({error:'识别任务已取消或被重新领取。'},409);
 if(action==='image'){
  const image=row.object_key?await bucket.get(row.object_key):null;
  return image?new Response(image.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}}):json({error:'识别照片已清理。'},404);
 }
 if(action==='complete' || action==='fail'){
  const parsed=foodLabelResultSchema.safeParse(data.result);
  if(action==='complete' && !parsed.success)return json({error:'识别结果未通过校验。'},400);
  if(action==='fail'||(parsed.success&&!parsed.data.complete)){
   await queueLabelAi(store,row.id,now,row.lease_token);
   return json({ok:true});
  }
  const changed=await db.prepare("UPDATE food_label_jobs SET state=?,result=?,error=? WHERE id=? AND lease_token=? AND state='processing' AND lease_until>? AND expires_at>?").bind('done',JSON.stringify(parsed.data),null,row.id,row.lease_token,now,now).run();
  if(!changed.meta.changes)return json({error:'任务已改变，未写入结果。'},409);
  await cleanLabels(store,now).catch(()=>{});
  return json({ok:true});
 }
 return json({error:'没有此识别操作。'},404);
}

async function labelAiReady(store:Store,now:number){
 const status=await store.db.prepare("SELECT last_seen,ready,capabilities FROM bridge_status WHERE id='local'").first<{last_seen:number;ready:number;capabilities:string|null}>();
 let capabilities:Record<string,unknown>={};try{capabilities=JSON.parse(status?.capabilities||'{}');}catch{}
 const live=await serviceState('ai',!!status?.ready&&now-status.last_seen<90000,capabilities);
 return live.ready&&live.capabilities.foodLabelVersion===1;
}
async function queueLabelAi(store:Store,id:string,now:number,lease?:string){
 const ready=await labelAiReady(store,now);
 const changed=await store.db.prepare("UPDATE food_label_jobs SET state=?,result=NULL,error=?,attempts=0,lease_token=NULL,lease_until=NULL WHERE id=? AND state IN ('queued','processing') AND expires_at>? AND (? IS NULL OR lease_token=?)").bind(ready?'ai_queued':'failed',ready?null:'本地识别未完成，AI 暂未就绪，原表单已保留。',id,now,lease??null,lease??null).run();
 if(ready&&changed.meta.changes)await wakeService('ai').catch(()=>{});
 return changed.meta.changes;
}
// Called only through the existing authenticated AI bridge, with its per-space DB/R2.
export async function labelAiBridge(action:string,data:Record<string,unknown>,store:Store,now=Date.now()){
 if(!action.startsWith('label-'))return null;
 if(data.foodLabelVersion!==1)return json({error:'AI 食物识别版本不兼容。'},400);
 const {db,bucket}=store;
 await cleanLabels(store,now);
 if(action==='label-claim'){
  await db.prepare("UPDATE food_label_jobs SET state='failed',error='AI 分析超时，原表单已保留。' WHERE state='ai_processing' AND lease_until<=?").bind(now).run();
  const token=crypto.randomUUID();
  const row=await db.prepare("UPDATE food_label_jobs SET state='ai_processing',lease_token=?,lease_until=?,attempts=attempts+1 WHERE id=(SELECT id FROM food_label_jobs WHERE state='ai_queued' AND expires_at>? AND attempts=0 ORDER BY created_at LIMIT 1) RETURNING id,lease_token").bind(token,now+360000,now).first<{id:string;lease_token:string}>();
  return json({job:row?{id:row.id,leaseToken:row.lease_token}:null});
 }
 const ref=z.object({id:labelId,leaseToken:labelId}).safeParse(data);
 if(!ref.success)return json({error:'AI 识别任务凭据无效。'},400);
 const row=await db.prepare('SELECT * FROM food_label_jobs WHERE id=?').bind(ref.data.id).first<Job>();
 if(!row||row.lease_token!==ref.data.leaseToken||row.expires_at<=now)return json({error:'识别已取消或过期。'},409);
 if(action==='label-complete'&&row.state==='done')return json({ok:true,duplicate:true});
 if(row.state!=='ai_processing'||!row.lease_until||row.lease_until<=now)return json({error:'AI 识别租约无效。'},409);
 if(action==='label-heartbeat'){
  const changed=await db.prepare("UPDATE food_label_jobs SET lease_until=? WHERE id=? AND lease_token=? AND state='ai_processing' AND lease_until>? AND expires_at>?").bind(now+360000,row.id,row.lease_token,now,now).run();
  return changed.meta.changes?json({ok:true}):json({error:'任务已改变。'},409);
 }
 if(action==='label-image'){
  const image=row.object_key?await bucket.get(row.object_key):null;
  return image?new Response(image.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}}):json({error:'照片已清理。'},404);
 }
 if(action==='label-complete'||action==='label-fail'){
  const parsed=foodLabelAiResultSchema.safeParse(data.result);
  if(action==='label-complete'&&!parsed.success)return json({error:'AI 食物结果不完整或无效。'},400);
  const changed=await db.prepare("UPDATE food_label_jobs SET state=?,result=?,error=? WHERE id=? AND lease_token=? AND state='ai_processing' AND lease_until>? AND expires_at>?").bind(action==='label-complete'?'done':'failed',action==='label-complete'?JSON.stringify(parsed.data):null,action==='label-fail'?'AI 未能生成可用食物信息，请换一张照片或手动填写。':null,row.id,row.lease_token,now,now).run();
  if(!changed.meta.changes)return json({error:'任务已改变。'},409);
  await cleanLabels(store,now).catch(()=>{});
  return json({ok:true});
 }
 return json({error:'没有此 AI 识别操作。'},404);
}
