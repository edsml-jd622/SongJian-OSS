import {assistantBridge} from './private-assistant-queue';
import {getRequestExecutionContext} from 'vinext/shims/request-context';
import {env} from './space-env';
import {currentSpace} from './space-context.mjs';
import {directAnswer} from './api-costs.mjs';

export async function runDirect(db:D1Database,id:string,token:string,reason:string){
 const space=currentSpace()?.id;
 const credentials={AUTH_DB:env.AUTH_DB,OPENAI_DIRECT_KEY:(env as any).OPENAI_DIRECT_KEY};
 if(!space||!credentials.OPENAI_DIRECT_KEY)return false;
 async function claim(previous:string,first:boolean){
  const lease=crypto.randomUUID();
  const job=await db.prepare(`UPDATE private_assistant_jobs SET state='processing',lease_token=?,lease_until=?
   WHERE id=? AND lease_token=? AND expires_at>? AND input IS NOT NULL
   AND COALESCE(json_extract(input,'$.format'),'')<>'sensevoice-pcm-v1'
   AND ${first?"state='processing' AND lease_until>?":"state='queued' AND created_at<=?"}
   RETURNING json_remove(input,'$.planning','$.editResearch','$.workflowStage','$.workflowResearch') AS input`)
   .bind(lease,Date.now()+65000,id,previous,Date.now(),Date.now()).first<{input:string}>();
  return job?{lease,input:JSON.parse(job.input)}:null;
 }
 const initial=await claim(token,true);
 if(!initial)return false;
 const task=(async()=>{
  let job:typeof initial|null=initial;
  for(let step=0;job&&step<5;step++){
   const ref={id,leaseToken:job.lease};
   try{
    const request={id:id+':'+step,input:job.input,research:undefined};
    const answer=await directAnswer(credentials,space,request,reason);
    const saved=await assistantBridge(db,'assistant-complete',{...ref,answer,research:request.research});
    if(!saved.ok)throw Error();
   }catch{await assistantBridge(db,'assistant-fail',ref);return}
   job=await claim(ref.leaseToken,false);
  }
  if(job)await assistantBridge(db,'assistant-fail',{id,leaseToken:job.lease});
 })();
 const ctx=getRequestExecutionContext();
 if(ctx)ctx.waitUntil(task);else await task;
 return true;
}
