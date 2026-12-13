// SPDX-License-Identifier: AGPL-3.0-or-later
import { stampPut } from '../../integrations/open-gym/upstream/api/sync-stamps.js';
import { isObject, dateOK, validateState, migrateLegacy, mirrorWorkout, calendarProjection } from './model.mjs';
const headers = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' };
const json = (value,status=200) => Response.json(value,{status,headers});
export const readOpenGymProfile = async db => {
 const [meta,chunks]=await db.batch([db.prepare("SELECT state,revision,write_id FROM open_gym_state WHERE id='profile'"),db.prepare('SELECT write_id,part,data FROM open_gym_state_chunks ORDER BY part')]);
 const row=meta.results[0];if(!row)return null;
 if(row.state==='@chunks')row.state=chunks.results.filter(c=>c.write_id===row.write_id).map(c=>c.data).join('');
 if(!row.state)throw Error('训练存储暂不可读，请稍后重试。');return row;
};
const view = row => ({state:row?JSON.parse(row.state):null,rev:row?.revision??0,...(row?.write_id?{wid:row.write_id}:{})});
async function body(request,max=5*1024*1024) {
 if(Number(request.headers.get('content-length'))>max)throw Error('请求超过容量。');
 const reader=request.body?.getReader();if(!reader)throw Error('请求为空。');let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('请求超过容量。');chunks.push(value);}}finally{void reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return bytes;
}
const dataBody=async r=>{if(r.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error('请求必须为JSON。');return JSON.parse(new TextDecoder().decode(await body(r)));};
const legacyDocs=async db=>(await db.prepare('SELECT id,kind,value FROM training_documents ORDER BY id').all()).results.map(r=>({...r,value:JSON.parse(r.value)}));
const mediaKey=hash=>'open-gym/uploads/'+hash+'/'+crypto.randomUUID();
const HASH=/^[a-f0-9]{64}$/;
const mediaLimits={imageMB:2,gifMB:8,videoMB:40,videoSec:60,quotaMB:200,workouts:true,days:true,sets:true};
const mimeLimit=m=>m==='image/gif'?8:m?.startsWith('image/')?2:m?.startsWith('video/')?40:0;
const allowed=new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm']);
function signature(b,mime){const ascii=(o,n)=>String.fromCharCode(...b.slice(o,o+n));const at=(...v)=>v.every((x,i)=>b[i]===x);
 return mime==='image/jpeg'?at(255,216,255):mime==='image/png'?at(137,80,78,71,13,10,26,10):mime==='image/gif'?['GIF87a','GIF89a'].includes(ascii(0,6)):mime==='image/webp'?ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP':mime==='video/webm'?at(26,69,223,163):ascii(4,4)==='ftyp'&&(mime==='video/quicktime'?ascii(8,4)==='qt  ':['isom','iso2','mp41','mp42','avc1','M4V ','MSNV','dash'].includes(ascii(8,4)));}
async function usage(db){const r=await db.prepare('SELECT COALESCE(SUM(bytes),0) AS bytes,COUNT(*) AS files FROM open_gym_media').first();return {bytes:r.bytes,files:r.files,quotaBytes:200*1024*1024};}
/**
 * @param {D1Database} db
 * @param {{state:any,baseRev:number,baseWid?:string|null,stamped?:boolean}} input
 * @param {{migration?:any,assistantEdit?:null|{jobId:string,undo:boolean,snapshot?:(previous:any,current:any)=>Promise<unknown>,validate?:(state:any)=>boolean}}} [options]
 */
export async function putState(db,input,{migration=null,assistantEdit=null}={}) {
 const old=await readOpenGymProfile(db),current=old?JSON.parse(old.state):null;
 if(!Number.isSafeInteger(input.baseRev)||input.baseRev<0||input.baseRev!==(old?.revision??0)||(old&&input.baseWid!==old.write_id))return json({error:'另一设备已修改训练，请同步后重试。',...view(old)},409);
 if(migration&&await db.prepare('SELECT id FROM open_gym_legacy_import WHERE id=1').first())return json({error:'原训练已导入，不能重复导入。'},409);
 const state=structuredClone(validateState(input.state));
 // A reset generation cannot travel backwards when another device later merges.
 if((Number(current?.resetAt)||0)>(Number(state.resetAt)||0)){state.resetAt=current.resetAt;if(current.resetIds)state.resetIds=current.resetIds;}
 const report={};stampPut(current,state,{overRead:true,stamped:input.stamped===true,report});validateState(state);
 const acknowledged=(old?.revision??0)+1,rev=acknowledged+(report.changed?1:0),wid=crypto.randomUUID();state._rev=rev;state._wid=wid;
 state._wids=[...(current?._wids??[]),...(current?._wid?[current._wid]:[])].filter(x=>typeof x==='string').slice(-64);
 const serialized=JSON.stringify(state);if(new TextEncoder().encode(serialized).byteLength>5*1024*1024)return json({error:'训练数据超过5MiB。'},413);
 const stamp=new Date().toISOString();
 // The assistant receipt and gym state must succeed in the same D1 batch.
 const jobGuard=assistantEdit?" AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND "+
  (assistantEdit.undo?"json_type(result,'$.editUndo')='object' AND json_extract(result,'$.editUndo.undoneAt') IS NULL":"json_extract(result,'$.appliedAt') IS NULL")+")":"";
 if(assistantEdit&&(!old||(assistantEdit.undo&&!assistantEdit.validate(state))))return json({error:'健身记录已更新，请重新核对。'},409);
 const statements=[old?db.prepare("UPDATE open_gym_state SET state=?,revision=?,write_id=?,updated_at=? WHERE id='profile' AND revision=? AND write_id=?"+jobGuard).bind('@chunks',rev,wid,stamp,old.revision,old.write_id,...(assistantEdit?[assistantEdit.jobId,Date.now()]:[])):db.prepare("INSERT INTO open_gym_state(id,state,revision,write_id,updated_at) VALUES('profile',?,?,?,?) ON CONFLICT(id) DO NOTHING").bind('@chunks',rev,wid,stamp)];
 const guard="EXISTS(SELECT 1 FROM open_gym_state WHERE id='profile' AND write_id=?)";
 // At most 400,000 UTF-16 units (~1.2 MB UTF-8), safely below D1's
 // 2,000,000-byte row limit. A profile still has upstream's 5 MiB total cap.
 for(let at=0,part=0;at<serialized.length;part++){let end=Math.min(serialized.length,at+400000);if(end<serialized.length&&/[\uD800-\uDBFF]/.test(serialized[end-1]))end--;statements.push(db.prepare(`INSERT INTO open_gym_state_chunks(write_id,part,data) SELECT ?,?,? WHERE ${guard}`).bind(wid,part,serialized.slice(at,end),wid));at=end;}
 statements.push(db.prepare(`DELETE FROM open_gym_state_chunks WHERE write_id<>? AND ${guard}`).bind(wid,wid));
 if(migration)statements.push(db.prepare(`INSERT INTO open_gym_legacy_import(id,imported_at) SELECT 1,? WHERE ${guard}`).bind(stamp,wid));
 const oldLinks=(await db.prepare('SELECT workout_id,record_id,legacy FROM open_gym_links').all()).results;
 const links=new Map(oldLinks.map(x=>[x.workout_id,x.record_id]));
 const previous=new Map((current?.workouts??[]).map(w=>[w.id,JSON.stringify(mirrorWorkout(w))]));
 for(const x of migration?.links??[])links.set(x.workoutId,x.recordId);
 for(const w of state.workouts){const id=links.get(w.id)??'opengym-'+crypto.randomUUID(),m=mirrorWorkout(w);
  if(!migration&&links.has(w.id)&&previous.get(w.id)===JSON.stringify(m))continue;
  statements.push(db.prepare(`INSERT INTO open_gym_links(workout_id,record_id,legacy) SELECT ?,?,? WHERE ${guard} ON CONFLICT(workout_id) DO NOTHING`).bind(w.id,id,migration?1:0,wid));
  const detail={notes:m.notes,minutes:m.minutes,openGym:m.openGym};
  statements.push(db.prepare(`INSERT INTO records(id,kind,title,date,status,detail,image_id,published,created_at) SELECT ?,'fitness',?,?,'已完成',?,NULL,0,? WHERE ${guard} AND EXISTS(SELECT 1 FROM open_gym_links WHERE workout_id=? AND record_id=?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,date=excluded.date,status=excluded.status,detail=json_set(records.detail,'$.notes',json_extract(excluded.detail,'$.notes'),'$.minutes',json_extract(excluded.detail,'$.minutes'),'$.openGym',json_extract(excluded.detail,'$.openGym')) WHERE records.kind='fitness'`).bind(id,m.title,m.date,JSON.stringify(detail),stamp,wid,w.id,id));
 }
 const retained=new Set(state.workouts.map(w=>w.id));
 for(const link of oldLinks)if(!retained.has(link.workout_id)){
  statements.push(db.prepare(`DELETE FROM records WHERE id=? AND kind='fitness' AND ${guard}`).bind(link.record_id,wid));
  statements.push(db.prepare(`DELETE FROM open_gym_links WHERE workout_id=? AND ${guard}`).bind(link.workout_id,wid));
 }
 // D1 limits bind variables per statement, not the number of small statements in
 // an atomic batch. All mirror mutations are gated by the accepted CAS write.
 if(assistantEdit){
  const update=assistantEdit.undo?"json_set(result,'$.editUndo.undoneAt',?)":"json_set(result,'$.appliedAt',?,'$.editUndo',json(?))";
  const snapshot=assistantEdit.undo?[]:[JSON.stringify(await assistantEdit.snapshot(current,state))];
  statements.push(db.prepare(`UPDATE private_assistant_jobs SET result=${update} WHERE id=? AND ${guard}`)
   .bind(Date.now(),...snapshot,assistantEdit.jobId,wid));
 }
 const results=await db.batch(statements);
 if(!results[0].meta.changes)return json({error:'保存冲突，本机改动保留。',...view(await readOpenGymProfile(db))},409);
 return json({ok:true,rev:acknowledged,ts:state._ts??null,wid,...(migration?{summary:migration.summary}:{})});
}
export async function handleOpenGym(request,{db,bucket,scope}) {
 const path=new URL(request.url).pathname.replace(/^\/api\/open-gym\/?/,'');const method=request.method;
 // Required even for reads: a previously opened friend's tab cannot become the
 // newly signed-in person's client or upload its cached data to that person.
 if(request.headers.get('X-Private-Space')!==scope)return json({error:'训练空间已改变，请刷新松间。'},409);
 if(!['GET','HEAD'].includes(method)&&request.headers.get('origin')!==new URL(request.url).origin)return json({error:'请求来源无效。'},403);
 try{
  if(path==='me'&&method==='GET')return json({user:{id:scope,name:'松间训练',admin:false}});
  if(path==='config'&&method==='GET')return json({allow_guest:false,invite_only:true,default_lang:'zh',media:mediaLimits,coach:null});
  if(path==='data'&&method==='GET')return json(view(await readOpenGymProfile(db)));
  if(path==='calendar'&&method==='GET'){const month=new URL(request.url).searchParams.get('month');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month??''))return json({error:'月份无效。'},400);const row=await readOpenGymProfile(db);return json(calendarProjection(row?JSON.parse(row.state):null,month));}
  if(path==='data/rev'&&method==='GET'){const r=await db.prepare("SELECT revision,write_id FROM open_gym_state WHERE id='profile'").first();return json({rev:r?.revision??0,...(r?.write_id?{wid:r.write_id}:{})});}
  if(path==='data'&&method==='PUT')return await putState(db,await dataBody(request));
  if(path==='legacy'&&method==='GET'){
   const docs=await legacyDocs(db),r=await db.prepare('SELECT id FROM open_gym_legacy_import WHERE id=1').first();return json({available:!r,actions:docs.filter(d=>d.kind==='action').length,templates:docs.filter(d=>d.kind==='template').length,workouts:docs.filter(d=>d.kind==='session'&&d.value.state==='completed').length,active:docs.some(d=>d.kind==='session'&&d.value.state==='active')});
  }
  if(path==='legacy/import'&&method==='POST'){
   const input=await dataBody(request);if(!dateOK(input.today)||input.confirm!==true)return json({error:'请先预览并确认导入。'},400);
   if(await db.prepare('SELECT id FROM open_gym_legacy_import WHERE id=1').first())return json({error:'原训练已导入，不能重复导入。'},409);
   const originalDocuments=await legacyDocs(db);
   const simpleRecords=(await db.prepare("SELECT id,title,date,status,detail,created_at FROM records WHERE kind='fitness' AND json_extract(detail,'$.training') IS NULL AND json_extract(detail,'$.openGym') IS NULL").all()).results;
   const migration=migrateLegacy(originalDocuments,input.today,simpleRecords);
   const current=await readOpenGymProfile(db);let state=migration.state;
   if(current){const own=JSON.parse(current.state);if(own.active)return json({error:'请先结束openGym正在进行的训练。'},409);state={...own,customEx:[...(own.customEx??[]),...state.customEx],routines:[...own.routines,...state.routines],workouts:[...own.workouts,...state.workouts],week:Object.keys(own.week??{}).length?own.week:state.week,songjianLegacy:{...state.songjianLegacy,week:state.week}};}
   const backupKey='open-gym/legacy-import/'+crypto.randomUUID()+'.json';
   await bucket.put(backupKey,new TextEncoder().encode(JSON.stringify({version:1,profile:current?JSON.parse(current.state):null,documents:originalDocuments,records:simpleRecords})),{httpMetadata:{contentType:'application/json'}});
   state.songjianLegacy.backupKey=backupKey;
   return await putState(db,{state,baseRev:current?.revision??0,baseWid:current?.write_id,stamped:false},{migration});
  }
  if(path==='activity'&&method==='POST')return json({ok:true});
  if(path==='push/public-key'&&method==='GET')return json({key:null});
  if(path==='media/usage'&&method==='GET')return json({usage:await usage(db)});
  if(path==='media/missing'&&method==='POST'){
   const input=await dataBody(request);if(!Array.isArray(input.hashes)||input.hashes.length>500||input.hashes.some(h=>!HASH.test(h)))return json({error:'素材标识无效。'},400);
   const found=new Set((await db.prepare('SELECT hash FROM open_gym_media WHERE hash IN (SELECT value FROM json_each(?))').bind(JSON.stringify(input.hashes)).all()).results.map(r=>r.hash));const missing=input.hashes.filter(h=>!found.has(h));
   return json({missing,usage:await usage(db)});
  }
  const match=path.match(/^media\/([a-f0-9]{64})$/);
  if(match&&method==='GET'){
   const metadata=await db.prepare('SELECT mime,bytes,object_key FROM open_gym_media WHERE hash=?').bind(match[1]).first();if(!metadata)return json({error:'素材不存在。',code:'media-missing'},404);
   const item=await bucket.get(metadata.object_key);if(!item)return json({error:'素材暂不可读。',code:'media-missing'},404);
   return new Response(item.body,{headers:{...headers,'Content-Type':metadata.mime,'Content-Length':String(metadata.bytes)}});
  }
  if(match&&method==='PUT'){
   const hash=match[1],mime=request.headers.get('content-type')?.split(';')[0];
   if(!allowed.has(mime))return json({error:'不支持此素材格式。'},415);
   if(await db.prepare('SELECT hash FROM open_gym_media WHERE hash=?').bind(hash).first())return json({ok:true,usage:await usage(db)});
   const bytes=await body(request,mimeLimit(mime)*1024*1024);if(!bytes.length||!signature(bytes,mime))return json({error:'素材类型与内容不符。'},415);
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(digest!==hash)return json({error:'素材校验失败。'},400);
   // R2 upload is private. Quota admission is atomic in the per-space D1 table.
   const key=mediaKey(hash);await bucket.put(key,bytes,{httpMetadata:{contentType:mime}});
   let admitted;try{admitted=await db.prepare('INSERT INTO open_gym_media(hash,mime,bytes,object_key,created_at) SELECT ?,?,?,?,? WHERE (SELECT COALESCE(SUM(bytes),0) FROM open_gym_media)+?<=? ON CONFLICT(hash) DO NOTHING').bind(hash,mime,bytes.length,key,new Date().toISOString(),bytes.length,200*1024*1024).run();}catch(error){await bucket.delete(key);throw error;}
   if(!admitted.meta.changes){await bucket.delete(key);if(!await db.prepare('SELECT hash FROM open_gym_media WHERE hash=?').bind(hash).first())return json({error:'训练素材空间已满。',code:'quota'},413);}
   return json({ok:true,usage:await usage(db)});
  }
  if(path==='media/sweep'&&method==='POST'){
   const row=await readOpenGymProfile(db);if(!row)return json({ok:true,removed:0,freedBytes:0,usage:await usage(db)});
   const referenced=new Set(),queue=[JSON.parse(row.state)];while(queue.length){const v=queue.pop();if(typeof v==='string'&&HASH.test(v))referenced.add(v);else if(v&&typeof v==='object')queue.push(...Object.values(v));}
   const cutoff=new Date(Date.now()-72*3600000).toISOString();
   const old=(await db.prepare('SELECT hash,bytes,object_key FROM open_gym_media WHERE created_at<?').bind(cutoff).all()).results.filter(r=>!referenced.has(r.hash));
   let removed=0,freedBytes=0;
   if(old.length){const deleted=await db.batch(old.map(r=>db.prepare("DELETE FROM open_gym_media WHERE hash=? AND object_key=? AND EXISTS(SELECT 1 FROM open_gym_state WHERE id='profile' AND write_id=?)").bind(r.hash,r.object_key,row.write_id)));for(let i=0;i<old.length;i++)if(deleted[i].meta.changes){await bucket.delete(old[i].object_key);removed++;freedBytes+=old[i].bytes;}}
   return json({ok:true,removed,freedBytes,usage:await usage(db)});
  }
  // Accounts, pairing, AI credentials, outbound webhooks and deletion remain
  // governed by SongJian. Never turn these upstream settings into false success.
  return json({error:'此功能由松间管理；当前未启用。',code:'songjian-managed'},404);
 }catch(error){return json({error:error instanceof Error?error.message:'训练暂不可用。'},400);}
}
