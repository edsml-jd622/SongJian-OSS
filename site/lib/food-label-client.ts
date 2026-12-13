import { foodLabelResultSchema, foodLabelValues } from './food-label';

function waitFor<T>(promise:Promise<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  const stop=()=>reject(new DOMException('已取消','AbortError'));
  if(signal.aborted){stop();return;}
  signal.addEventListener('abort',stop,{once:true});
  promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
 });
}
export async function prepareLabelPhoto(image:HTMLImageElement,signal:AbortSignal,original?:File){
 try{await waitFor(image.decode(),signal);}catch(error){
  if(signal.aborted)throw error;
  throw new Error('这张照片未能读取，请重新拍照或选择照片。');
 }
 // Avoid a second lossy JPEG generation before the server's bounded decode.
 // EXIF orientation is applied by the local decoder, including camera MPOs.
 if(original && original.size<=8*1024*1024 && image.naturalWidth*image.naturalHeight<=32000000){
  const signature=new Uint8Array(await waitFor(original.slice(0,3).arrayBuffer(),signal));
  if(signature[0]===255&&signature[1]===216&&signature[2]===255)return original;
 }
 const scale=Math.min(1,4096/Math.max(image.naturalWidth,image.naturalHeight));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
 const context=canvas.getContext('2d');if(!context)throw new Error('无法读取照片，请重新选择。');
 context.imageSmoothingQuality='high';context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
 const blob=await waitFor(new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('照片格式转换失败，请重新选择。')),'image/jpeg',.95)),signal);
 if(blob.size>8*1024*1024)throw new Error('转换后的照片超过8 MB，请换一张照片。');
 return blob;
}
function upload(photo:Blob,id:string,signal:AbortSignal,onProgress:(message:string)=>void){
 return new Promise<void>((resolve,reject)=>{
  const xhr=new XMLHttpRequest(),stop=()=>xhr.abort();
  const finish=(error?:Error)=>{signal.removeEventListener('abort',stop);if(error)reject(error);else resolve();};
  xhr.open('POST','/api/food-labels');xhr.setRequestHeader('Content-Type','image/jpeg');xhr.setRequestHeader('X-OCR-Request-Id',id);
  xhr.upload.onprogress=event=>onProgress(event.lengthComputable?`正在上传照片 ${Math.round(event.loaded/event.total*100)}%`:'正在上传照片…');
  xhr.upload.onload=()=>onProgress('正在识别营养表…');
  xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status!==202 || data.id!==id)throw new Error(data.error||'照片上传失败，请重试。');finish();}catch(error){finish(error as Error);}};
  xhr.onerror=()=>finish(new Error('照片上传中断，请检查网络后重试。'));xhr.onabort=()=>finish(new DOMException('已取消','AbortError'));
  if(signal.aborted){finish(new DOMException('已取消','AbortError'));return;}
  signal.addEventListener('abort',stop,{once:true});xhr.send(photo);
 });
}
export async function recognizeFoodLabel(image:HTMLImageElement,signal:AbortSignal,onProgress:(message:string)=>void,original?:File){
 const abort=new AbortController(),stop=()=>abort.abort();signal.addEventListener('abort',stop,{once:true});if(signal.aborted)abort.abort();
 const timeout=setTimeout(stop,420000),id=crypto.randomUUID();let submitted=false;
 try{
  onProgress('正在处理照片…');
  const photo=await prepareLabelPhoto(image,abort.signal,original);
  submitted=true;await upload(photo,id,abort.signal,onProgress);
  while(true){
   const response=await fetch(`/api/food-labels/${id}`,{signal:abort.signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
   const raw:unknown=await response.json();
   if(!raw || typeof raw!=='object')throw new Error('识别返回无效，请重试。');
   const data=raw as Record<string,unknown>;
   if(!response.ok)throw new Error(typeof data.error==='string'?data.error:'本次识别失败，请重试。');
   if(data.state==='done'){
    const result=foodLabelResultSchema.safeParse(data.result);
    if(!result.success)throw new Error('返回的营养信息无效，原表单已保留，请重试。');
    return foodLabelValues(result.data);
   }
   if(data.state==='failed' || data.state==='cancelled')throw new Error(typeof data.error==='string'?data.error:'本次识别已取消，请重新选择照片。');
   onProgress(data.state==='ai_processing'?'本地识别未完成，正在用 AI 分析食物…':data.state==='ai_queued'?'本地识别未完成，正在等待 AI 分析…':data.state==='processing'?'正在识别营养表…':'正在等待识别…');
   await new Promise<void>((resolve,reject)=>{
    const cancel=()=>{clearTimeout(timer);reject(new DOMException('已取消','AbortError'));};
    const timer=setTimeout(()=>{abort.signal.removeEventListener('abort',cancel);resolve();},800);
    abort.signal.addEventListener('abort',cancel,{once:true});if(abort.signal.aborted)cancel();
   });
  }
 }catch(error){
  if(abort.signal.aborted)throw new Error(signal.aborted?'已取消识别，原表单已保留。':'识别与 AI 分析等待超时，原表单已保留，请稍后重试。');
  throw error;
 }finally{
  clearTimeout(timeout);signal.removeEventListener('abort',stop);
  if(submitted)void fetch(`/api/food-labels/${id}`,{method:'DELETE',credentials:'same-origin',keepalive:true,redirect:'error'}).catch(()=>{});
 }
}
