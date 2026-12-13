import type { Worker } from 'tesseract.js';

export async function recognizeLabel(file:File,signal:AbortSignal,onProgress:(text:string)=>void) {
 if(file.size>20*1024*1024)throw new Error('照片请小于 20 MB。');
 let worker:Worker|undefined,ended=false;
 let rejectStop:(reason:Error)=>void=()=>{};
 const stopped=new Promise<never>((_,reject)=>{rejectStop=reject;});
 void stopped.catch(()=>{});
 const stop=()=>{ended=true;rejectStop(new Error(signal.aborted?'已取消识别。':'识别超时，请换一张更清晰的照片。'));};
 signal.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(stop,90000);
 try{
  if(signal.aborted)throw new Error('已取消识别。');
  const image=await createImageBitmap(file,{imageOrientation:'from-image'});
  const canvas=document.createElement('canvas');
  try{const scale=Math.min(1,2200/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const context=canvas.getContext('2d');if(!context)throw new Error('无法读取照片。');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);}finally{image.close();}
  if(ended)throw new Error('识别已取消或超时。');
  const {createWorker}=await import('tesseract.js');
  onProgress('正在加载本地中英文模型…');
  worker=await Promise.race([createWorker(['eng','chi_sim'],1,{workerPath:'/ocr/v7/worker.min.js',corePath:'/ocr/v7',langPath:'/ocr/v7',cachePath:'life-studio-label-v7',workerBlobURL:false,errorHandler:()=>rejectStop(new Error('无法加载识别模型，请检查网络后重试。')),logger:message=>{if(!ended)onProgress(message.status==='recognizing text'?`正在本机识别 ${Math.round(message.progress*100)}%`:'正在加载本地中英文模型…');}}).then(value=>{if(ended)void value.terminate();return value;}),stopped]);
  if(ended)throw new Error('识别已取消或超时。');
  const {data}=await Promise.race([worker.recognize(canvas),stopped]);
  if(ended)throw new Error('识别已取消或超时。');
  if(!data.text.trim())throw new Error('没有识别到文字，请拍清楚营养表，并尽量让标签充满画面。');
  return data.text.slice(0,12000);
 }finally{ended=true;clearTimeout(timer);signal.removeEventListener('abort',stop);if(worker)await worker.terminate();}
}
