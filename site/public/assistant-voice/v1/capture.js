// Downmix and emit 100 ms frames. No audio is sent to the output.
class Capture extends AudioWorkletProcessor {
 constructor(){
  super();this.frame=new Float32Array(1600);this.index=0;this.phase=0;this.sum=0;this.count=0;
  this.port.onmessage=({data})=>{
   if(data==='flush'){if(this.index)this.port.postMessage(this.frame.slice(0,this.index));this.index=0;this.port.postMessage('end');this.done=true}
  }
 }
 process(inputs){
  if(this.done)return false;
  const channels=inputs[0];
  if(!channels.length)return true;
  for(let i=0;i<channels[0].length;i++){
   for(const channel of channels)this.sum+=channel[i];
   this.count+=channels.length;
   this.phase+=16000;
   if(this.phase>=sampleRate){
    this.phase-=sampleRate;this.frame[this.index++]=this.sum/this.count;this.sum=0;this.count=0;
    if(this.index===1600){this.port.postMessage(this.frame,[this.frame.buffer]);this.frame=new Float32Array(1600);this.index=0}
   }
  }
  return true;
 }
}
registerProcessor('songjian-capture',Capture);
