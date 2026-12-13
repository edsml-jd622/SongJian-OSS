import {createServer} from 'node:http';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export function wave(pcm){
 const samples=Buffer.from(pcm,'base64');
 if(samples.length%2||samples.length>384000||samples.length<10666||samples.toString('base64')!==pcm)throw Error('audio');
 const h=Buffer.alloc(44);
 h.write('RIFF');h.writeUInt32LE(36+samples.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);
 h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);
 h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(samples.length,40);
 return new Blob([h,samples],{type:'audio/wav'});
}
export function voiceServer(secret,endpoint='http://127.0.0.1:8080/inference',fetcher=fetch){
 const url=new URL(endpoint);
 if(!/^[a-zA-Z0-9_-]{43}$/.test(secret||'')||url.origin!=='http://127.0.0.1:'+url.port||!url.port||url.username||url.password)throw Error('Check VOICE_SECRET and WHISPER_URL');
 const seen=new Map();let active=0;
 return createServer({requestTimeout:15000},async(req,res)=>{
  const reply=(code,body={ok:false})=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body))};
  try{
   if(req.method!=='POST'||req.url!=='/notify/ai')return reply(404);
   let size=0;const chunks=[];
   for await(const chunk of req){size+=chunk.length;if(size>514000)return reply(413);chunks.push(chunk)}
   const body=Buffer.concat(chunks);
   const mac=createHmac('sha256',secret).update('/notify/ai\n').update(body).digest();
   const sig=Buffer.from(req.headers['x-task-signature']||'','hex');
   if(sig.length!==32||!timingSafeEqual(mac,sig))return reply(403);
   const {action,nonce,timestamp,pcm,stream}=JSON.parse(body),now=Date.now();
   for(const [k,t] of seen)if(t<now)seen.delete(k);
   if(action!=='voice'||stream||typeof pcm!=='string'||typeof nonce!=='string'||!Number.isSafeInteger(timestamp)||Math.abs(now-timestamp)>30000||seen.has(nonce))return reply(400);
   if(active>=3||seen.size>1000)return reply(429);
   seen.set(nonce,now+61000);
   if(!pcm)return reply(200,{ok:true,text:''});
   const form=new FormData();form.append('file',wave(pcm),'voice.wav');form.append('response_format','json');form.append('language','auto');
   active++;
   try{
    const result=await fetcher(url,{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!result.ok)return reply(502);
    const {text}=await result.json();
    if(typeof text!=='string')throw Error();
    reply(200,{ok:true,text:text.trim().slice(0,1500)});
   }finally{active--}
  }catch{reply(400)}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 voiceServer(process.env.VOICE_SECRET,process.env.WHISPER_URL).listen(Number(process.env.VOICE_PORT||8791),'127.0.0.1');
}
