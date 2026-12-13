import {isPhotoStyle,type PhotoStyle} from './photo-styles';

const prefix='photo-style-codex/';
const heartbeat=prefix+'heartbeat';
const lifetime=12*60_000;
const leaseHeader='X-Photo-Style-Lease';
const jobHeader='X-Photo-Style-Job';
const statusHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const photoKey=(id:string,name:string)=>prefix+id+'/'+name;
const absent=new Headers({'If-None-Match':'*'});
const empty=()=>new Response(null,{status:204,headers:statusHeaders});

export const photoStyleJobProblem=(text:string,status:number)=>Response.json({error:text},{status,headers:statusHeaders});

export function validStyleJob(id:string){
 return /^\d{13}-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
}

function liveJob(id:string){
 const age=Date.now()-Number(id.slice(0,13));
 return validStyleJob(id)&&age>=0&&age<lifetime;
}

export async function readPhotoStyleBody(response:Request|Response,limit:number){
 if(Number(response.headers.get('Content-Length'))>limit)return null;
 const reader=response.body?.getReader();
 if(!reader)return null;
 let size=0;
 const parts:Uint8Array<ArrayBuffer>[]=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>limit)return null;
   parts.push(new Uint8Array(value));
  }
  return size?new Blob(parts):null;
 }finally{
  await reader.cancel().catch(()=>{});
 }
}

export async function photoStyleWorkerOnline(bucket:R2Bucket){
 const latest=await bucket.head(heartbeat);
 return !!latest&&Date.now()-latest.uploaded.getTime()<120_000;
}

export async function enqueuePhotoStyle(bucket:R2Bucket,style:PhotoStyle,photo:Blob){
 const id=String(Date.now())+'-'+crypto.randomUUID();
 await bucket.put(photoKey(id,'input.jpg'),photo,{customMetadata:{style}});
 return Response.json({job:id},{status:202,headers:statusHeaders});
}

export async function readPhotoStyleJob(bucket:R2Bucket,id:string){
 if(!liveJob(id))return photoStyleJobProblem('换画风预览已失效，请重新生成。',410);
 if(await bucket.head(photoKey(id,'canceled')))return photoStyleJobProblem('换画风已取消。',410);
 const result=await bucket.get(photoKey(id,'result.png'));
 if(result)return new Response(result.body,{headers:{...statusHeaders,'Content-Type':'image/png'}});
 if(await bucket.head(photoKey(id,'failed')))return photoStyleJobProblem('订阅换画风没有完成，请稍后重试。',502);
 if(await bucket.head(photoKey(id,'input.jpg')))return Response.json({pending:true},{status:202,headers:statusHeaders});
 return photoStyleJobProblem('找不到这次换画风。',404);
}

export async function cancelPhotoStyleJob(bucket:R2Bucket,id:string){
 if(!liveJob(id))return empty();
 const [input,claim,result]=await Promise.all(['input.jpg','claim','result.png'].map(name=>bucket.head(photoKey(id,name))));
 if(input||claim||result){
  await bucket.put(photoKey(id,'canceled'),'');
  await bucket.delete([photoKey(id,'input.jpg'),photoKey(id,'result.png')]);
 }
 return empty();
}

export async function authorizePhotoStyleWorker(request:Request,expected:string|undefined){
 const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
 if(!token||!expected||!/^[0-9a-f]{64}$/.test(expected))return false;
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const actual=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
 let diff=0;
 for(let i=0;i<actual.length;i++)diff|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return diff===0;
}

async function claimPhotoStyle(bucket:R2Bucket){
 const startAfter=prefix+String(Date.now()-lifetime)+'-';
 const pending=await bucket.list({prefix,startAfter,limit:150});
 for(const {key} of pending.objects){
  if(!key.endsWith('/input.jpg'))continue;
  const id=key.slice(prefix.length,-'/input.jpg'.length);
  if(!liveJob(id))continue;
  const lease=crypto.randomUUID();
  if(!await bucket.put(photoKey(id,'claim'),lease,{onlyIf:absent,customMetadata:{lease}}))continue;
  const source=await bucket.get(key);
  const style=source?.customMetadata?.style;
  if(!source||!style||!isPhotoStyle(style))continue;
  if(await bucket.head(photoKey(id,'canceled'))){await source.body.cancel();continue;}
  return new Response(source.body,{headers:{...statusHeaders,'Content-Type':'image/jpeg',[jobHeader]:id,[leaseHeader]:lease,'X-Photo-Style':style}});
 }
 return empty();
}

export async function handlePhotoStyleWorker(request:Request,bucket:R2Bucket){
 const action=new URL(request.url).searchParams.get('action');
 if(action==='heartbeat'){
  const latest=await bucket.head(heartbeat);
  if(!latest||Date.now()-latest.uploaded.getTime()>=40_000)await bucket.put(heartbeat,'online');
  return empty();
 }
 if(action==='claim')return claimPhotoStyle(bucket);
 const id=request.headers.get(jobHeader)??'';
 const lease=request.headers.get(leaseHeader);
 if((action!=='complete'&&action!=='fail')||!liveJob(id)||!lease)return photoStyleJobProblem('任务信息无效。',400);
 const claim=await bucket.head(photoKey(id,'claim'));
 if(claim?.customMetadata?.lease!==lease)return photoStyleJobProblem('任务凭据无效。',409);
 if(await bucket.head(photoKey(id,'canceled')))return empty();
 if(action==='fail'){
  if(!await bucket.head(photoKey(id,'result.png')))await bucket.put(photoKey(id,'failed'),'');
 }else{
  if(await bucket.head(photoKey(id,'failed')))return photoStyleJobProblem('任务已结束。',409);
  const result=await readPhotoStyleBody(request,8*1024*1024);
  const magic=result?new Uint8Array(await result.slice(0,8).arrayBuffer()):null;
  if(!result||!magic||!([137,80,78,71,13,10,26,10].every((byte,i)=>magic[i]===byte)))return photoStyleJobProblem('生成图必须为 PNG。',400);
  if(await bucket.head(photoKey(id,'canceled')))return empty();
  await bucket.put(photoKey(id,'result.png'),result,{onlyIf:absent});
  if(await bucket.head(photoKey(id,'canceled')))await bucket.delete(photoKey(id,'result.png'));
 }
 await bucket.delete(photoKey(id,'input.jpg'));
 return empty();
}

export async function cleanPhotoStyleJobs(bucket:R2Bucket){
 const old=await bucket.list({prefix,limit:200});
 const cutoff=Date.now()-lifetime;
 const expired=old.objects.filter(({key})=>{
  const id=key.slice(prefix.length,key.indexOf('/',prefix.length));
  return validStyleJob(id)&&Number(id.slice(0,13))<=cutoff;
 });
 if(expired.length)await bucket.delete(expired.map(({key})=>key));
}
