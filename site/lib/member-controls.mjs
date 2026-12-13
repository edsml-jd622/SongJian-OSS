import {report,setLimits} from './api-costs.mjs';
export async function controls(env){
 if(env.SPACE_CONTROLS!=='1')return new Map();
 const rows=await env.AUTH_DB.prepare('SELECT * FROM space_controls').all();
 return new Map(rows.results.map(r=>[r.space_id,r]));
}
export function enabledSpaces(spaces,states){
 return spaces.filter(s=>!states.has(s.id)||states.get(s.id).state==='active');
}
export async function manageMembers({env,session,data,spaces,now,json}){
 const id=session.space_id,db=env.AUTH_DB;
 const states=await controls(env),self=spaces.find(s=>s.id===id);
 const deny=()=>json({error:'此操作不可用。'},403);
 if(!self||env.SPACE_CONTROLS!=='1'||(states.has(id)&&states.get(id).state!=='active'))return deny();
 if(data.action==='costs'){
  if(!self.owner||id!=='owner'||(data.target!=='*'&&!spaces.some(s=>s.id===data.target)))return deny();
  if(data.save===true)await setLimits(db,data.target,data.daily,data.monthly);
  const key=!!env.OPENAI_DIRECT_KEY;
  return json({...await report(db,data.target),chat:key?env.API_CHAT_MODE:'off',voice:key&&env.API_VOICE_DIRECT==='1'&&!!env.DIRECT_VOICE});
 }
 if(data.action==='list'){
  if(!self.owner)return json({members:[]});
  return json({members:spaces.filter(s=>!['purging','closed'].includes(states.get(s.id)?.state)).map(s=>({id:s.id,email:s.email,enabled:states.get(s.id)?.state!=='disabled',ai:states.get(s.id)?.ai!==0}))});
 }
 let target=data.target;
 const deleting=data.action==='close';
 if(deleting){
  if(self.owner||data.confirm!==self.email||session.method!=='email'||now-session.created_at>300000||session.created_at>now)return json({error:'请在邮箱验证登录后的五分钟内输入账号邮箱确认注销。'},403);
  target=id;
 }else if(!self.owner||data.action!=='change'||typeof data.enabled!=='boolean'||typeof data.ai!=='boolean')return deny();
 if(!spaces.some(s=>s.id===target&&!s.owner)||['purging','closed'].includes(states.get(target)?.state))return deny();
 const state=deleting?'purging':data.enabled?'active':'disabled';
 const batch=[db.prepare("INSERT INTO space_controls(space_id,state,ai,changed) VALUES(?,?,?,?) ON CONFLICT(space_id) DO UPDATE SET state=excluded.state,ai=excluded.ai,changed=excluded.changed WHERE space_controls.state IN ('active','disabled')").bind(target,state,Number(!!data.ai),now)];
 if(state!=='active'){
  batch.push(db.prepare('UPDATE auth_accounts SET credential_version=credential_version+1 WHERE space_id=?').bind(target),
   db.prepare('DELETE FROM auth_sessions WHERE space_id=?').bind(target),db.prepare('DELETE FROM auth_grants WHERE space_id=?').bind(target));
 }
 const result=await db.batch(batch);
 return result[0].meta.changes?json({ok:true}):deny();
}
export async function cleanupSpaces(env,spaces,states,now=Date.now()){
 for(const [id,row] of states){
  if(row.state!=='purging'||now-row.changed<600000)continue;
  const s=spaces.find(s=>s.id===id);
  if(!s||s.owner||s.db===env.DB||s.bucket===env.BUCKET||!s.bucket||!s.db||s.db===env.AUTH_DB||s.db===env.SHARED_FOOD_DB)throw Error('Invalid cleanup target');
  const page=await s.bucket.list({limit:500});
  if(page.objects.length){await s.bucket.delete(page.objects.map(o=>o.key));continue}
  if(page.truncated)continue;
  const tables=(await s.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name NOT IN ('d1_migrations','__drizzle_migrations')").all()).results;
  if(!tables.every(t=>/^[a-zA-Z0-9_]+$/.test(t.name)))throw Error('Invalid table');
  await s.db.batch([s.db.prepare('PRAGMA defer_foreign_keys=ON'),...tables.map(t=>s.db.prepare('DELETE FROM "'+t.name+'"'))]);
  await env.AUTH_DB.batch([
   env.AUTH_DB.prepare('DELETE FROM auth_accounts WHERE space_id=?').bind(id),
   env.AUTH_DB.prepare('UPDATE space_invitations SET email=NULL,claim_nonce=NULL WHERE space_id=?').bind(id),
   env.AUTH_DB.prepare("UPDATE space_controls SET state='closed' WHERE space_id=? AND state='purging'").bind(id)
  ]);
 }
}
