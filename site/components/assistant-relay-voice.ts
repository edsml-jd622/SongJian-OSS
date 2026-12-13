import type { AssistantResult } from '@/lib/private-assistant';
import { spaceApi } from './use-space-data';

export function encodePCM(samples:Float32Array){
 const bytes = new Uint8Array(samples.length*2);
 const view = new DataView(bytes.buffer);
 for(let i=0;i<samples.length;i++) view.setInt16(i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
 let binary='';
 for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
export async function relayTranscript(samples: Float32Array, scope:string, signal:AbortSignal) {
 if(samples.length<=192000){
  const live=await fetch('/api/private-assistant/voice/live',{method:'POST',signal,headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify({pcm:encodePCM(samples)})});
  if(live.ok){const {text}=await live.json() as {text:string};if(text?.trim())return text.trim()}
 }
 const id=crypto.randomUUID();
 const headers={'X-Private-Space':scope,'Content-Type':'application/json'};
 const endpoint='/api/private-assistant/voice';
 try {
  signal.throwIfAborted();
  let result=await spaceApi<AssistantResult>(endpoint,{method:'POST',headers,body:JSON.stringify({id,pcm:encodePCM(samples)}),signal});
  while(result.state==='queued'||result.state==='processing'){
   await new Promise<void>(resolve=>setTimeout(resolve,750));
   signal.throwIfAborted();
   result=await spaceApi<AssistantResult>('/api/private-assistant?id='+id,{headers,signal});
  }
  if(result.state!=='done'||!result.answer.trim()) throw Error('没有识别到文字，可重试或切换转写方式。');
  return result.answer;
 } finally {
  void spaceApi(endpoint+'?id='+id,{method:'DELETE',headers}).catch(()=>{});
 }
}
