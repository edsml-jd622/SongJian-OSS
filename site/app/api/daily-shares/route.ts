import {env} from '@/lib/space-env';
import {authorize} from '@/lib/owner';
import {smallBody} from '@/lib/bridge';
import {shareCandidates,shareCreate,shareId,shareHash,newShareId} from '@/lib/daily-share';
import {trainingDate} from '@/lib/training';
import {dailyShareRecords,previewDailyShare,shareJson,shareUrl} from '@/lib/daily-share-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const denied=await authorize(request);if(denied)return denied;
 const date=new URL(request.url).searchParams.get('date');
 if(date!==null){
  if(!trainingDate.safeParse(date).success)return shareJson({error:'日期无效。'},400);
  try{return shareJson({candidates:shareCandidates(await dailyShareRecords(date),date)});}catch{return shareJson({error:'分享记录暂未就绪，请稍后重试。'},503);}
 }
 try{
  const after=new URL(request.url).searchParams.get('after');
  if(after&&!shareId.safeParse(after).success)return shareJson({error:'分享分页参数无效。'},400);
  const cursor=after?await env.DB!.prepare('SELECT created_at FROM daily_shares WHERE id=?').bind(after).first<{created_at:string}>():null;
  if(after&&!cursor)return shareJson({error:'分享分页已变化，请刷新列表。'},400);
  const sql=`SELECT id,json_extract(snapshot,'$.date') AS date,json_array_length(snapshot,'$.meals') AS meals,json_array_length(snapshot,'$.workouts') AS workouts,created_at AS createdAt,expires_at AS expiresAt,revoked_at AS revokedAt FROM daily_shares ${cursor?'WHERE created_at<? OR (created_at=? AND id<?)':''} ORDER BY created_at DESC,id DESC LIMIT 51`;
  const query=env.DB!.prepare(sql),rows=await (cursor?query.bind(cursor.created_at,cursor.created_at,after):query).all<{id:string;date:string;meals:number;workouts:number;createdAt:string;expiresAt:string|null;revokedAt:string|null}>();
  const page=rows.results.slice(0,50);
  return shareJson({shares:page.map(row=>({...row,url:shareUrl(row.id)})),next:rows.results.length>50?page.at(-1)!.id:null});
 }catch{return shareJson({error:'分享管理暂未就绪，请稍后重试。'},503);}
}
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 const input=shareCreate.safeParse(await smallBody(request).catch(()=>null));
 if(!input.success)return shareJson({error:'分享参数无效，请重新预览。'},400);
 const {expected,requestId,expiresDays,...selection}=input.data;
 const requestHash=await shareHash({...selection,recordIds:[...selection.recordIds].sort(),expected,expiresDays});
 try{
  // A retry after a lost response returns the same link and never reactivates it.
  const prior=await env.DB!.prepare('SELECT id,request_hash,expires_at,revoked_at FROM daily_shares WHERE request_id=?').bind(requestId).first<{id:string;request_hash:string;expires_at:string|null;revoked_at:string|null}>();
  if(prior){if(prior.request_hash!==requestHash||prior.revoked_at||(prior.expires_at&&prior.expires_at<=new Date().toISOString()))return shareJson({error:'这次分享已改变、撤销或过期，请重新预览创建。'},409);return shareJson({id:prior.id,url:shareUrl(prior.id),expiresAt:prior.expires_at});}
  let preview;try{preview=await previewDailyShare(selection);}catch{return shareJson({error:'记录已变化，请重新选择并预览。'},409);}
  if(preview.expected!==expected)return shareJson({error:'记录在预览后已更新，请重新预览再创建。'},409);
  const id=newShareId(),createdAt=new Date().toISOString(),expiresAt=expiresDays?new Date(Date.now()+expiresDays*86400000).toISOString():null;
  const saved=await env.DB!.prepare('INSERT INTO daily_shares(id,request_id,request_hash,snapshot,created_at,expires_at) VALUES(?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING').bind(id,requestId,requestHash,JSON.stringify(preview.snapshot),createdAt,expiresAt).run();
  if(!saved.meta.changes){const concurrent=await env.DB!.prepare('SELECT id,request_hash,expires_at,revoked_at FROM daily_shares WHERE request_id=?').bind(requestId).first<{id:string;request_hash:string;expires_at:string|null;revoked_at:string|null}>();if(!concurrent||concurrent.request_hash!==requestHash||concurrent.revoked_at||(concurrent.expires_at&&concurrent.expires_at<=new Date().toISOString()))return shareJson({error:'创建冲突，请重新预览。'},409);return shareJson({id:concurrent.id,url:shareUrl(concurrent.id),expiresAt:concurrent.expires_at});}
  return shareJson({id,url:shareUrl(id),expiresAt},201);
 }catch{return shareJson({error:'分享暂未创建成功，请重试；相同请求不会重复创建。'},503);}
}
export async function DELETE(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 const body=await smallBody(request).catch(()=>null);
 if(!body||typeof body!=='object'||Object.keys(body).length!==1||!shareId.safeParse(body.id).success)return shareJson({error:'分享编号无效。'},400);
 try{await env.DB!.prepare('UPDATE daily_shares SET revoked_at=COALESCE(revoked_at,?) WHERE id=?').bind(new Date().toISOString(),body.id).run();return shareJson({ok:true});}
 catch{return shareJson({error:'撤销尚未确认，请重试。'},503);}
}
