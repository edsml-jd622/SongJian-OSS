import {encodePCM} from './assistant-relay-voice';

export interface VoiceProvider {
 transcribe(samples:Float32Array,signal:AbortSignal):Promise<string>;
}
export function privateProvider(scope:string):VoiceProvider{
 return {async transcribe(samples,signal){
  const response=await fetch('/api/private-assistant/voice/live',{method:'POST',signal,cache:'no-store',headers:{'Content-Type':'application/json','X-Private-Space':scope},body:JSON.stringify({pcm:encodePCM(samples)})});
  if(!response.ok)throw Error('实时通道不可用');
  const result=await response.json() as {text:string};
  if(typeof result.text!=='string')throw Error('没有识别到文字');
  return result.text.trim();
 }};
}
export function startLive(provider:VoiceProvider,signal:AbortSignal,preview:(s:string)=>void){
 // Each finalized segment is immutable. Interim recognition never appends to the draft.
 const pcm=new Float32Array(1920000);
 let start=0,end=0,silence=0,lastPreview=0,voiced=false,failed=false,interim=false;
 const results:string[]=[];
 const tasks:Promise<void>[]=[];
 const submit=(final:boolean)=>{
  if(failed||signal.aborted||!voiced)return;
  if(end-start<5334){if(final)failed=true;return}
  const at=start,index=results.length;
  if(final){results.push('');}else{if(interim)return;interim=true}
  const task=provider.transcribe(pcm.slice(start,end),signal).then(text=>{
   if(signal.aborted)return;
   if(final){
    if(!text){failed=true;return}
    results[index]=text;
    preview(results.join(''));
   }else if(at===start&&text)preview(results.join('')+text);
  }).catch(()=>{if(final)failed=true}).finally(()=>{if(!final)interim=false});
  if(final)tasks.push(task);
  lastPreview=end;
 };
 void provider.transcribe(new Float32Array(),signal).catch(()=>{});
 return {
  push(frame:Float32Array){
   if(signal.aborted||failed||end>=pcm.length)return;
   const data=frame.subarray(0,pcm.length-end);
   pcm.set(data,end);end+=data.length;
   let power=0;for(const n of data)power+=n*n;
   if(Math.sqrt(power/data.length)>.004){voiced=true;silence=0}else silence+=data.length;
   if((end-start>=25600&&silence>=6400)||end-start>=176000){
    submit(true);start=end;lastPreview=end;silence=0;voiced=false;
   }else if(end-lastPreview>=35200)submit(false);
  },
  async finish(seconds:number){
   if(failed||signal.aborted||Math.abs(end/16000-seconds)>.20)throw Error('录音不连续');
   if(voiced&&end-start<5334)throw Error('尾音过短');
   submit(true);start=end;
   await Promise.all(tasks);
   if(failed||!results.join('').trim()||signal.aborted)throw Error('请重试');
   return results.join('');
  }
 };
}

// A single ordered stream per clip. Only the committed transcript enters the draft.
export function startOfficial(scope:string,signal:AbortSignal,preview:(s:string)=>void){
 const id=crypto.randomUUID(), audio=new Float32Array(1920000);
 let offset=0,end=0,seq=0,failed=false,closed=false,started=false;
 let chain=Promise.resolve('');
 let queued=0;
 function request(op:'push'|'finish'|'cancel',pcm:string){
  const timeout=AbortSignal.timeout(op==='cancel'?3000:14500);
  return fetch('/api/private-assistant/voice/live',{method:'POST',cache:'no-store',
   signal:op==='cancel'?timeout:AbortSignal.any([signal,timeout]),
   headers:{'Content-Type':'application/json','X-Private-Space':scope},
   body:JSON.stringify({pcm,stream:{id,seq:seq++,op}})});
 }
 function cancel(){
  if(!closed&&started)void request('cancel','').catch(()=>{});
  closed=true;
 }
 signal.addEventListener('abort',cancel,{once:true});
 function enqueue(final:boolean){
  // Coalesce pending frames on slow links. Never queue an unbounded number of uploads.
  if(!final&&queued>=2){
   if(end-offset>=160000){failed=true;cancel()}
   return;
  }
  queued++;
  const part=audio.slice(offset,end);offset=end;
  chain=chain.then(async()=>{
   if(closed||failed||signal.aborted)return '';
   started=true;
   const response=await request(final?'finish':'push',encodePCM(part));
   if(!response.ok)throw Error();
   const result=await response.json() as {text:string};
   if(typeof result.text!=='string'||(final&&!result.text.trim()))throw Error();
   if(final)closed=true;
   if(!signal.aborted&&result.text)preview(result.text);
   return result.text;
  }).catch(()=>{failed=true;cancel();return ''}).finally(()=>{queued--});
 }
 return {
  push(frame:Float32Array){
   if(closed||signal.aborted)return;
   const data=frame.subarray(0,audio.length-end);
   audio.set(data,end);end+=data.length;
   if(end-offset>=16000)enqueue(false);
  },
  async finish(seconds:number){
   if(closed||end<5334||Math.abs(end/16000-seconds)>.20)throw Error('录音不连续');
   enqueue(true);
   const text=await chain;
   if(!text||signal.aborted)throw Error('实时通道不可用');
   return text;
  },
  async drain(){await chain;if(failed||signal.aborted)throw Error('实时通道不可用')},
  get started(){return started}
 };
}

export function captureFrames(stream:MediaStream,push:(frame:Float32Array)=>void){
 if(typeof AudioWorkletNode==='undefined')throw Error('AudioWorklet unavailable');
 const started=performance.now();
 const context=new AudioContext();
 if(!context.audioWorklet){void context.close();throw Error('AudioWorklet unavailable')}
 let node:AudioWorkletNode|undefined,source:MediaStreamAudioSourceNode|undefined;
 let closed=false,broken=false,paused=false,flushing=false;
 let end:()=>void=()=>{};
 const close=()=>{if(closed)return;closed=true;end();node?.disconnect();source?.disconnect();void context.close().catch(()=>{})};
 const ready=Promise.all([context.resume(),context.audioWorklet.addModule('/assistant-voice/v1/capture.js')]).then(()=>{
  if(closed)return;
  node=new AudioWorkletNode(context,'songjian-capture');
  source=context.createMediaStreamSource(stream);
  node.onprocessorerror=()=>{broken=true};
  node.port.onmessage=({data})=>{
   if(data==='end'){end();return}
   if(!paused&&!closed&&!broken)push(data);
  };
  source.connect(node);node.connect(context.destination);
  // A cold worklet download can cost the first syllable. Prefer the intact recording.
  if(performance.now()-started>150)broken=true;
 }).catch(()=>{broken=true});
 return {close,pause(value:boolean){paused=value},async flush(){
  if(flushing)return false;flushing=true;
  try{
   await Promise.race([ready,new Promise(r=>setTimeout(r,250))]);
   if(!node||broken||closed)return false;
   return await new Promise<boolean>(resolve=>{
    const timer=setTimeout(()=>resolve(false),300);
    end=()=>{clearTimeout(timer);resolve(!closed&&!broken)};
    node!.port.postMessage('flush');
   });
  }finally{close()}
 }};
}
