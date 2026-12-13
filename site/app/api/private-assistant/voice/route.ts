import { z } from 'zod';
import { checkSpace } from '@/lib/assistant-space';
import { env } from '@/lib/space-env';
import { smallBody } from '@/lib/bridge';
import { foodRevision } from '@/lib/meal-composition';
import { assistantJson, existingAssistantJob, queueAssistantJob } from '@/lib/private-assistant-queue';
import { serviceState, wakeService } from '@/lib/task-notify';

const voiceInput = z.object({ id:z.string().uuid(), pcm:z.string().min(14224).max(1280000).base64() }).strict();
export async function POST(request: Request) {
 const denied = await checkSpace(request,true);
 if (denied) return denied;
 const parsed = voiceInput.safeParse(await smallBody(request,1280200).catch(()=>null));
 if (!parsed.success) return assistantJson({error:'请提供 30 秒以内的录音。'},400);
 const {id,pcm} = parsed.data;
 const byteLength = atob(pcm).length;
 if (byteLength % 2 || byteLength < 10666 || byteLength > 960000) return assistantJson({error:'录音数据无效。'},400);
 const db = env.DB!;
 const hash = 'voice:'+await foodRevision(pcm);
 const prior = await existingAssistantJob(db,id,hash);
 if (prior) return prior;
 const heartbeat = await db.prepare("SELECT ready,last_seen,capabilities FROM bridge_status WHERE id='local'").first<{ready:number;last_seen:number;capabilities:string}>();
 const service = await serviceState('ai',!!heartbeat?.ready && Date.now()-heartbeat.last_seen<90000,heartbeat?JSON.parse(heartbeat.capabilities):{});
 if (!service.ready || service.capabilities.assistantVoiceVersion!==1) return assistantJson({error:'私人语音中转暂不可用，请稍后重试。'},503);
 const result = await queueAssistantJob(db,id,hash,{format:'sensevoice-pcm-v1',pcm},[]);
 if (result.status===202) await wakeService('ai').catch(()=>{});
 return result;
}

export async function DELETE(request: Request) {
 const denied = await checkSpace(request,true);
 if (denied) return denied;
 const id=z.string().uuid().safeParse(new URL(request.url).searchParams.get('id'));
 if (!id.success) return assistantJson({error:'录音编号无效。'},400);
 await env.DB!.prepare("UPDATE private_assistant_jobs SET state='failed',input=NULL,result=NULL,lease_token=NULL,lease_until=NULL WHERE id=? AND request_hash LIKE 'voice:%'").bind(id.data).run();
 return assistantJson({ok:true});
}
