// Decode locally: the full video does not need a second upload for its poster.
export function captureVideoPoster(file:File,signal:AbortSignal):Promise<Blob>{
 return new Promise((resolve,reject)=>{
  const video=document.createElement('video'),url=URL.createObjectURL(file);
  let settled=false;const timer=setTimeout(()=>finish(new Error('视频封面生成超时。')),15000);
  function finish(value:Blob|Error){if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);video.onloadeddata=null;video.onerror=null;video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);value instanceof Error?reject(value):resolve(value);}
  function cancel(){finish(new Error('已取消上传。'));}
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted){cancel();return;}
  video.muted=true;video.playsInline=true;video.preload='auto';
  video.onerror=()=>finish(new Error('无法读取视频首帧。'));
  video.onloadeddata=()=>{
   if(settled)return;
   try{const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error();ctx.drawImage(video,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>finish(blob??new Error('无法生成视频封面。')),'image/jpeg',.8);}
   catch{finish(new Error('无法生成视频封面。'));}
  };
  video.src=url;video.load();
 });
}
