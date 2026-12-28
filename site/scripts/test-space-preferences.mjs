import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const bundle=await build({platform:'node',format:'cjs',bundle:true,write:false,
 stdin:{resolveDir:process.cwd(),contents:"export * from './app/api/space-preferences/route';export {runWithSpace} from './lib/space-context.mjs';export {preferenceSync} from './lib/preference-sync'"},
 plugins:[{name:'fixture',setup(b){
  b.onResolve({filter:/^(cloudflare:workers|@\/app\/site-auth)$/},a=>({path:a.path,namespace:'test'}));
  b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='cloudflare:workers'?'export const env={}':'export const getSiteUser=()=>globalThis.mockUser'}))
 }}]});
const api={exports:{}};
new Function('module','exports','require',bundle.outputFiles[0].text)(api,api.exports,createRequire(import.meta.url));
const {runWithSpace,GET,POST,preferenceSync}=api.exports;
function space(id){
 const db=new DatabaseSync(':memory:');
 for(let i=0;i<2;i++)db.exec(readFileSync('drizzle/0038_space_preferences.sql','utf8'));
 return {id,email:id+'@example.invalid',db:{prepare(sql){
  const s=db.prepare(sql);
  return {all:()=>({results:s.all()}),bind:(...args)=>({run:()=>({meta:s.run(...args)})})}
 }}}
}
const a=space('test-a'),b=space('test-b'),origin='https://mock.invalid';
export async function route(account,opts={},user=account){
 globalThis.mockUser=user;
 return runWithSpace(account,()=> (opts.method==='POST'?POST:GET)(new Request(origin+'/api/space-preferences',{...opts,headers:{origin,...(!new Headers(opts.headers).has('x-private-space')?{'x-private-space':account.id}:{}),...opts.headers}})))
}
for(const value of ['songjian','animal-island','hyrule','shinobi','grand-line']){
 const account=space('theme-'+value);
 const response=await route(account,{method:'POST',body:JSON.stringify({name:'theme',expected:null,value})});
 assert.equal(response.status,200);
 assert.equal((await (await route(account)).json()).theme.value,value);
}
const post=(data,headers={})=>route(a,{method:'POST',headers,body:JSON.stringify(data)});
const theme={name:'theme',expected:null,value:'songjian'};
assert.equal((await route(a,{},b)).status,403);
assert.equal((await route(a,{},null)).status,403);
assert.equal((await post(theme,{origin:'https://other.invalid'})).status,403);
assert.equal((await post(theme,{'x-private-space':b.id})).status,403);
for(const fields of [{name:'voice'},{name:'token'},{value:'bad'},{id:b.id},{name:'navigation',value:{hidden:['overview'],order:[],mode:'scroll',pinned:['overview']}}]){
 assert.equal((await post({...theme,...fields})).status,400)
}
assert.equal((await post(theme)).status,200);
assert.equal((await post(theme)).status,409);
assert.deepEqual(await (await route(b)).json(),{});
assert.match((await route(a)).headers.get('cache-control'),/no-store/);
function device(db,cache=new Map()){
 const local={},storage={getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)};
 const holder={cache,local,offline:false};
 holder.service=preferenceSync(db.id,storage,async(_,opts)=>{
  if(holder.offline)throw Error();
  return route(db,opts)
 },(k,v)=>local[k]=v,state=>holder.state=state);
 holder.idle=async()=>{for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,2));if(holder.state?.status!=='syncing')return}throw Error('timeout')};
 return holder
}
const p=device(a),q=device(a);
await p.service.sync();await q.service.sync();
assert.equal(q.local.theme,theme.value);
p.service.change('theme','songjian');await p.idle();
q.service.change('language','en');await q.idle();
assert.equal(q.local.theme,'songjian');
await p.service.sync();assert.equal(p.local.language,'en');
q.offline=true;q.service.change('motion',true);await q.idle();
assert.equal(q.state.status,'offline');q.service.stop();
const restart=device(a,q.cache);
assert.equal(restart.local.motion,true);
await restart.service.sync();await p.service.sync();assert.equal(p.local.motion,true);
p.service.change('language','zh-CN');await p.idle();
restart.service.change('language','en');await restart.idle();
assert.equal(restart.state.conflict,'language');
restart.service.resolve('language',false);await restart.idle();
assert.equal(restart.local.language,'zh-CN');
p.service.change('language','en');await p.idle();
restart.service.change('language','zh-CN');await restart.idle();
assert.equal(restart.state.conflict,'language');restart.service.resolve('language',true);await restart.idle();
await p.service.sync();assert.equal(p.local.language,'zh-CN');
const nav={mode:'compact',order:['journal','meal'],hidden:['photo'],pinned:['overview','meal']};
p.service.change('navigation',nav);await p.idle();await restart.service.sync();
assert.deepEqual(restart.local.navigation,nav);
const other=device(b,q.cache);await other.service.sync();assert.deepEqual(other.local,{});
console.log('OK SQL migration, permissions, validation, two devices, two accounts, offline/restart, conflicts, all four settings');
export {a,b,space};
