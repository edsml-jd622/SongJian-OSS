import {env} from '@/lib/space-env';
import {serviceState} from './task-notify';
import {z} from 'zod';
import {authorize} from '@/lib/owner';
import {smallBody} from './bridge';
import {binarySha,boundedBytes} from './photo-storage';
import {VIDEO_MAX_BYTES,VIDEO_PART_BYTES,videoMime,videoId,videoSha,videoSignature,VideoError,videoJson,videoError} from './video-upload-contract';
type Upload={id:string;upload_id:string;key:string;mime:string;bytes:number;state:string;expires_at:number};
type Part={part:number;bytes:number;sha:string;etag:string};
const createSchema=z.object({id:videoId,mime:videoMime,bytes:z.number().int().min(12).max(VIDEO_MAX_BYTES)}).strict();
async function storage(){if(!env.DB||!env.BUCKET)throw new VideoError(503,'视频存储暂不可用。');return {db:env.DB,bucket:env.BUCKET};}
async function session(id:string){const {db}=await storage();if(!videoId.safeParse(id).success)throw new VideoError(404,'上传不存在。');const row=await db.prepare('SELECT * FROM photography_video_uploads WHERE id=?').bind(id).first<Upload>();if(!row)throw new VideoError(404,'上传不存在。');if(row.expires_at<Date.now()&&row.state!=='complete')throw new VideoError(410,'上传已过期，请重新选择视频。');return row;}
export async function uploadRequest(request:Request,id?:string){
 const denied=await authorize(request,request.method!=='GET');if(denied)return denied;
 try{
  const {db,bucket}=await storage();
  if(!id&&request.method==='GET'){
   const server=await db.prepare("SELECT last_seen,ready,free_bytes FROM video_storage_status WHERE id='local'").first<{last_seen:number;ready:number;free_bytes:number}>();
   const live=await serviceState('video',!!server?.ready&&Date.now()-server.last_seen<90000);
   return videoJson({maxBytes:VIDEO_MAX_BYTES,partBytes:VIDEO_PART_BYTES,serverReady:live.ready});
  }
  if(!id&&request.method==='POST'){
   const data=createSchema.safeParse(await smallBody(request).catch(()=>null));if(!data.success)throw new VideoError(400,'请上传1 GB以内的MP4、MOV或WebM视频。');
   const old=await db.prepare('SELECT * FROM photography_video_uploads WHERE id=?').bind(data.data.id).first<Upload>();
   if(old){if(old.bytes!==data.data.bytes||old.mime!==data.data.mime)throw new VideoError(409,'续传文件与原上传不同。');await session(old.id);return videoJson({id:old.id,partBytes:VIDEO_PART_BYTES});}
   if(await db.prepare('SELECT id FROM photography_videos WHERE id=?').bind(data.data.id).first())throw new VideoError(409,'视频编号已存在，请重新选择文件。');
   const active=await db.prepare("SELECT COUNT(*) n FROM photography_video_uploads WHERE state!='complete' AND expires_at>?").bind(Date.now()).first<{n:number}>();if((active?.n??0)>=10)throw new VideoError(429,'待上传视频较多，请先完成已有上传或稍后重试。');
   const key='photography-videos/'+data.data.id,mpu=await bucket.createMultipartUpload(key,{httpMetadata:{contentType:data.data.mime},customMetadata:{videoId:data.data.id}});
   const now=Date.now();const saved=await db.prepare("INSERT OR IGNORE INTO photography_video_uploads(id,upload_id,key,mime,bytes,state,created_at,expires_at) VALUES(?,?,?,?,?,'uploading',?,?)").bind(data.data.id,mpu.uploadId,key,data.data.mime,data.data.bytes,now,now+7*86400000).run();
   if(!saved.meta.changes){await mpu.abort();throw new VideoError(409,'上传初始化冲突，请重试。');}
   return videoJson({id:data.data.id,partBytes:VIDEO_PART_BYTES},201);
  }
  if(!id)throw new VideoError(405,'不支持此操作。');
  const row=await session(id);
  if(request.method==='GET'){
   const parts=await db.prepare('SELECT part,bytes,sha FROM photography_video_parts WHERE id=? ORDER BY part').bind(id).all();return videoJson({id,state:row.state,bytes:row.bytes,mime:row.mime,partBytes:VIDEO_PART_BYTES,parts:parts.results});
  }
  if(request.method==='PUT'){
   if(row.state!=='uploading')throw new VideoError(409,'上传已完成或正在提交。');
   const part=Number(new URL(request.url).searchParams.get('part')),count=Math.ceil(row.bytes/VIDEO_PART_BYTES);
   if(!Number.isSafeInteger(part)||part<1||part>count)throw new VideoError(400,'视频分块编号无效。');
   const expected=Math.min(VIDEO_PART_BYTES,row.bytes-(part-1)*VIDEO_PART_BYTES),digest=request.headers.get('x-content-sha256');
   if(!videoSha.safeParse(digest).success||Number(request.headers.get('content-length'))!==expected)throw new VideoError(400,'视频分块大小或校验信息无效。');
   const bytes=await boundedBytes(new Response(request.body),expected);
   if(bytes.length!==expected||await binarySha(bytes)!==digest)throw new VideoError(400,'视频分块校验失败，请重试。');
   if(part===1&&!videoSignature(bytes,row.mime))throw new VideoError(400,'视频内容与格式不符。');
   const old=await db.prepare('SELECT sha,etag,bytes FROM photography_video_parts WHERE id=? AND part=?').bind(id,part).first<{sha:string;etag:string;bytes:number}>();
   if(old){if(old.sha!==digest||old.bytes!==expected)throw new VideoError(409,'续传内容与已上传视频不同。');return videoJson({part,sha:digest});}
   const item=await bucket.resumeMultipartUpload(row.key,row.upload_id).uploadPart(part,bytes);
   await db.prepare('INSERT OR IGNORE INTO photography_video_parts(id,part,bytes,sha,etag) VALUES(?,?,?,?,?)').bind(id,part,expected,digest,item.etag).run();
   return videoJson({part,sha:digest});
  }
  if(request.method==='POST'){
   if(row.state==='complete')return videoJson({id,state:'queued'});
   const parts=await db.prepare('SELECT part,bytes,sha,etag FROM photography_video_parts WHERE id=? ORDER BY part').bind(id).all<Part>();
   const count=Math.ceil(row.bytes/VIDEO_PART_BYTES);
   if(parts.results.length!==count||parts.results.some((p,i)=>p.part!==i+1||p.bytes!==Math.min(VIDEO_PART_BYTES,row.bytes-i*VIDEO_PART_BYTES)))throw new VideoError(409,'视频尚未上传完整，请继续上传。');
   await db.prepare("UPDATE photography_video_uploads SET state='completing' WHERE id=? AND state='uploading'").bind(id).run();
   let object=await bucket.head(row.key);
   if(!object){try{object=await bucket.resumeMultipartUpload(row.key,row.upload_id).complete(parts.results.map(p=>({partNumber:p.part,etag:p.etag})));}catch{throw new VideoError(409,'正在提交视频，请稍后重试。');}}
   if(object.size!==row.bytes||object.customMetadata?.videoId!==id)throw new VideoError(409,'视频合并校验失败，原上传已保留。');
   const now=Date.now();await db.batch([
    db.prepare('INSERT OR IGNORE INTO photography_videos(id,key,mime,bytes) VALUES(?,?,?,?)').bind(id,row.key,row.mime,row.bytes),
    db.prepare("INSERT OR IGNORE INTO photography_video_jobs(id,state,legacy,created_at,updated_at) VALUES(?,'queued',0,?,?)").bind(id,now,now),
    db.prepare("UPDATE photography_video_uploads SET state='complete' WHERE id=?").bind(id),
   ]);
   return videoJson({id,state:'queued'},201);
  }
  throw new VideoError(405,'不支持此操作。');
 }catch(e){return videoError(e);}
}
export async function videoStatus(request:Request,id:string){
 const denied=await authorize(request);if(denied)return denied;
 try{const {db}=await storage();if(!videoId.safeParse(id).success)throw new VideoError(404,'视频不存在。');
 const row=await db.prepare('SELECT v.bytes,v.mime,j.state,j.original_sha,j.archived_at,j.error FROM photography_videos v LEFT JOIN photography_video_jobs j ON j.id=v.id WHERE v.id=?').bind(id).first<{bytes:number;mime:string;state:string|null;original_sha:string|null;archived_at:string|null;error:string|null}>();if(!row)throw new VideoError(404,'视频不存在。');
 return videoJson({id,bytes:row.bytes,mime:row.mime,state:row.state??'ready',archived:!!row.archived_at,error:row.error});
 }catch(e){return videoError(e);}
}
