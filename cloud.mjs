import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync,readdirSync,copyFileSync,readSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
const root=fileURLToPath(new URL('.',import.meta.url)),e=process.env;
const local=join(root,'.local'),stateFile=join(local,'cloud.json');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
function save(p,v){
 const tmp=p+'.'+randomBytes(6).toString('hex');
 writeFileSync(tmp,JSON.stringify(v,null,2),{mode:0o600,flag:'wx'});renameSync(tmp,p);
}
function run(cmd,args,cwd,extra={}){
 const env={...e};delete env.SONGJIAN_BOOTSTRAP_PASSWORD;
 const r=spawnSync(cmd,args,{cwd,env:{...env,...extra},stdio:'inherit',windowsHide:true});
 if(r.status!==0)throw Error('Command failed: '+cmd);
}
export function layout(n){
 if(!Number.isInteger(n)||n<0||n>62)throw Error('Invalid slot count');
 const db=['DB','AUTH_DB','SHARED_FOOD_DB'],r2=['BUCKET'],spaces={owner:{database:'DB',bucket:'BUCKET'}};
 for(let i=1;i<=n;i++){
  const suffix=String(i).padStart(2,'0'),prefix='SPACE_INVITE_'+suffix;
  const database=prefix+'_DB',bucket=prefix+'_BUCKET';
  db.push(database);r2.push(bucket);spaces['invite-'+suffix]={database,bucket};
 }
 return {db,r2,spaces};
}
export function configs(main,gym,s){
 const {db,r2,spaces}=layout(s.slots);
 main.name=s.name;gym.name=s.name+'-open-gym';main.services[0].service=gym.name;
 main.routes=[{pattern:s.domain,custom_domain:true}];
 Object.assign(main.vars,{SONGJIAN_OWNER_EMAIL:s.email,SONGJIAN_SITE_URL:'https://'+s.domain},s.vars);
 main.d1_databases=db.map(binding=>({binding,...s.resources[binding],migrations_dir:binding==='AUTH_DB'?'auth-migrations':binding==='SHARED_FOOD_DB'?'shared-food-migrations':'drizzle'}));
 main.r2_buckets=r2.map(binding=>({binding,...s.resources[binding]}));
 gym.d1_databases=main.d1_databases.filter(x=>x.migrations_dir==='drizzle');
 gym.r2_buckets=main.r2_buckets;
 gym.vars.OPEN_GYM_SPACES=JSON.stringify(spaces);
 return {main,gym};
}
async function api(s,path,body){
 const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+s.account+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(60000),redirect:'error'});
 const data=await r.json();if(!r.ok||!data.success)throw Error(path+' failed '+r.status+' '+data.errors?.[0]?.code);
 return data.result;
}
async function provision(s){
 const {db,r2}=layout(s.slots);
 for(const key of [...db,...r2]){
  if(s.resources[key])continue;
  const name=s.name+'-'+key.toLowerCase().replaceAll('_','-');
  if(db.includes(key)){
   const result=await api(s,'/d1/database',{name});
   if(!result.uuid)throw Error('Missing D1 identifier');
   s.resources[key]={database_name:name,database_id:result.uuid};
  }else{
   await api(s,'/r2/buckets',{name});s.resources[key]={bucket_name:name};
  }
  save(stateFile,s);
 }
}
function hash(file){
 const digest=createHash('sha256'),fd=openSync(file,'r'),buf=Buffer.alloc(1024*1024);
 try{let n;while((n=readSync(fd,buf))>0)digest.update(buf.subarray(0,n));return digest.digest('hex')}
 finally{closeSync(fd)}
}
function stage(s,version){
 const archive=version?join(local,version+'.zip'):resolve(e.SONGJIAN_SOURCE_ARCHIVE||'');
 if(version&&(!/^[a-f0-9]{64}$/.test(version)||hash(archive)!==version))throw Error('Release hash mismatch');
 if(!archive.endsWith('.zip')||!existsSync(archive))throw Error('Set SONGJIAN_SOURCE_ARCHIVE to the trusted SongJian release ZIP');
 const folder=join(local,'release-'+hash(archive).slice(0,16)),cwd=join(folder,'SongJian');
 if(!existsSync(cwd)){
  mkdirSync(folder,{recursive:true});
  run('tar',['-xf',archive],folder);
 }
 if(!existsSync(join(folder,'installed'))){
  run(process.execPath,['manage.mjs','install'],cwd);
  save(join(folder,'installed'),true);
 }
 const saved=join(local,hash(archive)+'.zip');
 if(!existsSync(saved))copyFileSync(archive,saved);
 return {cwd,archive};
}
function configure(s,cwd){
 const path=join(cwd,'site');
 const {main,gym}=configs(read(join(path,'wrangler.jsonc')),read(join(path,'wrangler.open-gym.jsonc')),s);
 save(join(path,'wrangler.jsonc'),main);save(join(path,'wrangler.open-gym.jsonc'),gym);
}
async function deploy(s,build){
 const {cwd,archive}=build;
 configure(s,cwd);
 run(process.execPath,['manage.mjs','deploy','--remote'],cwd,{SONGJIAN_SOURCE_ARCHIVE:archive,SONGJIAN_PUBLIC_RELEASE:'1'});
 if(!s.initialized){
  run(process.execPath,['scripts/bootstrap-owner.mjs','--remote'],join(cwd,'site'),{SONGJIAN_OWNER_EMAIL:s.email,SONGJIAN_BOOTSTRAP_PASSWORD:e.SONGJIAN_BOOTSTRAP_PASSWORD});
  s.initialized=true;
 }
 if(s.release&&s.release!==hash(archive))s.previous=s.release;
 s.release=hash(archive);s.deployedSlots=s.slots;save(stateFile,s);
}
export function nextSize(slots,taken,reserve,max){
 if(![slots,taken,reserve,max].every(Number.isInteger)||slots<0||taken<0||taken>slots||reserve<1||max<slots||max>62)throw Error('Invalid pool bounds');
 return Math.max(slots,Math.min(max,taken+reserve));
}
function tools(cwd){
 const site=join(cwd,'site');
 return {
  wr:(...args)=>run(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],site),
  r2:(...args)=>run('rclone',args,site)
 };
}
function remote(bucket){
 if(!/^[A-Za-z][A-Za-z0-9_-]*$/.test(e.SONGJIAN_RCLONE||''))throw Error('Configure an R2 rclone remote');
 return e.SONGJIAN_RCLONE+':'+bucket;
}
function inventory(dir){
 const result={};
 for(const item of readdirSync(dir,{recursive:true,withFileTypes:true})){
  if(item.isSymbolicLink())throw Error('Links not allowed');
  if(!item.isFile())continue;
  const name=join(item.parentPath,item.name);
  result[name.slice(dir.length+1).replaceAll('\\','/')]=hash(name);
 }
 return Object.fromEntries(Object.entries(result).sort(([a],[b])=>a.localeCompare(b)));
}
function backup(s,dest){
 if(e.SONGJIAN_WRITES_PAUSED!=='1')throw Error('Pause writes before snapshot');
 if(dest.toLowerCase().startsWith(root.toLowerCase()))throw Error('Store snapshots outside the project');
 if(existsSync(dest))throw Error('Choose a new snapshot folder');
 const {cwd}=stage(s,s.release);configure(s,cwd);
 const {wr,r2}=tools(cwd),{db,r2:buckets}=layout(s.slots);
 const data=join(dest,'data');mkdirSync(data,{recursive:true,mode:0o700});
 for(const id of db)wr('d1','export',id,'--remote','--output',join(data,id+'.sql'));
 for(const id of buckets){
  const source=remote(s.resources[id].bucket_name),out=join(data,id);
  mkdirSync(out);r2('copy',source,out);r2('check',source,out,'--download');
 }
 copyFileSync(join(local,s.release+'.zip'),join(data,'release.zip'));
 save(join(dest,'snapshot.json'),{slots:s.slots,release:s.release,files:inventory(data)});
 console.log('Verified snapshot',dest);
}
async function restore(s,src){
 const manifest=read(join(src,'snapshot.json')),data=join(src,'data');
 if(JSON.stringify(inventory(data))!==JSON.stringify(manifest.files)||hash(join(data,'release.zip'))!==manifest.release)throw Error('Invalid snapshot');
 if(existsSync(stateFile))throw Error('Use a fresh installation and recovery hostname');
 const {db,r2:buckets}=layout(manifest.slots);
 s.slots=manifest.slots;s.initialized=true;s.recovery=true;
 save(stateFile,s);
 const archive=join(local,manifest.release+'.zip');
 copyFileSync(join(data,'release.zip'),archive);
 const build=stage(s,manifest.release);
 await provision(s);configure(s,build.cwd);
 const {wr,r2}=tools(build.cwd);
 for(const id of db)wr('d1','execute',id,'--remote','--file',join(data,id+'.sql'),'--yes');
 wr('d1','execute','AUTH_DB','--remote','--command','DELETE FROM auth_sessions; DELETE FROM auth_grants; DELETE FROM auth_flows;','--yes');
 for(const id of buckets){
  const out=remote(s.resources[id].bucket_name),source=join(data,id);
  r2('copy',source,out);r2('check',source,out,'--download');
 }
 if(e.SONGJIAN_RECOVERY_DOMAIN!==s.domain)throw Error('Recovery domain mismatch');
 delete s.recovery;await deploy(s,build);
}
async function main(){
 const [op,confirm]=process.argv.slice(2);
 const s=existsSync(stateFile)?read(stateFile):{name:'sj-'+randomBytes(6).toString('hex'),account:e.CLOUDFLARE_ACCOUNT_ID,domain:e.SONGJIAN_DOMAIN,email:e.SONGJIAN_OWNER_EMAIL,slots:Number(e.SONGJIAN_SLOTS||0),resources:{},vars:{}};
 const plan=layout(s.slots);
 if(op==='plan'){console.log({workers:2,databases:plan.db.length,buckets:plan.r2.length,slots:s.slots});return}
 if(confirm!=='--remote'||!e.CLOUDFLARE_API_TOKEN||!s.account||s.account!==e.CLOUDFLARE_ACCOUNT_ID||!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(s.domain||'')||!/^\S+@\S+\.\S+$/.test(s.email||''))throw Error('Check account, API token, email, domain and --remote');
 if(op==='restore'){
  if(e.SONGJIAN_RECOVERY_DOMAIN!==s.domain||!e.SONGJIAN_SNAPSHOT)throw Error('Supply new recovery domain and snapshot');
  return restore(s,resolve(e.SONGJIAN_SNAPSHOT));
 }
 if(s.recovery)throw Error('Incomplete recovery');
 if(s.initialized&&s.slots!==s.deployedSlots&&op!=='scale')throw Error('Resume the pending scale first');
 if(s.initialized){
  if(op==='scale'){
   const response=await api(s,'/d1/database/'+s.resources.AUTH_DB.database_id+'/query',{sql:'SELECT count(*) n FROM space_invitations WHERE claimed_at IS NOT NULL OR (revoked_at IS NULL AND expires_at>?)',params:[Date.now()]});
   const next=nextSize(s.slots,response[0].results[0].n,Number(e.SONGJIAN_SPARE||1),Number(e.SONGJIAN_MAX_SLOTS));
   if(next===s.deployedSlots)return console.log('Capacity sufficient');
   s.slots=next;save(stateFile,s);
   await provision(s);return deploy(s,stage(s,s.release));
  }
  if(!['backup','upgrade','rollback'].includes(op)||!e.SONGJIAN_SNAPSHOT)throw Error('Specify backup, upgrade or rollback and SONGJIAN_SNAPSHOT');
  if(op==='rollback'&&!s.previous)throw Error('No previous version');
  backup(s,resolve(e.SONGJIAN_SNAPSHOT));
  if(op==='backup')return;
  const build=stage(s,op==='rollback'?s.previous:null);
  if(op==='rollback'&&e.SONGJIAN_SCHEMA_COMPATIBLE!=='1')throw Error('Verify schema compatibility or restore into a new instance');
  return deploy(s,build);
 }
 if(op!=='init')throw Error('Expected init for a new instance');
 if((e.SONGJIAN_BOOTSTRAP_PASSWORD||'').length<15)throw Error('Provide an initial owner password');
 for(const name of ['ACCESS_TEAM_DOMAIN','ACCESS_AUD','API_CHAT_MODE','API_VOICE_DIRECT'])if(e[name])s.vars[name]=e[name];
 save(stateFile,s);
 const build=stage(s);await provision(s);await deploy(s,build);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 mkdirSync(local,{recursive:true,mode:0o700});
 const lock=join(local,'cloud.lock'),fd=openSync(lock,'wx');
 try{await main()}finally{closeSync(fd);unlinkSync(lock)}
}
