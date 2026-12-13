import {env} from '@/lib/space-env';
import {z} from 'zod';
import {smallBody} from './bridge';
import {binarySha,boundedBytes,validPhotoBearer} from './photo-storage';
import {VIDEO_PART_BYTES,VIDEO_ARTIFACT_MAX,videoId,videoSha,VideoError,videoJson,videoError} from './video-upload-contract';
const leaseSchema=z.object({id:videoId,lease:videoId});
const kinds=['display','lite','poster','poster-lite'] as const;
type Job={id:string;key:string;mime:string;bytes:number;lease:string;lease_until:number;state:string;attempts:number};
export async function videoBridge(request:Request,action:string){
 try{
  if(request.headers.has('origin')||!validPhotoBearer(request,env.VIDEO_STORAGE_SECRET))throw new VideoError(401,'Unauthorized');
  const db=env.DB,bucket=env.BUCKET;if(!db||!bucket)throw new VideoError(503,'Unavailable');
  if(action==='heartbeat'&&request.method==='POST'){
   const body=z.object({ready:z.boolean(),free_bytes:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)}).strict().parse(await smallBody(request));
   await db.prepare("INSERT INTO video_storage_status(id,last_seen,ready,free_bytes,version) VALUES('local',?,?,?,1) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,ready=excluded.ready,free_bytes=excluded.free_bytes").bind(Date.now(),Number(body.ready),body.free_bytes).run();return videoJson({ok:true});
  }
  if(action==='claim'&&request.method==='POST'){
   const now=Date.now(),lease=crypto.randomUUID();
   await db.prepare("UPDATE photography_video_jobs SET state='error',error='视频处理多次失败，请联系管理员重试。',updated_at=? WHERE state='processing' AND lease_until<? AND attempts>=3").bind(now,now).run();
   const job=await db.prepare("UPDATE photography_video_jobs SET state='processing',lease=?,lease_until=?,attempts=attempts+1,error=NULL,updated_at=? WHERE id=(SELECT id FROM photography_video_jobs WHERE (state='queued' OR (state='processing' AND lease_until<?)) AND attempts<3 ORDER BY created_at LIMIT 1) RETURNING id").bind(lease,now+900000,now,now).first<{id:string}>();
   if(!job)return videoJson({job:null});
   const file=await db.prepare('SELECT id,key,mime,bytes FROM photography_videos WHERE id=?').bind(job.id).first();
   const parts=await db.prepare('SELECT part,bytes,sha FROM photography_video_parts WHERE id=? ORDER BY part').bind(job.id).all();return videoJson({job:{...file,lease,partBytes:VIDEO_PART_BYTES,parts:parts.results}});
  }
  // Extra query parameters address only a fixed part or artifact, never a path/URL.
  const url=new URL(request.url),pair=leaseSchema.safeParse({id:url.searchParams.get('id'),lease:url.searchParams.get('lease')});
  if(!pair.success)throw new VideoError(400,'Invalid job');
  const {id,lease}=pair.data;
  const job=await db.prepare('SELECT j.*,v.key,v.mime,v.bytes FROM photography_video_jobs j JOIN photography_videos v ON v.id=j.id WHERE j.id=?').bind(id).first<Job>();
  if(job?.state==='ready'&&job.lease===lease&&action==='complete'&&request.method==='POST')return videoJson({ok:true});
  if(!job||job.state!=='processing'||job.lease!==lease||job.lease_until<Date.now())throw new VideoError(409,'Lease expired');
  if(action==='renew'&&request.method==='POST'){
   await db.prepare("UPDATE photography_video_jobs SET lease_until=?,updated_at=? WHERE id=? AND lease=? AND state='processing'").bind(Date.now()+900000,Date.now(),id,lease).run();return videoJson({ok:true});
  }
  if(action==='download'&&request.method==='GET'){
   const part=Number(url.searchParams.get('part')),count=Math.ceil(job.bytes/VIDEO_PART_BYTES);
   if(!Number.isInteger(part)||part<1||part>count)throw new VideoError(400,'Invalid part');
   const length=Math.min(VIDEO_PART_BYTES,job.bytes-(part-1)*VIDEO_PART_BYTES),object=await bucket.get(job.key,{range:{offset:(part-1)*VIDEO_PART_BYTES,length}});
   if(!object)throw new VideoError(404,'Original missing');return new Response(object.body,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(length),'Cache-Control':'private, no-store'}});
  }
  if(action==='artifact'&&request.method==='PUT'){
   const kind=z.enum(kinds).parse(url.searchParams.get('kind')),sha=videoSha.parse(request.headers.get('x-content-sha256'));
   const bytes=await boundedBytes(new Response(request.body),VIDEO_ARTIFACT_MAX);
   if(bytes.length<12||await binarySha(bytes)!==sha)throw new VideoError(400,'Artifact checksum mismatch');
   const image=kind.startsWith('poster');if(image?!(bytes[0]===255&&bytes[1]===216):new TextDecoder().decode(bytes.slice(4,8))!=='ftyp')throw new VideoError(400,'Invalid artifact');
   const key=job.key+'/staging/'+lease+'/'+kind;
   await bucket.put(key,bytes,{httpMetadata:{contentType:image?'image/jpeg':'video/mp4'}});
   await db.prepare('INSERT INTO photography_video_artifacts(id,lease,kind,key,sha,bytes) VALUES(?,?,?,?,?,?) ON CONFLICT(id,lease,kind) DO UPDATE SET sha=excluded.sha,bytes=excluded.bytes').bind(id,lease,kind,key,sha,bytes.length).run();return videoJson({ok:true});
  }
  if(action==='complete'&&request.method==='POST'){
   const body=z.object({sha:videoSha,bytes:z.number().int().positive(),archived_at:z.string().datetime()}).strict().parse(await smallBody(request));
   if(body.bytes!==job.bytes)throw new VideoError(400,'Original size mismatch');
   const items=await db.prepare('SELECT kind,key,sha,bytes FROM photography_video_artifacts WHERE id=? AND lease=?').bind(id,lease).all<{kind:string;key:string;sha:string;bytes:number}>();
   if(items.results.length!==4||kinds.some(k=>!items.results.some(a=>a.kind===k)))throw new VideoError(409,'Artifacts incomplete');
   const held=await db.prepare("UPDATE photography_video_jobs SET lease_until=? WHERE id=? AND lease=? AND state='processing' AND lease_until>?").bind(Date.now()+900000,id,lease,Date.now()).run();if(!held.meta.changes)throw new VideoError(409,'Lease expired');
   for(const item of items.results){const object=await bucket.get(item.key);if(!object||object.size!==item.bytes)throw new VideoError(409,'Artifact missing');await bucket.put(job.key+'/'+item.kind,object.body,{httpMetadata:{contentType:item.kind.startsWith('poster')?'image/jpeg':'video/mp4'}});}
   await db.prepare("UPDATE photography_video_jobs SET state='ready',original_sha=?,original_bytes=?,archived_at=?,error=NULL,updated_at=? WHERE id=? AND lease=? AND state='processing'").bind(body.sha,body.bytes,body.archived_at,Date.now(),id,lease).run();
   // Cloud originals are retained until the owner explicitly authorizes release.
   await bucket.delete(items.results.map(a=>a.key));return videoJson({ok:true});
  }
  if(action==='fail'&&request.method==='POST'){
   await db.prepare("UPDATE photography_video_jobs SET state=?,lease=NULL,lease_until=NULL,error=?,updated_at=? WHERE id=? AND lease=?").bind(job.attempts>=3?'error':'queued','视频处理暂未完成，原片已保留。',Date.now(),id,lease).run();return videoJson({ok:true});
  }
  throw new VideoError(405,'Unsupported operation');
 }catch(error){if(error instanceof z.ZodError)return videoJson({error:'Invalid request'},400);return videoError(error);}
}
