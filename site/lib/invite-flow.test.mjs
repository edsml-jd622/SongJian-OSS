import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
import {handleWebsiteAuth} from './website-auth.mjs';
import {activeSpaces} from './invite-spaces.mjs';

test('registration requires a valid invitation, browser cookie and verified identity',async()=>{
 const sql=new DatabaseSync(':memory:');
 const migrations=new URL('../auth-migrations/',import.meta.url);
 for(const name of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,migrations),'utf8'));
 const db={
  prepare(query){
   const statement=sql.prepare(query);
   let args=[];
   return {bind(...v){args=v;return this},first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>({meta:statement.run(...args)})};
  },
  batch(items){
   sql.exec('BEGIN');
   try{const result=items.map(s=>s.run());sql.exec('COMMIT');return result}
   catch(e){sql.exec('ROLLBACK');throw e}
  }
 };
 const env={WEBSITE_AUTH_ENABLED:'1',AUTH_DB:db,SONGJIAN_OWNER_EMAIL:'owner@example.test',DB:{},BUCKET:{},SPACE_INVITE_01_DB:{prepare(){}},SPACE_INVITE_01_BUCKET:{get(){}}};
 const origin='https://demo.example.test';
 const spaces=await activeSpaces(env);
 const code=randomBytes(32).toString('base64url');
 sql.prepare("INSERT INTO space_invitations(id,space_id,code_hash,expires_at) VALUES('test','invite-01',?,?)").run(createHash('sha256').update(code).digest('hex'),Date.now()+60000);
 const register=value=>handleWebsiteAuth(new Request(origin+'/auth/register',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({code:value})}),env,spaces,null);
 assert.equal((await register('invalid')).status,400);
 const start=await register(code);
 assert.equal(start.status,200);
 const cookie=start.headers.get('set-cookie').split(';')[0];
 const {location}=await start.json();
 assert.ok(location.startsWith('/signin?state='));
 assert.ok(!location.includes(code));
 const identity={email:'guest@example.test'};
 const callback=(id,c)=>handleWebsiteAuth(new Request(origin+location,{headers:{cookie:c}}),env,spaces,id);
 assert.equal((await callback(null,cookie)).status,400);
 assert.equal((await callback(identity,'')).status,400);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM auth_accounts').get().n,0);
 const response=await callback(identity,cookie);
 assert.equal(response.headers.get('location'),'/account/password');
 assert.equal((await callback(identity,cookie)).status,400);
 assert.equal((await register(code)).status,400);
 const guest=(await activeSpaces(env))[1];
 assert.equal(guest.email,identity.email);
 assert.equal(guest.db,env.SPACE_INVITE_01_DB);
 assert.equal(guest.bucket,env.SPACE_INVITE_01_BUCKET);
 const registered=await activeSpaces(env);
 const cookies=res=>res.headers.getSetCookie().map(c=>c.split(';')[0]).filter(c=>!c.endsWith('=')).join('; ');
 const confirmed=cookies(response);
 const status=async (cookie,now=Date.now())=>{
  const res=await handleWebsiteAuth(new Request(origin+'/auth/status',{headers:{cookie}}),env,registered,null,now);
  assert.equal(res.status,200);
  return res.json();
 };
 assert.deepEqual(await status(confirmed),{authenticated:true,email:identity.email,canSetPassword:true});
 assert.equal((await status(confirmed,Date.now()+301000)).canSetPassword,false);
 const password=randomBytes(24).toString('base64url');
 const set=()=>handleWebsiteAuth(new Request(origin+'/auth/password/set',{method:'POST',headers:{cookie:confirmed,origin,'Content-Type':'application/json'},body:JSON.stringify({password,confirmPassword:password})}),env,registered,null);
 const saved=await set();
 assert.equal(saved.status,200);
 assert.equal((await set()).status,403);
 assert.equal((await status(confirmed)).authenticated,false);
 assert.deepEqual(await status(cookies(saved)),{authenticated:true,email:identity.email,canSetPassword:false});
 sql.close();
});
