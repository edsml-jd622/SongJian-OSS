// SPDX-License-Identifier: AGPL-3.0-or-later
import { handleOpenGym } from './server.mjs';
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
export const sha=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function smallJSON(request,max=4096){
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error('JSON required');
 const reader=request.body?.getReader();if(!reader)throw Error('Body required');const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('Body too large');chunks.push(value);}}finally{void reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
// Only fixed schema names and types/counts leave this module. No training titles,
// notes, dates, health measurements, arbitrary user keys or media bytes.
export function payloadShape(state){
 const fields=['workouts','routines','customEx','bodyweight','measurements','customMeasurements','week','dayPlan','dayNotes','active','queue','rotation','programmes','unit','lang'];
 const out={fields:{},workoutFields:{},setFields:{},energyFields:[],heartRate:false};
 const type=v=>Array.isArray(v)?'array':v===null?'null':typeof v;
 for(const k of fields)if(Object.hasOwn(state,k))out.fields[k]={type:type(state[k]),...(Array.isArray(state[k])?{count:state[k].length}:{})};
 const wk=['d','start','end','name','bw','entries','prs','note','gym','hr','heartRate','calories','kcal','energy','activeEnergy','energyKcal'];
 const sk=['w','r','done','type','sec','dist','duration','distance','speed','hr','restHr','heartRate','calories','kcal'];
 for(const w of state.workouts??[]){for(const k of wk)if(Object.hasOwn(w,k))out.workoutFields[k]=type(w[k]);for(const e of w.entries??[])for(const s of e.sets??[])for(const k of sk)if(Object.hasOwn(s,k))out.setFields[k]=type(s[k]);}
 out.energyFields=[...new Set([...Object.keys(out.workoutFields),...Object.keys(out.setFields)].filter(k=>/calories|kcal|energy/i.test(k)))];
 out.heartRate=['hr','heartRate'].some(k=>Object.hasOwn(out.workoutFields,k)||Object.hasOwn(out.setFields,k));return out;
}
export async function browserMobile(request,{db,scope},version){
 const path=new URL(request.url).pathname.replace(/^\/api\/open-gym\/mobile\/?/,'');const now=Date.now();
 if(!Number.isSafeInteger(version))return json({error:'登录已失效，请重新登录。',code:'reauth'},401);
 if(path==='devices'&&request.method==='DELETE'){
  await db.batch([db.prepare('DELETE FROM open_gym_mobile_pairs WHERE credential_version=?').bind(version),
   db.prepare('UPDATE open_gym_mobile_devices SET revoked_at=? WHERE credential_version=? AND revoked_at IS NULL').bind(now,version)]);
  return json({ok:true});
 }
 if(path==='devices'&&request.method==='GET')return json({devices:(await db.prepare('SELECT id,label,created_at,expires_at,revoked_at,last_seen,received_at,shape FROM open_gym_mobile_devices WHERE credential_version=? ORDER BY revoked_at IS NULL DESC,created_at DESC LIMIT 20').bind(version).all()).results.map(d=>({...d,shape:d.shape?JSON.parse(d.shape):null}))});
 if(path==='pair'&&request.method==='POST'){
  if(await db.prepare('SELECT COUNT(*) AS n FROM open_gym_mobile_devices WHERE credential_version=? AND revoked_at IS NULL AND expires_at>?').bind(version,now).first('n')>=3)return json({error:'最多连接三台设备，请先撤销旧设备。'},409);
  // Official iOS field has maxLength=8. Eight uniform base32 symbols (40 bits),
  // five-minute expiry and a global redemption budget bound online guessing.
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',code=[...crypto.getRandomValues(new Uint8Array(8))].map(n=>alphabet[n&31]).join(''),expires=now+5*60000;
  await db.prepare('INSERT INTO open_gym_mobile_pairs(id,code_hash,credential_version,expires_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash,credential_version=excluded.credential_version,expires_at=excluded.expires_at').bind(await sha(code),version,expires).run();
  return json({code,expiresAt:expires});
 }
 const revoke=path.match(/^devices\/([a-f0-9-]{36})$/);
 if(revoke&&request.method==='PATCH'){
  const input=await smallJSON(request);
  const label=typeof input?.label==='string'?input.label.trim():'';
  if(!label||label.length>40)return json({error:'设备名称须为 1–40 个字符。'},400);
  const saved=await db.prepare('UPDATE open_gym_mobile_devices SET label=? WHERE id=? AND credential_version=? AND revoked_at IS NULL AND expires_at>?').bind(label,revoke[1],version,now).run();
  return saved.meta.changes?json({ok:true}):json({error:'设备已失效。'},409);
 }
 if(revoke&&request.method==='DELETE'){await db.prepare('UPDATE open_gym_mobile_devices SET revoked_at=? WHERE id=? AND credential_version=? AND revoked_at IS NULL').bind(now,revoke[1],version).run();return json({ok:true});}
 return json({error:'Not found'},404);
}
export async function mobileIdentity(spaces,env,kind,value){
 if(!['code','token'].includes(kind)||!new RegExp(kind==='code'?'^[A-HJ-NP-Z2-9]{8}$':'^ogm_[a-f0-9]{64}$').test(value??''))return null;
 if(kind==='code'){
  const minute=Math.floor(Date.now()/60000),db=env[spaces.owner.database];
  const admitted=await db.prepare('INSERT INTO open_gym_mobile_attempts(id,minute,attempts) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET minute=excluded.minute,attempts=CASE WHEN minute=excluded.minute THEN attempts+1 ELSE 1 END WHERE minute<>excluded.minute OR attempts<30').bind(minute).run();
  if(!admitted.meta.changes)return null;
 }
 const hash=await sha(value),matches=[],now=Date.now();
 for(const [scope,binding] of Object.entries(spaces)){
  const db=env[binding.database],row=kind==='code'?await db.prepare('SELECT credential_version FROM open_gym_mobile_pairs WHERE code_hash=? AND expires_at>?').bind(hash,now).first():await db.prepare('SELECT credential_version FROM open_gym_mobile_devices WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?').bind(hash,now).first();
  if(row)matches.push({scope,version:row.credential_version});
 }
 return matches.length===1?matches[0]:null;
}
export async function redeemMobile(request,{db,scope},version){
 const {code}=await smallJSON(request),now=Date.now(),token='ogm_'+random(),id=crypto.randomUUID(),hash=await sha(code??'');
 // INSERT reads and consumes the code in one serializable D1 batch. A replay
 // cannot mint another token, even when two requests passed lookup together.
 const results=await db.batch([
  db.prepare('INSERT INTO open_gym_mobile_devices(id,token_hash,credential_version,created_at,expires_at) SELECT ?,?,credential_version,?,? FROM open_gym_mobile_pairs WHERE code_hash=? AND credential_version=? AND expires_at>? AND (SELECT COUNT(*) FROM open_gym_mobile_devices WHERE credential_version=? AND revoked_at IS NULL AND expires_at>?)<3').bind(id,await sha(token),now,Number.MAX_SAFE_INTEGER,hash,version,now,version,now),
  db.prepare('DELETE FROM open_gym_mobile_pairs WHERE code_hash=? AND EXISTS(SELECT 1 FROM open_gym_mobile_devices WHERE id=?)').bind(hash,id)
 ]);
 return results[0].meta.changes?json({token,user:{id:scope,name:'松间训练',admin:false}}):json({error:'配对码已过期或已使用。'},401);
}
export async function nativeMobile(request,ctx,version){
 const {db}=ctx,token=request.headers.get('authorization')?.replace(/^Bearer /,''),now=Date.now();
 const device=await db.prepare('SELECT id FROM open_gym_mobile_devices WHERE token_hash=? AND credential_version=? AND revoked_at IS NULL AND expires_at>?').bind(await sha(token??''),version,now).first();
 if(!device)return json({error:'手机连接已失效，请重新配对。'},401);
 const url=new URL(request.url),path=url.pathname.replace(/^\/open-gym-mobile\/api\//,'');
 const allowed=(request.method==='GET'&&['me','config','data','data/rev','media/usage','push/public-key'].includes(path))||(request.method==='POST'&&['activity','media/missing'].includes(path))||(request.method==='PUT'&&path==='data')||(['GET','PUT'].includes(request.method)&&/^media\/[a-f0-9]{64}$/.test(path));
 if(!allowed)return json({error:'手机仅可访问训练同步接口。'},403);
 let shape=null,body;
 if(request.method==='PUT'&&path==='data'){
  const input=await smallJSON(request,5*1024*1024);if(!input?.state||typeof input.state!=='object')return json({error:'训练数据无效。'},400);
  // Save the previous profile once per device, without decoding it for reports.
  await db.batch([
   db.prepare("INSERT INTO open_gym_mobile_backups(device_id,part,data) SELECT ?,-1,json_object('state',state,'revision',revision,'write_id',write_id) FROM open_gym_state WHERE id='profile' ON CONFLICT DO NOTHING").bind(device.id),
   db.prepare("INSERT INTO open_gym_mobile_backups(device_id,part,data) SELECT ?,part,data FROM open_gym_state_chunks WHERE write_id=(SELECT json_extract(data,'$.write_id') FROM open_gym_mobile_backups WHERE device_id=? AND part=-1) ON CONFLICT DO NOTHING").bind(device.id,device.id)
  ]);
  body=JSON.stringify(input);shape=payloadShape(input.state);
 }
 url.pathname='/api/open-gym/'+path;
 const headers=new Headers({'X-Private-Space':ctx.scope,Origin:url.origin,'Content-Type':request.headers.get('content-type')??'application/json'});
 const response=await handleOpenGym(new Request(url,{method:request.method,headers,...(!['GET','HEAD'].includes(request.method)?{body:body??request.body}:{})}),ctx);
 if(response.ok){await db.prepare('UPDATE open_gym_mobile_devices SET last_seen=?,received_at=COALESCE(?,received_at),shape=COALESCE(?,shape) WHERE id=?').bind(now,shape?now:null,shape?JSON.stringify(shape):null,device.id).run();}
 return response;
}
