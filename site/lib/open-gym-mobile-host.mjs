// SPDX-License-Identifier: MIT
// Dedicated native protocol, independent of website cookies and space headers.
const json=(v,status)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const origins=new Set(['capacitor://localhost','https://localhost','http://localhost']);
async function smallCode(request){
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error();
 const reader=request.body?.getReader();if(!reader)throw Error();let text='',size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096)throw Error();text+=new TextDecoder().decode(value);}}finally{void reader.cancel().catch(()=>{});}
 const code=JSON.parse(text)?.code;return typeof code==='string'?code.trim().toUpperCase():'';
}
export async function mobileHost(request,env,spaces){
 const url=new URL(request.url);if(!url.pathname.startsWith('/open-gym-mobile/api/'))return null;
 const origin=request.headers.get('origin');
 const cors=response=>{const h=new Headers(response.headers);h.set('Cache-Control','private, no-store');h.set('X-Robots-Tag','noindex, nofollow');h.set('X-Content-Type-Options','nosniff');h.set('Vary','Origin');if(origin&&origins.has(origin)){h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Headers','Authorization, Content-Type');h.set('Access-Control-Allow-Methods','GET, POST, PUT, OPTIONS');}return new Response(response.body,{status:response.status,headers:h});};
 if(url.protocol!=='https:')return cors(json({error:'HTTPS required'},400));
 if(origin&&!origins.has(origin))return cors(json({error:'Origin refused'},403));
 if(request.method==='OPTIONS')return cors(new Response(null,{status:204}));
 if(!env.OPEN_GYM||!env.AUTH_DB)return cors(json({error:'手机训练连接暂不可用。'},503));
 const service=(channel,body,headers={})=>env.OPEN_GYM.fetch(new Request('https://gym.internal/internal/mobile/'+channel,{method:'POST',headers:{'Content-Type':'application/json','X-SongJian-Gym-Channel':channel,...headers},body:JSON.stringify(body)}));
 try{
  const pairing=url.pathname==='/open-gym-mobile/api/pair/redeem'&&request.method==='POST';
  const value=pairing?await smallCode(request):request.headers.get('authorization')?.match(/^Bearer (ogm_[a-f0-9]{64})$/)?.[1];
  if(!value)return cors(json({error:'请使用有效配对码连接手机。'},401));
  const identityResponse=await service('identify',{kind:pairing?'code':'token',value});
  if(!identityResponse.ok)return cors(json({error:'配对码或手机连接已失效。'},401));
  const identity=await identityResponse.json(),space=spaces.find(s=>s.id===identity.scope);
  const account=space?await env.AUTH_DB.prepare('SELECT credential_version FROM auth_accounts WHERE space_id=? AND email=? AND email_verified_at>0').bind(space.id,space.email).first():null;
  if(!account||account.credential_version!==identity.version)return cors(json({error:'账号验证已改变，请在松间重新配对。'},401));
  const trusted={'X-SongJian-OpenGym-Space':space.id,'X-Private-Space':space.id,'X-SongJian-Gym-Version':String(identity.version)};
  if(pairing)return cors(await service('redeem',{code:value},trusted));
  // Reconstruct the header set; caller-supplied scope and internal headers never
  // cross the service boundary, and native tokens never reach any other API.
  const headers=new Headers({...trusted,'X-SongJian-Gym-Channel':'native',Authorization:'Bearer '+value,'Content-Type':request.headers.get('content-type')??'application/json'});
  return cors(await env.OPEN_GYM.fetch(new Request(request.url,{method:request.method,headers,...(!['GET','HEAD'].includes(request.method)?{body:request.body}:{})})));
 }catch{return cors(json({error:'手机请求无效或服务暂不可用，请保留本机记录后重试。'},400));}
}
