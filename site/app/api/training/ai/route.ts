import { serviceState } from '@/lib/task-notify';
import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { z } from 'zod';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const denied=await authorize(request);if(denied)return denied;
 const status=await env.DB!.prepare("SELECT last_seen,ready,capabilities FROM bridge_status WHERE id='local'").first<{last_seen:number;ready:number;capabilities:string}>();
 const state=await serviceState('ai',!!status&&Date.now()-status.last_seen<90000&&!!status.ready,status?JSON.parse(status.capabilities):{});
 const ready=state.ready&&state.capabilities.exerciseVersion===1;
 const rows=await env.DB!.prepare('SELECT id,state,result,error FROM exercise_jobs ORDER BY created_at DESC LIMIT 30').all();
 return Response.json({ready,jobs:rows.results.map(r=>({...r,result:r.result?JSON.parse(r.result as string):null}))},{headers:{'Cache-Control':'private, no-store'}});
}
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 const parsed=z.object({id:z.string().uuid(),imageId:z.string().uuid().nullable(),notes:z.string().trim().min(1).max(2000)}).strict().safeParse(await smallBody(request).catch(()=>null));
 if(!parsed.success)return Response.json({error:'请描述器械及要创建的动作'},{status:400});
 const {id,imageId,notes}=parsed.data,db=env.DB!;
 const old=await db.prepare('SELECT image_id,notes FROM exercise_jobs WHERE id=?').bind(id).first<{image_id:string|null;notes:string}>();
 if(old)return old.image_id===imageId&&old.notes===notes?Response.json({id}):Response.json({error:'请求标识已使用'},{status:409});
 const status=await db.prepare("SELECT last_seen,ready,capabilities FROM bridge_status WHERE id='local'").first<{last_seen:number;ready:number;capabilities:string}>();
 const state=await serviceState('ai',!!status&&Date.now()-status.last_seen<90000&&!!status.ready,status?JSON.parse(status.capabilities):{});
 if(!state.ready||state.capabilities.exerciseVersion!==1)return Response.json({error:'器械 AI 能力尚未就绪，仍可手动创建动作。'},{status:503});
 if(imageId&&!await db.prepare('SELECT id FROM files WHERE id=?').bind(imageId).first())return Response.json({error:'照片不存在'},{status:400});
 await db.prepare('INSERT INTO exercise_jobs(id,image_id,notes,created_at) VALUES(?,?,?,?)').bind(id,imageId,notes,Date.now()).run();
 return Response.json({id},{status:201});
}
