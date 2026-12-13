import { env } from '@/lib/space-env';
import { authorizeOwner as authorize } from '@/lib/owner';
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB||!env.BUCKET)return Response.json({error:'存储不可用。'},{status:503});
 const size=Number(request.headers.get('content-length')),mime=request.headers.get('content-type');
 if(!Number.isSafeInteger(size)||size<12||size>32*1024*1024)return Response.json({error:'请上传32 MB内的MP4或WebM短片。'},{status:413});
 if(!['video/mp4','video/webm'].includes(mime??'')||!request.body)return Response.json({error:'请使用MP4（推荐H.264）或WebM。'},{status:400});
 const reader=request.body.getReader();const first:Uint8Array[]=[];let headSize=0;
 while(headSize<12){const chunk=await reader.read();if(chunk.done)break;first.push(chunk.value);headSize+=chunk.value.byteLength;}
 const head=new Uint8Array(headSize);let offset=0;for(const part of first){head.set(part,offset);offset+=part.byteLength;}
 const valid=mime==='video/mp4'?new TextDecoder().decode(head.slice(4,8))==='ftyp':head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3;
 if(!valid){await reader.cancel();return Response.json({error:'视频内容与格式不符。'},{status:400});}
 let sent=false;
 const body=new ReadableStream({async pull(controller){if(!sent){sent=true;controller.enqueue(head);return;}const next=await reader.read();if(next.done)controller.close();else controller.enqueue(next.value);},cancel(reason){return reader.cancel(reason);}});
 const fixed=new FixedLengthStream(size),id=crypto.randomUUID(),key='photography-videos/'+id;
 try{
  await Promise.all([body.pipeTo(fixed.writable),env.BUCKET.put(key,fixed.readable,{httpMetadata:{contentType:mime!}})]);
  await env.DB.prepare('INSERT INTO photography_videos(id,key,mime,bytes) VALUES(?,?,?,?)').bind(id,key,mime,size).run();
  await env.DB.prepare("INSERT INTO photography_video_jobs(id,state,legacy,created_at,updated_at) VALUES(?,'queued',1,?,?)").bind(id,Date.now(),Date.now()).run();
 }catch{await reader.cancel().catch(()=>{});await env.BUCKET.delete(key);return Response.json({error:'视频上传失败，请重试。'},{status:400});}
 return Response.json({id},{status:201});
}
