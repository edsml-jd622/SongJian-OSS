import {checkSpace} from '@/lib/assistant-space';
import {env} from '@/lib/space-env';
import {smallBody} from '@/lib/bridge';
import {assistantJson} from '@/lib/private-assistant-queue';
import {notificationConfig} from '@/lib/task-notify-core.mjs';
import {currentSpace} from '@/lib/space-context.mjs';
import {voiceRequest} from '@/lib/live-voice-request.mjs';

function privateConfig(){
 const v=env as any;
 return v.PRIVATE_VOICE_ORIGIN?notificationConfig({TASK_NOTIFY_ORIGIN:v.PRIVATE_VOICE_ORIGIN,TASK_NOTIFY_SECRET:v.VOICE_SECRET}):notificationConfig(env);
}
export async function POST(request:Request){
 const denied=await checkSpace(request,true);
 if(denied)return denied;
 const data=await smallBody(request,512300).catch(()=>null);
 const pcm=data?.pcm;
 if(data?.op==='usage'){
  const self=currentSpace();
  if(!self?.id||(!self.owner&&(data.target||data.limits)))return assistantJson({error:'无权限'},403);
  const space=data.target||self.id;
  if(typeof space!=='string'||!/^[a-z][a-z0-9-]{0,31}$/.test(space))return assistantJson({error:'空间无效'},400);
  try{
   const config=notificationConfig(env);
   if(!config)throw Error();
   const response=await fetch(await voiceRequest(config,'',{op:'usage',space,limits:data.limits,overview:self.owner===true}));
   if(!response.ok)throw Error();
   const result=await response.json() as {text:string};
   return assistantJson(JSON.parse(result.text));
  }catch{return assistantJson({error:'额度暂不可用'},503)}
 }
 const part=data?.stream as {id:string;seq:number;op:string}|undefined;
 if(part!==undefined&&(!part||typeof part.id!=='string'||!/^[a-f0-9-]{36}$/.test(part.id)||!Number.isInteger(part.seq)||part.seq<0||part.seq>150||!['push','finish','cancel'].includes(part.op)))return assistantJson({error:'会话无效。'},400);
 const stream=part?{id:part.id,seq:part.seq,op:part.op,space:currentSpace()?.id}:undefined;
 if(typeof pcm!=='string'||pcm.length>512000||(pcm&&((!stream&&pcm.length<14224)||pcm.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(pcm))))return assistantJson({error:'语音片段无效。'},400);
 try{
  const direct=stream&&(env as any).API_VOICE_DIRECT==='1'&&(env as any).OPENAI_DIRECT_KEY&&(env as any).DIRECT_VOICE;
  const config=direct?null:stream?notificationConfig(env):privateConfig();
  if((!config&&!direct)||!env.AUTH_DB)throw Error();
  const bucket=Math.floor(Date.now()/60000);
  const allowed=await env.AUTH_DB.prepare('INSERT INTO auth_limits(id,bucket,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN bucket=excluded.bucket THEN count+1 ELSE 1 END,bucket=excluded.bucket,expires_at=excluded.expires_at WHERE bucket<>excluded.bucket OR count<150 RETURNING count').bind('voice:'+currentSpace()?.id,bucket,(bucket+2)*60000).first();
  if(!allowed)return assistantJson({error:'语音请求较多，请稍后重试。'},429);
  if(direct&&stream?.space){
   const stub=direct.getByName(stream.space+':'+stream.id);
   return assistantJson({text:await stub.transcribe(stream.space,stream.id,stream.seq,stream.op,pcm)});
  }
  const response=await fetch(await voiceRequest(config,pcm,stream));
  if(!response.ok)throw Error();
  const result=await response.json() as {ok:boolean;text:string};
  if(!result.ok||typeof result.text!=='string')throw Error();
  return assistantJson({text:result.text.slice(0,1500)});
 }catch{return assistantJson({error:'实时语音暂不可用。'},503)}
}

// Keep the personal vocabulary in this space. It is never sent to the recognizer.
export async function GET(request:Request){
 const denied=await checkSpace(request);
 if(denied)return denied;
 if(new URL(request.url).searchParams.has('capabilities')){
  try{return assistantJson({available:!!((env as any).API_VOICE_DIRECT==='1'&&(env as any).OPENAI_DIRECT_KEY&&(env as any).DIRECT_VOICE)||!!privateConfig()})}
  catch{return assistantJson({available:false})}
 }
 const db=env.DB!;
 const queries=[
  "SELECT json_extract(food,'$.name') AS name FROM favorite_foods ORDER BY created_at DESC LIMIT 250",
  'SELECT alias AS name FROM assistant_food_aliases LIMIT 100',
  'SELECT name FROM finance_subscriptions LIMIT 100',
  "SELECT json_extract(data,'$.name') AS name FROM possessions LIMIT 150",
  "WITH profile AS (SELECT CASE WHEN state='@chunks' THEN (SELECT group_concat(data,'') FROM (SELECT data FROM open_gym_state_chunks WHERE write_id=s.write_id ORDER BY part)) ELSE state END AS payload FROM open_gym_state s WHERE id='profile') SELECT json_extract(j.value,'$.n') AS name FROM profile,json_each(profile.payload,'$.customEx') j LIMIT 150"
 ];
 const groups=await db.batch<{name:string}>(queries.map(q=>db.prepare(q)));
 const names=groups.flatMap(g=>g.results.map(r=>r.name)).filter(n=>typeof n==='string'&&n.length>=3&&n.length<=24);
 return assistantJson({names:[...new Set(names)]});
}
