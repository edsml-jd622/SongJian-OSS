export type Name='theme'|'language'|'motion'|'navigation';
const names:Name[]=['theme','language','motion','navigation'];
type Remote={value:unknown;revision:string};
type Change={value:unknown;expected:string|null};
type Cache={remote?:Remote;pending?:Change};
export type SyncState={status:'syncing'|'saved'|'offline'|'blocked'|'conflict'|'temporary';conflict?:Name};
export function preferenceSync(scope:string,storage:Pick<Storage,'getItem'|'setItem'>,
 request:typeof fetch,apply:(key:Name,value:unknown)=>void,notify:(state:SyncState)=>void,seed:Partial<Record<Name,unknown>>={}){
 const prefix='sj-preferences.v1.'+encodeURIComponent(scope)+'.';
 const cache:Partial<Record<Name,Cache>>={};
 const conflicts=new Set<Name>();
 let stopped=false,running=false,again=false,temporary=false;
 function save(key:Name){
  try{storage.setItem(prefix+key,JSON.stringify(cache[key]))}catch{temporary=true}
 }
 function current(key:Name){return cache[key]??={}}
 for(const key of names){
  try{
   const c=JSON.parse(storage.getItem(prefix+key)||'{}');
   if(c&&typeof c==='object')cache[key]=c;
   const local=c.pending??c.remote;
   if(local)apply(key,local.value);
  }catch{cache[key]={}}
 }
 const headers={'X-Private-Space':scope,'Content-Type':'application/json'};
 const url='/api/space-preferences';
 async function sync(){
  if(stopped)return;
  if(running){again=true;return}
  running=true;
  let status:SyncState['status']='saved';
  try{
   const res=await request(url,{headers,cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(res.status===401||res.status===403){status='blocked';return}
   if(!res.ok)throw Error();
   const snapshot=await res.json() as Partial<Record<Name,Remote>>;
   for(const key of names){
    if(stopped)return;
    const entry=current(key),remote=snapshot[key];
    if(!remote&&!entry.remote&&!entry.pending&&seed[key]!==undefined){
     entry.pending={value:seed[key],expected:null};save(key)
    }
    const pending=entry.pending;
    const prior=entry.remote?.revision;
    entry.remote=remote;
    if(!pending){
     if(remote&&prior!==remote.revision)apply(key,remote.value);
     if(prior!==remote?.revision)save(key);
     continue;
    }
    if(remote&&JSON.stringify(remote.value)===JSON.stringify(pending.value)){
     delete entry.pending;conflicts.delete(key);save(key);continue;
    }
    if((remote?.revision??null)!==pending.expected){
     conflicts.add(key);save(key);continue;
    }
    const response=await request(url,{method:'POST',headers,body:JSON.stringify({name:key,...pending}),signal:AbortSignal.timeout(12000)});
    if(stopped)return;
    if(response.status===409){
     // Re-read once before classifying a concurrent write.
     const latest=await request(url,{headers,cache:'no-store',signal:AbortSignal.timeout(12000)});
     if(!latest.ok)throw Error();
     const fresh=(await latest.json() as Partial<Record<Name,Remote>>)[key];
     if(stopped)return;
     entry.remote=fresh;
     if(fresh&&JSON.stringify(fresh.value)===JSON.stringify(entry.pending?.value))delete entry.pending;
     else conflicts.add(key);
     save(key);continue
    }
    if(response.status===401||response.status===403){status='blocked';return}
    if(!response.ok)throw Error();
    const {revision}=await response.json() as {revision:string};
    if(stopped)return;
    entry.remote={revision,value:pending.value};
    if(entry.pending===pending)delete entry.pending;
    else if(entry.pending)entry.pending.expected=revision;
    save(key);
   }
  }catch{status='offline'}
  finally{
   running=false;
   if(!stopped){
    const conflict=names.find(key=>conflicts.has(key));
    notify(conflict?{status:'conflict',conflict}:{status:temporary&&status==='saved'?'temporary':status});
    if(again){again=false;if(status==='saved')void sync()}
   }
  }
 }
 function change(key:Name,value:unknown){
  const entry=current(key);
  entry.pending={value,expected:entry.remote?.revision??null};
  conflicts.delete(key);save(key);notify({status:'syncing'});void sync()
 }
 function resolve(key:Name,local:boolean){
  const entry=current(key);
  if(!conflicts.delete(key)||!entry.pending)return;
  if(local){change(key,entry.pending.value);return}
  delete entry.pending;
  if(entry.remote)apply(key,entry.remote.value);
  save(key);void sync()
 }
 return {sync,change,resolve,stop(){stopped=true}}
}
