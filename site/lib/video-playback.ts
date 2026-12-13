type Callbacks={onFrame:()=>void;onPlaying:(value:boolean)=>void;onSlow:()=>void};

// A compositor callback is preferred, but cannot be the only way to leave the
// poster: some browsers keep it pending while the video layer is transparent.
export function observeVideoPlayback(node:HTMLVideoElement,callbacks:Callbacks,{slowMs=6000,pollMs=500,now=()=>performance.now()}={}){
 let disposed=false,presented=false,slow=false,frame:number|undefined,paint=0,paint2=0;
 let previous=node.currentTime,lastProgress=now(),frameReady=false;
 const buffered=()=>{for(let i=0;i<node.buffered.length;i++)if(node.buffered.start(i)<=node.currentTime+.05&&node.buffered.end(i)-node.currentTime>=.25)return true;return Number.isFinite(node.duration)&&node.duration-node.currentTime<.25;};
 const show=()=>{if(!disposed&&!presented&&!node.paused&&node.readyState>=2&&buffered()){presented=true;callbacks.onFrame();}};
 const progress=()=>{
  if(disposed)return;
  if(node.currentTime!==previous){previous=node.currentTime;lastProgress=now();frameReady=true;}
  if(frameReady)show();
 };
 const playing=()=>{
  if(disposed)return;callbacks.onPlaying(true);
  if(frame===undefined&&typeof node.requestVideoFrameCallback==='function')frame=node.requestVideoFrameCallback(()=>{frameReady=true;show();});
  else if(typeof node.requestVideoFrameCallback!=='function'&&!paint)paint=requestAnimationFrame(()=>{paint2=requestAnimationFrame(()=>{frameReady=true;show();});});
  progress();
 };
 const waiting=()=>{if(!disposed)callbacks.onPlaying(false);};
 node.addEventListener('playing',playing);node.addEventListener('timeupdate',progress);node.addEventListener('waiting',waiting);
 const timer=setInterval(()=>{progress();if(!disposed&&!slow&&!node.ended&&now()-lastProgress>=slowMs){slow=true;callbacks.onSlow();}},pollMs);
 if(!node.paused&&node.readyState>=2)playing();
 return()=>{disposed=true;clearInterval(timer);node.removeEventListener('playing',playing);node.removeEventListener('timeupdate',progress);node.removeEventListener('waiting',waiting);if(frame!==undefined)node.cancelVideoFrameCallback(frame);cancelAnimationFrame(paint);cancelAnimationFrame(paint2);};
}
