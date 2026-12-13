export async function voiceRequest(config,pcm,stream){
 const path='/notify/ai';
 const body=JSON.stringify({action:'voice',timestamp:Date.now(),nonce:crypto.randomUUID(),pcm,stream});
 const encode=s=>new TextEncoder().encode(s);
 const key=await crypto.subtle.importKey('raw',encode(config.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=await crypto.subtle.sign('HMAC',key,encode(path+'\n'+body));
 const signature=Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('');
 return new Request(config.origin+path,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','X-Task-Kind':'voice','X-Task-Signature':signature},body,signal:AbortSignal.timeout(15000)});
}
