import { coverCanvas as canvas,whiteCoverFrame } from './cover-frame';

export type CoverPoint = { x:number;y:number;label:0|1 };
type PointMask={result:Float32Array;width:number;height:number};

async function prepare(file:File) {
 const photo=await createImageBitmap(file,{imageOrientation:'from-image'});
 try{
  const scale=1024/Math.max(photo.width,photo.height);
  const width=Math.max(1,Math.round(photo.width*scale)),height=Math.max(1,Math.round(photo.height*scale));
  const image=canvas(width,height);
  image.context.fillStyle='#fff';
  image.context.fillRect(0,0,width,height);
  image.context.drawImage(photo,0,0,width,height);
  return image;
 }finally{photo.close();}
}

async function compose(image:HTMLCanvasElement,mask:PointMask,fitSubject:boolean) {
 const {width,height}=image;
 const matte=canvas(mask.width,mask.height);
 const alpha=matte.context.createImageData(mask.width,mask.height);
 let count=0;
 for(let i=0;i<mask.result.length;i++){
  const value=1/(1+Math.exp(-mask.result[i]));
  alpha.data[i*4+3]=Math.round(255*Math.max(0,Math.min(1,(value-.12)/.76)));
  if(value>.5)count++;
 }
 if(count<mask.result.length*.003)throw Error('没能识别主体，试试在主体上多标一点。');
 matte.context.putImageData(alpha,0,0);
 const cutout=canvas(width,height);
 cutout.context.drawImage(image,0,0);
 cutout.context.globalCompositeOperation='destination-in';
 cutout.context.drawImage(matte.node,0,0,width,height);
 const padding=36;
 const output=canvas(width+2*padding,height+2*padding);
 const outline=canvas(mask.width,mask.height);
 outline.context.fillStyle='#263a30';
 outline.context.fillRect(0,0,mask.width,mask.height);
 outline.context.globalCompositeOperation='destination-in';
 outline.context.drawImage(matte.node,0,0);
 for(const [x,y] of [[-2,0],[2,0],[0,-2],[0,2],[-1,-1],[1,-1],[-1,1],[1,1]]){
  output.context.drawImage(outline.node,padding+x,padding+y,width,height);
 }
 output.context.drawImage(cutout.node,padding,padding);
 const frame=whiteCoverFrame(output,fitSubject);
 const jpeg=await new Promise<Blob>((resolve,reject)=>frame.toBlob(
  value=>value?resolve(value):reject(Error('无法生成点选照片。')),'image/jpeg',.92));
 return new File([jpeg],'point-cover.jpg',{type:'image/jpeg'});
}

export function createPointEditor(fitSubject=false){
 let worker:Worker|null=null, input:Awaited<ReturnType<typeof prepare>>|null=null, encoded=false;
 function close(){
  worker?.terminate();worker=null;input=null;encoded=false;
 }
 async function process(file:File,points:CoverPoint[],signal:AbortSignal){
  input??=await prepare(file);
  signal.throwIfAborted();
  const {node,context}=input;
  const {width,height}=node;
  const mask=await new Promise<PointMask>((resolve,reject)=>{
   const active=worker??=new Worker('/cover-ai/points-v1/worker.mjs?v=2',{type:'module'});
   const timer=setTimeout(()=>fail(Error('点选模型处理超时，可重试或改用白底描边。')),90000);
   function cleanup(){
    clearTimeout(timer);signal.removeEventListener('abort',abort);
    active.onmessage=null;active.onerror=null;
   }
   function fail(error:unknown){cleanup();close();reject(error);}
   function abort(){fail(signal.reason);}
   signal.addEventListener('abort',abort,{once:true});
   active.onerror=()=>fail(Error('无法加载点选模型，请重试。'));
   active.onmessage=({data})=>{
    if(data.error==='uncovered'){
     encoded=true;cleanup();
     reject(Error('部分标记没有匹配上，已保留上一版预览。可撤销密集的标记，在主体的不同部位各留一点，再标出要排除的杂物。'));
     return;
    }
    if(!(data.result instanceof Float32Array)||data.result.length!==data.width*data.height){
     fail(Error('点选抠图失败，可以重试或使用白底描边。'));return;
    }
    encoded=true;cleanup();resolve(data);
   };
   const pixels=encoded?undefined:context.getImageData(0,0,width,height).data;
   active.postMessage({pixels,width,height,points},pixels?[pixels.buffer]:[]);
  });
  signal.throwIfAborted();
  return compose(node,mask,fitSubject);
 }
 return {process,close};
}
