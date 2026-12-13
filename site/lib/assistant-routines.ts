import {deviceToday,shiftMealDate} from './meal-diary';
import {normalizeWeights} from './nutrition-coach';
import {buildIntakeDays} from './nutrition-coach-server';
import {syncedWeights} from './private-assistant-data';
import {readOpenGymProfile} from './open-gym/server.mjs';
import {occursOn,taskChecked,type ScheduleEntry} from './life-organizer';
import {z} from 'zod';
export const configSchema=z.object({
 frequency:z.enum(['off','daily','weekly']),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
 zone:z.string().max(80).refine(zone=>{try{deviceToday(new Date(),zone);return true}catch{return false}}),
 topic:z.enum(['review','tasks','both']),weekday:z.number().int().min(0).max(6)
}).strict();
type Routine=z.infer<typeof configSchema>;
export const defaultRoutine:Routine={frequency:'off',time:'20:00',zone:'Europe/London',topic:'both',weekday:0};
export async function makeReport(db:D1Database,day:string,zone:string,topic:Routine['topic']){
 const lines:string[]=[];
 if(topic!=='tasks'){
  const since=shiftMealDate(day,-6);
  const [profile,meals,marks,config,health]=await Promise.all([
   readOpenGymProfile(db),
   db.prepare("SELECT * FROM records WHERE kind='meal' AND date BETWEEN ? AND ?").bind(since,day).all<Parameters<typeof buildIntakeDays>[0][number]>(),
   db.prepare('SELECT date,signature FROM nutrition_coach_days WHERE date BETWEEN ? AND ?').bind(since,day).all<{date:string;signature:string}>(),
   db.prepare('SELECT value FROM nutrition_coach_config WHERE id=1').first<string>('value'),syncedWeights(db,day,zone)
  ]);
  const gym=JSON.parse(profile?.state||'{}');
  const days=await buildIntakeDays(meals.results,new Map(marks.results.map(x=>[x.date,x.signature])),day,7,config?JSON.parse(config).dailyMeals:undefined);
  const training=new Set<string>((gym.workouts||[]).map((t:{d:string})=>t.d).filter((d:string)=>d>=since&&d<=day));
  const full=days.filter(d=>d.complete&&d.total);
  const missing=days.filter(d=>training.has(d.date)&&!d.complete&&!d.unknown);
  const points=new Map([...health,...normalizeWeights(gym.bodyweight||[],gym.unit,day)].filter(w=>w.date>=since).map(w=>[w.date,w.kg]));
  const weights=[...points].sort();
  lines.push('近 7 天记录了 '+training.size+' 天训练，饮食完整 '+full.length+' 天。'+(full.length?'完整日平均摄入 '+Math.round(full.reduce((sum,d)=>sum+d.total!.calories_kcal,0)/full.length)+' 千卡。':''));
  lines.push(weights.length>=2?'有 '+weights.length+' 天称重，首尾相差 '+(weights.at(-1)![1]-weights[0][1]).toFixed(2)+' 公斤。':'称重天数不足，暂不比较变化。');
  if(missing.length)lines.push('可补记训练日的饮食：'+missing.map(x=>x.date.slice(5)).join('、')+'。');
  else if(training.size)lines.push('训练日的饮食均已处理。');
 }
 if(topic!=='review'){
  const rows=await db.prepare("SELECT id,revision,payload FROM schedule_entries WHERE kind='task' AND local_date<=?").bind(day).all<{id:string;revision:number;payload:string}>();
  const tasks=rows.results.map(r=>({...JSON.parse(r.payload),id:r.id,revision:r.revision}) as ScheduleEntry).filter(t=>!taskChecked(t,day)&&occursOn(t,day));
  lines.push('今日未完成待办 '+tasks.length+' 项'+(tasks.length?'，包括'+tasks.slice(0,4).map(t=>t.title).join('、'):'')+'。');
 }
 return lines.join('\n');
}
const encode=(data:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const pack=(data:unknown)=>encode(new TextEncoder().encode(JSON.stringify(data)).buffer);
export async function preparePush(db:D1Database){
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']) as CryptoKeyPair;
 const value=JSON.stringify({public:encode(await crypto.subtle.exportKey('raw',pair.publicKey)),private:await crypto.subtle.exportKey('jwk',pair.privateKey)});
 await db.prepare("INSERT INTO assistant_routines(id,config,keypair) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET keypair=coalesce(keypair,excluded.keypair)").bind(JSON.stringify(defaultRoutine),value).run();
 return db.prepare("SELECT json_extract(keypair,'$.public') AS k FROM assistant_routines WHERE id=1").first<string>('k');
}
export function validPush(endpoint:string){
 try{
  const u=new URL(endpoint);
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&/^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname);
 }catch{return false}
}
async function notify(endpoint:string,keys:string,subject:string){
 if(!validPush(endpoint))throw Error('Invalid push endpoint');
 const pair=JSON.parse(keys);
 const key=await crypto.subtle.importKey('jwk',pair.private,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const token=pack({typ:'JWT',alg:'ES256'})+'.'+pack({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:new URL(subject).origin});
 const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(token));
 return fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{TTL:'3600',Authorization:'vapid t='+token+'.'+encode(signature)+', k='+pair.public},body:''});
}
export async function runRoutine(db:D1Database,now=new Date(),subject=""){
 const row=await db.prepare('SELECT * FROM assistant_routines WHERE id=1').first<{config:string;last_day:string;delivered:string;endpoint:string;keypair:string}>();
 if(!row)return;
 const c=configSchema.parse(JSON.parse(row.config));
 if(c.frequency==='off')return;
 const day=deviceToday(now,c.zone);
 const time=new Intl.DateTimeFormat('en-GB',{timeZone:c.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
 if(time<c.time||(c.frequency==='weekly'&&new Date(day+'T00:00Z').getUTCDay()!==c.weekday))return;
 if(row.last_day!==day){
  const report=await makeReport(db,day,c.zone,c.topic);
  await db.prepare('UPDATE assistant_routines SET report=?,last_day=? WHERE id=1 AND config=? AND last_day<>?').bind(report,day,row.config,day).run();
 }
 if(!row.endpoint||!row.keypair||row.delivered===day)return;
 const lock=await db.prepare('UPDATE assistant_routines SET lease_until=? WHERE id=1 AND config=? AND endpoint=? AND last_day=? AND delivered<>? AND lease_until<?').bind(+now+900000,row.config,row.endpoint,day,day,+now).run();
 if(!lock.meta.changes)return;
 const res=await notify(row.endpoint,row.keypair,subject);
 await res.body?.cancel();
 if(res.ok)await db.prepare('UPDATE assistant_routines SET delivered=? WHERE endpoint=?').bind(day,row.endpoint).run();
 else if([404,410].includes(res.status))await db.prepare('UPDATE assistant_routines SET endpoint=NULL WHERE endpoint=?').bind(row.endpoint).run();
}
