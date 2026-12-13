import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync,existsSync,cpSync,mkdirSync,readdirSync,lstatSync,renameSync} from 'node:fs';
import {resolve,join,relative,sep,isAbsolute} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
const [op,arg]=process.argv.slice(2);
const target=resolve(arg||'.');
process.chdir(fileURLToPath(new URL('./site/',import.meta.url)));
const state=resolve('.wrangler/state');
const env={...process.env,WRANGLER_SEND_METRICS:'false',CLOUDFLARE_CF_FETCH_ENABLED:'false'};
delete env.SONGJIAN_BOOTSTRAP_PASSWORD;
function run(...args){
 const r=spawnSync(process.execPath,args,{stdio:'inherit',env,windowsHide:true});
 if(r.status!==0)throw Error('Failed: '+args[0]);
}
function npm(...args){
 const {CLOUDFLARE_API_TOKEN,OPENAI_API_KEY,OPENAI_DIRECT_KEY,...buildEnv}=env;
 const r=spawnSync(process.platform==='win32'?'npm.cmd':'npm',args,{stdio:'inherit',env:buildEnv,shell:process.platform==='win32',windowsHide:true});
 if(r.status!==0)throw Error('npm failed');
}
const wr=(...args)=>run('node_modules/wrangler/bin/wrangler.js',...args);
const config=JSON.parse(readFileSync('wrangler.jsonc'));
function migrate(mode){
 for(const db of config.d1_databases)wr('d1','migrations','apply',db.binding,mode);
}
function manifest(root){
 const hashes={};
 function visit(dir){
  for(const name of readdirSync(dir).sort()){
   const p=join(dir,name),s=lstatSync(p);
   if(s.isSymbolicLink())throw Error('Links not supported');
   if(s.isDirectory())visit(p);
   else if(s.isFile())hashes[relative(root,p)]=createHash('sha256').update(readFileSync(p)).digest('hex');
   else throw Error('Unsupported file');
  }
 }
 visit(root);
 if(!Object.keys(hashes).length)throw Error('Empty snapshot');
 return JSON.stringify(hashes);
}
function snapshot(){
 const path=relative(resolve('..'),target);
 if(!arg||existsSync(target)||(!isAbsolute(path)&&!path.startsWith('..'+sep)))throw Error('Choose a new external snapshot folder');
 const hash=manifest(state);
 mkdirSync(target,{mode:0o700});
 cpSync(state,join(target,'state'),{recursive:true});
 if(hash!==manifest(join(target,'state')))throw Error('Snapshot changed during copy');
 writeFileSync(join(target,'manifest.json'),hash,{mode:0o600});
}
function startDemo(){run('node_modules/vite/bin/vite.js','dev','--config','vite.standalone.config.ts','--host','127.0.0.1','--port','18787','--strictPort');}
switch(op){
 case 'install':
  npm('ci');npm('ci','--prefix','integrations/open-gym/upstream/frontend','--ignore-scripts');break;
 case 'demo':{
  if(existsSync('.dev.vars')||existsSync(state))throw Error('Demo requires a clean checkout');
  const password=randomBytes(24).toString('base64url');
  writeFileSync('.dev.vars','SONGJIAN_OWNER_EMAIL=release-smoke@example.test\nSONGJIAN_SITE_URL=http://127.0.0.1:18787\nSONGJIAN_LOCAL_HTTP=1\n',{flag:'wx',mode:0o600});
  migrate('--local');
  env.SONGJIAN_BOOTSTRAP_PASSWORD=password;
  run('--env-file=.dev.vars','scripts/bootstrap-owner.mjs');
  delete env.SONGJIAN_BOOTSTRAP_PASSWORD;
  console.log('release-smoke@example.test',password);
  startDemo();break;
 }
 case 'restart':
  if(!existsSync('.dev.vars')||!existsSync(state))throw Error('A stopped demo with site/.dev.vars and restored local state is required');
  startDemo();break;
 case 'backup':snapshot();break;
 case 'restore':{
  if(!arg||existsSync(state))throw Error('Restore requires an empty instance');
  const src=join(target,'state'),expected=readFileSync(join(target,'manifest.json'),'utf8');
  if(lstatSync(src).isSymbolicLink()||expected!==manifest(src))throw Error('Invalid snapshot');
  const tmp=state+'-'+randomBytes(8).toString('hex');
  cpSync(src,tmp,{recursive:true});
  if(expected!==manifest(tmp))throw Error('Restore mismatch');
  renameSync(tmp,state);break;
 }
 case 'upgrade':snapshot();migrate('--local');break;
 case 'deploy':{
  if(arg!=='--remote'||env.SONGJIAN_PUBLIC_RELEASE!=='1'||!env.SONGJIAN_SOURCE_ARCHIVE)throw Error('Requires --remote and public source settings');
  if(config.vars.WEBSITE_AUTH_ENABLED!=='1'||config.workers_dev!==false||config.preview_urls!==false)throw Error('Check authentication and preview settings');
  const gym=JSON.parse(readFileSync('wrangler.open-gym.jsonc'));
  const url=new URL(config.vars.SONGJIAN_SITE_URL);
  if(url.protocol!=='https:'||!config.vars.SONGJIAN_OWNER_EMAIL||config.vars.SONGJIAN_LOCAL_HTTP||!config.routes?.some(r=>r.pattern===url.hostname&&r.custom_domain)||gym.routes?.length||gym.workers_dev!==false||gym.preview_urls!==false||gym.name!==config.services[0].service)throw Error('Check domain, owner and service settings');
  for(const k of ['d1_databases','r2_buckets']){
   const id=k==='d1_databases'?'database_id':'bucket_name';
   const ids=config[k].map(x=>x[id]);
   if(!gym[k].some(x=>x.binding===(k==='d1_databases'?'DB':'BUCKET'))||new Set(ids).size!==ids.length||ids.some(x=>!x||/^00000000-|-local$/.test(x))||gym[k].some(x=>['AUTH_DB','SHARED_FOOD_DB'].includes(x.binding)||!config[k].some(y=>y.binding===x.binding&&y[id]===x[id])))throw Error('Check resource bindings');
  }
  const privateFile=name=>/^(?:\.dev\.vars|\.env)(?:\.|$)/.test(name)&&!name.endsWith('.example');
  if(readdirSync('.').some(privateFile)||existsSync(state))throw Error('Deploy from a clean checkout without local credentials or simulation state');
  npm('run','typecheck');npm('run','build');
  for(const file of readdirSync('dist',{recursive:true})){
   const name=file.split(sep).pop();
   if(privateFile(name)||/\.(sqlite\d*|pem|pfx|key)$/.test(name))throw Error('Private file in build');
  }
  const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
  if(hash('dist/client/open-gym/songjian-source.zip')!==hash(env.SONGJIAN_SOURCE_ARCHIVE))throw Error('Source archive mismatch');
  migrate('--remote');
  for(const name of [gym.name.replaceAll('-','_'),'server'])wr('deploy','--config','dist/'+name+'/wrangler.json');
  break;
 }
 default:throw Error('Use install, demo, restart, backup, restore, upgrade or deploy');
}
