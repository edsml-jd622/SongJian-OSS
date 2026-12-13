import type { PhotoStyle } from './photo-styles';
import { uploadPreview } from './upload-preview';

const route='/api/photo-editor/style';

function pause(signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  function abort(){clearTimeout(timer);reject(signal.reason);}
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},2500);
  signal.addEventListener('abort',abort,{once:true});
  if(signal.aborted)abort();
 });
}

async function photoFrom(response:Response,style:PhotoStyle){
 if(!response.ok){
  const problem=await response.json<{error?:string}>().catch(()=>null);
  throw Error(problem?.error||'AI 换画风暂不可用，请重试。');
 }
 const blob=await response.blob();
 const extension=blob.type==='image/png'?'png':blob.type==='image/jpeg'?'jpg':'';
 if(!extension||!blob.size)throw Error('AI 未返回有效图片。');
 return new File([blob],style+'.'+extension,{type:blob.type});
}

export async function requestPhotoStyle(file:File,style:PhotoStyle,signal:AbortSignal){
 const image=await uploadPreview(file,{maxSide:1024});
 signal.throwIfAborted();
 const response=await fetch(route+'?style='+style,{
  method:'POST',headers:{'Content-Type':'image/jpeg'},body:image,signal,
 });
 if(response.status!==202)return photoFrom(response,style);
 const {job}=await response.json<{job:string}>();
 if(!job)throw Error('未收到换画风任务。');
 const path=route+'?job='+encodeURIComponent(job);
 const waiting=AbortSignal.any([signal,AbortSignal.timeout(7*60_000)]);
 try{
  for(;;){
   await pause(waiting);
   const result=await fetch(path,{cache:'no-store',signal:waiting});
   if(result.status!==202)return await photoFrom(result,style);
   await result.body?.cancel();
  }
 }catch(error){
  if(waiting.aborted){
   void fetch(path,{method:'DELETE',keepalive:true}).catch(()=>{});
   if(!signal.aborted)throw Error('等待换画风超时，当前预览已保留。');
  }
  throw error;
 }
}
