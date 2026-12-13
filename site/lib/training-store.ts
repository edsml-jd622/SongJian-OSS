import { trainingId } from './training-id.ts';
import type { TrainingDoc, TrainingValue } from './training';
export type LocalDoc = TrainingDoc & { pending?: boolean; conflict?: string };
const connections = new Map<string, Promise<IDBDatabase>>();
function db(scope: string) {
 if (!/^(owner|[a-z][a-z0-9-]{2,31})$/.test(scope)) throw Error('Invalid training scope');
 let connection = connections.get(scope);
 if (connection) return connection;
 connection = new Promise((resolve, reject) => {
  const r = indexedDB.open(scope === 'owner' ? 'songjian-training-v1' : 'songjian-training-v1:' + scope, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('documents', { keyPath: 'id' });
  r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
 });
 connections.set(scope, connection);
 return connection;
}
export async function readTraining(scope: string): Promise<LocalDoc[]> {
 const connection = await db(scope);
 return new Promise((resolve, reject) => { const t = connection.transaction('documents'); const r = t.objectStore('documents').getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}
async function change(scope: string, id: string, update: (current: LocalDoc | undefined) => LocalDoc) {
 const connection = await db(scope);
 return new Promise<void>((resolve, reject) => {
  const t = connection.transaction('documents', 'readwrite'), store = t.objectStore('documents'), r = store.get(id);
  r.onsuccess = () => { try { store.put(update(r.result)); } catch (e) { t.abort(); reject(e); } };
  t.oncomplete = () => { window.dispatchEvent(new Event('training-changed')); resolve(); };
  t.onerror = () => reject(t.error); t.onabort = () => reject(t.error ?? Error('本机保存失败'));
 });
}
export async function saveTraining(scope: string, id: string, document: TrainingValue) {
 if(document.kind==='session'&&document.value.state==='active'){
  const connection=await db(scope);
  await new Promise<void>((resolve,reject)=>{
   const t=connection.transaction('documents','readwrite'),store=t.objectStore('documents'),r=store.getAll();
   r.onsuccess=()=>{const rows=r.result as LocalDoc[];if(rows.some(d=>d.id!==id&&d.kind==='session'&&d.value.state==='active')){t.abort();reject(Error('已有训练正在进行，请继续它'));return;}const old=rows.find(d=>d.id===id);store.put({id,...document,revision:old?.revision??0,mutation:trainingId(),pending:true,conflict:old?.conflict});};
   t.oncomplete=()=>{window.dispatchEvent(new Event('training-changed'));resolve();};t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error??Error('保存失败'));
  });return;
 }
 await change(scope, id, old => ({ id, ...document, revision: old?.revision ?? 0, mutation: trainingId(), pending: true, conflict: old?.conflict }));
}
export async function mergeTraining(scope: string, rows: TrainingDoc[]) {
 for (const row of rows) await change(scope, row.id, old => old?.pending ? old : row);
}
export async function acknowledgeTraining(scope: string, sent: LocalDoc, remote: TrainingDoc) {
 await change(scope, sent.id, current => current?.mutation === sent.mutation ? remote : { ...current!, revision: remote.revision });
}
export async function conflictTraining(scope: string, id: string, message: string) { await change(scope, id, old => ({ ...old!, conflict: message })); }
export async function resolveTraining(scope: string, id: string, local: boolean) {
 const response = await fetch('/api/training', { cache: 'no-store' });
 if (!response.ok) throw Error('无法读取云端版本');
 const remote = (await response.json() as TrainingDoc[]).find(d => d.id === id);
 await change(scope, id, old => {
  if(local)return {...old!,revision:remote?.revision??0,mutation:trainingId(),conflict:undefined,pending:true};
  if(remote)return remote;
  if(old?.kind==='session')return {...old,value:{...old.value,state:'discarded',endedAt:new Date(Math.max(Date.now(),Date.parse(old.value.startedAt))).toISOString(),restUntil:null},revision:0,mutation:trainingId(),pending:true,conflict:undefined};
  return {...old!,conflict:undefined,pending:true,revision:0,mutation:trainingId()};
 });
}
