import { coverCanvas as canvas,whiteCoverFrame } from './cover-frame';

const maskSide=320;
const maxSide=960;

function infer(pixels:Uint8ClampedArray<ArrayBuffer>,signal:AbortSignal){
 return new Promise<Float32Array>((resolve,reject)=>{
  signal.throwIfAborted();
  const worker=new Worker('/cover-ai/v1/worker.mjs',{type:'module'});
  const timeout=window.setTimeout(()=>fail('照片处理超时，可以重试或使用原图。'),45000);
  function cleanup(){
   worker.terminate();
   clearTimeout(timeout);
   signal.removeEventListener('abort',abort);
  }
  function fail(message:string){cleanup();reject(Error(message));}
  function abort(){cleanup();reject(signal.reason);}
  signal.addEventListener('abort',abort,{once:true});
  worker.onerror=()=>fail('无法加载照片处理模型，请重试或使用原图。');
  worker.onmessage=({data})=>{
   if(!(data.mask instanceof Float32Array)){fail('白底处理失败，请重试或使用原图。');return;}
   cleanup();resolve(data.mask);
  };
  worker.postMessage(pixels,[pixels.buffer]);
 });
}

function renderMask(values:Float32Array){
 if(values.length!==maskSide*maskSide)throw Error('无法读取照片处理结果。');
 let low=1,high=0;
 for(const value of values){low=Math.min(low,value);high=Math.max(high,value);}
 if(!Number.isFinite(high-low)||high<0.3||high-low<0.25)throw Error('没有识别出清晰的主体，可以换一张照片。');
 const alpha=new Uint8Array(values.length);
 let foreground=0;
 for(let i=0;i<alpha.length;i++){
  const normalized=(values[i]-low)/(high-low);
  const edge=Math.max(0,Math.min(1,(normalized-0.16)/0.68));
  alpha[i]=Math.round(255*edge*edge*(3-2*edge));
  if(alpha[i]>127)foreground++;
 }
 if(foreground<alpha.length*0.008||foreground>alpha.length*0.97)throw Error('主体边缘不够清晰，可以换一张照片。');
 return alpha;
}

function layers(alpha:Uint8Array){
 const mask=canvas(maskSide,maskSide),outline=canvas(maskSide,maskSide);
 const inside=mask.context.createImageData(maskSide,maskSide);
 const outside=outline.context.createImageData(maskSide,maskSide);
 for(let y=0;y<maskSide;y++){
  for(let x=0;x<maskSide;x++){
   const p=y*maskSide+x,k=p*4;
   inside.data[k+3]=alpha[p];
   let expanded=0;
   for(let dy=-2;dy<=2;dy++){
    for(let dx=-2;dx<=2;dx++){
     if(dx*dx+dy*dy>5||x+dx<0||x+dx>=maskSide||y+dy<0||y+dy>=maskSide)continue;
     expanded=Math.max(expanded,alpha[(y+dy)*maskSide+x+dx]);
    }
   }
   outside.data[k]=38;
   outside.data[k+1]=58;
   outside.data[k+2]=48;
   outside.data[k+3]=Math.round(expanded*0.82);
  }
 }
 mask.context.putImageData(inside,0,0);
 outline.context.putImageData(outside,0,0);
 return {mask:mask.node,outline:outline.node};
}

export async function createWhiteCover(file:File,signal:AbortSignal,fitSubject=false){
 const source=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>{
  throw Error('照片无法读取，请重试。');
 });
 try {
  signal.throwIfAborted();
  const sample=canvas(maskSide,maskSide);
  sample.context.fillStyle='#fff';
  sample.context.fillRect(0,0,maskSide,maskSide);
  sample.context.drawImage(source,0,0,maskSide,maskSide);
  const values=await infer(sample.context.getImageData(0,0,maskSide,maskSide).data,signal);
  signal.throwIfAborted();
  const {mask,outline}=layers(renderMask(values));
  const scale=Math.min(1,maxSide/Math.max(source.width,source.height));
  const width=Math.max(1,Math.round(source.width*scale)),height=Math.max(1,Math.round(source.height*scale));
  const padding=Math.max(4,Math.round(Math.max(width,height)*0.035));
  const cutout=canvas(width,height),result=canvas(width+2*padding,height+2*padding);
  cutout.context.drawImage(source,0,0,width,height);
  cutout.context.globalCompositeOperation='destination-in';
  cutout.context.drawImage(mask,0,0,width,height);
  result.context.drawImage(outline,padding,padding,width,height);
  result.context.drawImage(cutout.node,padding,padding);
  const frame=whiteCoverFrame(result,fitSubject);
  const blob=await new Promise<Blob>((resolve,reject)=>frame.toBlob(
   value=>value?resolve(value):reject(Error('无法生成白底照片。')),'image/jpeg',0.92));
  signal.throwIfAborted();
  return new File([blob],'white-cover.jpg',{type:'image/jpeg'});
 } finally {source.close();}
}
