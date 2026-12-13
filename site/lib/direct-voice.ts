import {DurableObject} from 'cloudflare:workers';
import {reserve,settle} from './api-costs.mjs';

export class DirectVoice extends DurableObject<{AUTH_DB:D1Database;OPENAI_DIRECT_KEY:string}> {
 private socket?:WebSocket;
 private seq=0;
 private total=0;
 private text='';
 private busy=false;
 private key='';
 private wake?:(ok:boolean)=>void;
 private async close(ok:boolean){
  const key=this.key;this.key='';
  this.wake?.(false);
  try{this.socket?.close()}catch{}
  this.socket=undefined;
  if(key)await settle(this.env.AUTH_DB,key,ok?Math.ceil(this.total*17000/1920000):null,ok?'done':'failed');
 }
 async alarm(){await this.close(false)}
 private wait(){
  return new Promise<boolean>(resolve=>{
   const timer=setTimeout(()=>resolve(false),8500);
   this.wake=ok=>{clearTimeout(timer);resolve(ok)};
  });
 }
 async transcribe(space:string,id:string,seq:number,op:string,pcm:string){
  if(this.busy||seq!==this.seq||(!this.socket&&seq!==0))throw Error('Sequence');
  if(op==='cancel'){await this.close(false);return ''}
  this.busy=true;
  try{
   const raw=Buffer.from(pcm,'base64');
   this.total+=raw.length;
   if(raw.length%2||(!seq&&raw.length<10666)||this.total>3840000)throw Error('Audio');
   this.seq++;
   await this.ctx.storage.setAlarm(Date.now()+45000);
   if(!seq){
    const key=space+':voice:'+id;
    if(!await reserve(this.env.AUTH_DB,space,key,'voice','direct'))throw Error('Budget');
    this.key=key;
    const response=await fetch('https://api.openai.com/v1/realtime?intent=transcription',{headers:{Authorization:'Bearer '+this.env.OPENAI_DIRECT_KEY,Upgrade:'websocket'},redirect:'error',signal:AbortSignal.timeout(4500)});
    if(!response.webSocket)throw Error('Unavailable');
    const ws=this.socket=response.webSocket;
    ws.accept();
    ws.addEventListener('message',event=>{
     try{
      const msg=JSON.parse(String(event.data));
      if(msg.type==='session.updated')this.wake?.(true);
      if(msg.type==='conversation.item.input_audio_transcription.delta')this.text=(this.text+msg.delta).slice(0,1500);
      if(msg.type==='conversation.item.input_audio_transcription.completed'){
       this.text=msg.transcript.trim().slice(0,1500);this.wake?.(!!this.text);
      }
      if(msg.type==='error'||msg.type.endsWith('.failed'))this.wake?.(false);
     }catch{this.wake?.(false)}
    });
    ws.addEventListener('close',()=>this.wake?.(false));
    ws.addEventListener('error',()=>this.wake?.(false));
    const ready=this.wait();
    ws.send(JSON.stringify({type:'session.update',session:{type:'transcription',audio:{input:{format:{type:'audio/pcm',rate:24000},transcription:{model:'gpt-live-transcribe'},turn_detection:null}}}}));
    if(!await ready)throw Error('Unavailable');
   }
   if(raw.length){
    const data=Buffer.alloc(Math.floor(raw.length*.75)*2);
    for(let i=0;i<data.length/2;i++){
     const x=i*2/3,j=Math.floor(x)*2,a=raw.readInt16LE(j),b=raw.readInt16LE(Math.min(raw.length-2,j+2));
     data.writeInt16LE(Math.round(a+(b-a)*(x-j/2)),2*i);
    }
    this.socket!.send(JSON.stringify({type:'input_audio_buffer.append',audio:data.toString('base64')}));
   }
   if(op==='finish'){
    const done=this.wait();
    this.socket!.send(JSON.stringify({type:'input_audio_buffer.commit'}));
    if(!await done)throw Error('Incomplete');
    await this.close(true);
   }
   return this.text;
  }catch{await this.close(false);throw Error('Voice unavailable')}
  finally{this.busy=false}
 }
}
