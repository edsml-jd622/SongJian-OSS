import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

// Cloud APIs stay mocked. Optional real rclone runs only against a temporary local alias.
const offline = `
import child from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {mkdirSync,copyFileSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const spawnLocal = child.spawnSync;
globalThis.fetch = async (input,options)=>{
 const path=new URL(input).pathname;
 assert.equal(options.headers.Authorization,'Bearer fixture');
 const result=path.endsWith('/query')?[{results:[{n:1}]}]:{uuid:crypto.randomUUID()};
 return Response.json({success:true,result});
};
child.spawnSync=(exe,args,{cwd,env})=>{
 const arg=flag=>args[args.indexOf(flag)+1];
 if(exe==='tar'){
  const site=join(cwd,'SongJian','site');
  mkdirSync(site,{recursive:true});
  for(const f of ['wrangler.jsonc','wrangler.open-gym.jsonc'])copyFileSync(join(process.env.TEST_SITE,f),join(site,f));
 }else if(exe==='rclone'){
  assert.ok(['copy','check'].includes(args[0]));
  if(process.env.TEST_RCLONE){
   const root=process.env.TEST_OBJECTS;
   const key=args.find(x=>x.startsWith('fixture:'))?.slice(8);
   assert.match(key,/^[a-z0-9-]+$/);
   const bucket=join(root,key);
   if(args[0]==='copy' && args[1].startsWith('fixture:')){
    mkdirSync(join(bucket,'media'),{recursive:true});
    writeFileSync(join(bucket,'media','sample.bin'),Buffer.from([0,1,255]));
   }
   const result=spawnLocal(process.env.TEST_RCLONE,args,{cwd,windowsHide:true,stdio:'inherit',
    env:{SystemRoot:process.env.SystemRoot,RCLONE_CONFIG:join(root,'empty.conf'),
     RCLONE_CONFIG_FIXTURE_TYPE:'alias',RCLONE_CONFIG_FIXTURE_REMOTE:root}});
   assert.equal(result.status,0);
   assert.deepEqual([...readFileSync(join(args[2].startsWith('fixture:')?bucket:args[2],'media','sample.bin'))],[0,1,255]);
   return result;
  }
  if(args[1].startsWith('fixture:'))writeFileSync(join(args[2],'example.txt'),'synthetic');
  else assert.equal(readFileSync(join(args[1],'example.txt'),'utf8'),'synthetic');
 }else if(args[0]==='manage.mjs'){
  assert.ok(['install','deploy'].includes(args[1]));
  assert.equal(env.SONGJIAN_BOOTSTRAP_PASSWORD,undefined);
  if(args[1]==='deploy'){
   const c=JSON.parse(readFileSync(join(cwd,'site','wrangler.jsonc')));
   assert.ok(c.d1_databases.every(d=>d.database_id));
   assert.equal(c.d1_databases.length,c.r2_buckets.length+2);
  }
 }else if(args[0]==='scripts/bootstrap-owner.mjs'){
  assert.equal(env.SONGJIAN_BOOTSTRAP_PASSWORD,'fixture-only-password');
 }else{
  assert.equal(args[1],'d1');
  if(args[2]==='export')writeFileSync(arg('--output'),'SELECT 1;');
  else if(args.includes('--file'))assert.equal(readFileSync(arg('--file'),'utf8'),'SELECT 1;');
  else assert.match(arg('--command'),/DELETE FROM auth_sessions/);
 }
 return {status:0};
};
syncBuiltinESMExports();
`;

test('offline lifecycle: capacity, backup, upgrade, rollback, recovery and tamper detection',()=>{
 const root=mkdtempSync(join(tmpdir(),'sj-cycle-'));
 try{
  const zip=join(root,'fixture.zip');

  writeFileSync(zip,'synthetic v1');
  const state=dir=>JSON.parse(readFileSync(join(root,dir,'.local/cloud.json')));
  function invoke(dir,op,snapshot,extra={},success=true){
   const cwd=join(root,dir);
   mkdirSync(cwd,{recursive:true});
   copyFileSync('cloud.mjs',join(cwd,'cloud.mjs'));
   writeFileSync(join(cwd,'offline.mjs'),offline);
   const env={SystemRoot:process.env.SystemRoot??'',TEST_SITE:join(process.cwd(),'site'),
    CLOUDFLARE_API_TOKEN:'fixture',CLOUDFLARE_ACCOUNT_ID:'fixture',
    SONGJIAN_OWNER_EMAIL:'owner@example.test',SONGJIAN_DOMAIN:dir+'.example.test',
    SONGJIAN_RECOVERY_DOMAIN:dir+'.example.test',SONGJIAN_SLOTS:'1',SONGJIAN_MAX_SLOTS:'2',
    SONGJIAN_SOURCE_ARCHIVE:zip,SONGJIAN_BOOTSTRAP_PASSWORD:'fixture-only-password',
    SONGJIAN_SNAPSHOT:join(root,snapshot),SONGJIAN_RCLONE:'fixture',...extra};
   if(process.env.SONGJIAN_TEST_RCLONE){
    env.TEST_RCLONE=process.env.SONGJIAN_TEST_RCLONE;
    env.TEST_OBJECTS=join(root,'objects');
   }
   const r=spawnSync(process.execPath,['--import','./offline.mjs','cloud.mjs',op,'--remote'],{cwd,env,encoding:'utf8'});
   assert.equal(r.status===0,success,r.stderr);
  }
  invoke('main','init','unused');
  const first=state('main');
  assert.ok(first.initialized);
  invoke('main','scale','unused');
  assert.equal(state('main').deployedSlots,2);
  assert.deepEqual(state('main').resources.DB,first.resources.DB);
  invoke('main','backup','snapshot',{},false);
  const paused={SONGJIAN_WRITES_PAUSED:'1'};
  invoke('main','backup','snapshot',paused);
  writeFileSync(zip,'synthetic v2');
  invoke('main','upgrade','before-upgrade',paused);
  assert.notEqual(state('main').release,first.release);
  invoke('main','rollback','before-rollback',{...paused,SONGJIAN_SCHEMA_COMPATIBLE:'1'});
  assert.equal(state('main').release,first.release);
  invoke('recovery','restore','snapshot');
  assert.equal(state('recovery').deployedSlots,2);
  assert.notEqual(state('recovery').resources.DB.database_id,first.resources.DB.database_id);
  writeFileSync(join(root,'snapshot/data/DB.sql'),'changed');
  invoke('tampered','restore','snapshot',{},false);
 }finally{rmSync(root,{recursive:true,force:true})}
});
