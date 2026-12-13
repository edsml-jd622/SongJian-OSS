import { env } from '@/lib/space-env';
import { actionSchema } from './training';
import { z } from 'zod';
export async function exerciseBridge(action:string,data:Record<string,unknown>):Promise<Response|null>{
 if(!action.startsWith('exercise-'))return null;
 const db=env.DB!,now=Date.now();
 if(action==='exercise-claim'){
  if(data.version!==1)return Response.json({error:'不支持此动作协议'},{status:400});
  const lease=crypto.randomUUID();
  const job=await db.prepare("UPDATE exercise_jobs SET state='processing',lease=?,lease_until=?,attempts=attempts+1,error=NULL WHERE id=(SELECT id FROM exercise_jobs WHERE (state='queued' OR (state='processing' AND lease_until<?)) AND attempts<3 ORDER BY created_at LIMIT 1) RETURNING id,image_id,notes,lease").bind(lease,now+600000,now).first();
  await db.prepare("UPDATE exercise_jobs SET state='failed',error='处理超时，请重新提交' WHERE state='processing' AND lease_until<? AND attempts>=3").bind(now).run();
  return Response.json({job});
 }
 const ref=z.object({id:z.string().uuid(),leaseToken:z.string().uuid()}).safeParse(data);
 if(!ref.success)return Response.json({error:'任务凭据无效'},{status:400});
 const job=await db.prepare('SELECT * FROM exercise_jobs WHERE id=? AND lease=?').bind(ref.data.id,ref.data.leaseToken).first<{id:string;image_id:string|null;state:string;lease_until:number}>();
 if(!job)return Response.json({error:'任务租约失效'},{status:409});
 if(action==='exercise-complete'&&job.state==='done')return Response.json({ok:true});
 if(job.state!=='processing'||job.lease_until<=now)return Response.json({error:'任务租约已过期'},{status:409});
 if(action==='exercise-image'){
  const file=job.image_id?await db.prepare('SELECT key,display_key,mime FROM files WHERE id=?').bind(job.image_id).first<{key:string;display_key:string|null;mime:string}>():null;
  const image=file&&env.BUCKET?await env.BUCKET.get(file.display_key??file.key):null;
  return image&&file?new Response(image.body,{headers:{'Content-Type':file.display_key?'image/webp':file.mime,'Cache-Control':'private, no-store'}}):Response.json({error:'任务照片不存在'},{status:404});
 }
 if(action==='exercise-heartbeat'){await db.prepare("UPDATE exercise_jobs SET lease_until=? WHERE id=? AND lease=? AND state='processing' AND lease_until>?").bind(now+600000,job.id,ref.data.leaseToken,now).run();return Response.json({ok:true});}
 if(action==='exercise-fail'){await db.prepare("UPDATE exercise_jobs SET state='failed',error=? WHERE id=? AND lease=? AND state='processing' AND lease_until>?").bind(typeof data.error==='string'?data.error.slice(0,300):'动作分析失败',job.id,ref.data.leaseToken,now).run();return Response.json({ok:true});}
 if(action==='exercise-complete'){
  const result=actionSchema.safeParse(data.action);if(!result.success)return Response.json({error:'动作草稿格式无效'},{status:400});
  const saved=await db.prepare("UPDATE exercise_jobs SET state='done',result=? WHERE id=? AND lease=? AND state='processing' AND lease_until>?").bind(JSON.stringify(result.data),job.id,ref.data.leaseToken,now).run();
  return saved.meta.changes?Response.json({ok:true}):Response.json({error:'任务租约失效'},{status:409});
 }
 return Response.json({error:'未知动作'},{status:404});
}
