import {configuredSpaces} from './space-context.mjs';

// Slots are provisioned in both Workers. Never accept bindings from the client.
export function inviteSlots(env) {
 const slots = [];
 for (let n=1; n<=62; n++) {
  const suffix=String(n).padStart(2,'0'), key='SPACE_INVITE_'+suffix;
  const database=key+'_DB', bucket=key+'_BUCKET';
  if (!env[database] && !env[bucket]) continue;
  if (!env[database]?.prepare || !env[bucket]?.get || [env.AUTH_DB,env.SHARED_FOOD_DB].includes(env[database])) throw Error('Invalid invitation bindings');
  slots.push({id:'invite-'+suffix,database,bucket});
 }
 return slots;
}

export async function activeSpaces(env) {
 const base=configuredSpaces(env);
 if(env.WEBSITE_AUTH_ENABLED!=='1') return base;
 const slots=inviteSlots(env);
 if(!slots.length) return base;
 const members=JSON.parse(env.PRIVATE_SPACE_MEMBERS || '[]');
 const rows=(await env.AUTH_DB.prepare('SELECT i.space_id,i.email FROM space_invitations i JOIN auth_accounts a ON a.space_id=i.space_id AND a.email=i.email WHERE i.claimed_at IS NOT NULL AND a.email_verified_at>0').all()).results;
 const used=new Set([...base.map(s=>s.db),...base.map(s=>s.bucket)]);
 for(const slot of slots) {
  for(const binding of [slot.database,slot.bucket]){
   if(used.has(env[binding])) throw Error('Duplicate space binding');
   used.add(env[binding]);
  }
  if(base.some(s=>s.id===slot.id)) throw Error('Duplicate space id');
  const row=rows.find(r=>r.space_id===slot.id);
  if(row) members.push({...slot,email:row.email});
 }
 return configuredSpaces(new Proxy(env,{get(target,key){return key==='PRIVATE_SPACE_MEMBERS'?JSON.stringify(members):target[key]}}));
}
