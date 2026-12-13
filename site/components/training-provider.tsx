'use client';
import { useSpaceSession } from '@/components/space-session';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { TrainingDoc, TrainingValue } from '@/lib/training';
import { acknowledgeTraining, conflictTraining, mergeTraining, readTraining, resolveTraining, saveTraining, type LocalDoc } from '@/lib/training-store';
type Store = { docs: LocalDoc[]; ready: boolean; error: string; syncing: boolean; save: (id: string, d: TrainingValue) => Promise<void>; resolve: (id: string, local: boolean) => Promise<void>; sync: () => Promise<void> };
const Context = createContext<Store | null>(null);
export function useTraining() { const value = useContext(Context); if (!value) throw Error('Training provider missing'); return value; }
export default function TrainingProvider({ children, onSynced, active = true }: { children: React.ReactNode; onSynced: () => void; active?: boolean }) {
 const { id: scope } = useSpaceSession();
 const [docs, setDocs] = useState<LocalDoc[]>([]), [ready, setReady] = useState(false), [error, setError] = useState(''), [syncing, setSyncing] = useState(false);
 const busy = useRef(false), notify = useRef(onSynced), pendingLocal = useRef(false), remoteSnapshot = useRef(''); notify.current = onSynced;
 async function load() { try { const rows=await readTraining(scope);setDocs(rows);pendingLocal.current=rows.some(row=>row.pending&&!row.conflict);setReady(true); } catch { setError('浏览器未能保存训练，请检查存储空间或隐私设置。'); } }
 async function work(pull: boolean) {
  if (busy.current || !navigator.onLine || document.hidden) return;
  busy.current = true; setSyncing(true);
  try {
   let written=false;
   for (const sent of await readTraining(scope)) {
    if (!sent.pending || sent.conflict) continue;
    const response = await fetch('/api/training', { method: 'PUT', signal:AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sent.id, revision: sent.revision, mutation: sent.mutation, document: { kind: sent.kind, value: sent.value } }) });
    const result = await response.json() as TrainingDoc & {error?:string};
    if (response.status === 409) { await conflictTraining(scope, sent.id, result.error ?? "保存冲突"); continue; }
    if (!response.ok) throw Error(result.error ?? '同步失败');
    await acknowledgeTraining(scope, sent, result);written=true;
   }
   if(!pull&&!written){await load();return;}
   const response = await fetch('/api/training', { cache: 'no-store',signal:AbortSignal.timeout(20000) });
   if (!response.ok) throw Error('训练暂未同步，内容保留在本机');
   const rows=await response.json() as TrainingDoc[],snapshot=JSON.stringify(rows),known=remoteSnapshot.current!=='',changed=snapshot!==remoteSnapshot.current;
   remoteSnapshot.current=snapshot;
   if(changed||written)await mergeTraining(scope, rows);
   setError(''); await load(); if((known&&changed)||written)notify.current();
  } catch (e) { setError((e as Error).message); } finally { busy.current = false; setSyncing(false); }
 }
 async function sync(pull = active) {
  if (navigator.locks) await navigator.locks.request('songjian-training-sync:' + scope, { ifAvailable: true }, lock => lock ? work(pull) : Promise.resolve());
  else await work(pull);
 }
 useEffect(() => {
  void load().then(()=>{if(active||pendingLocal.current)void sync(active);}); const refresh = () => { void load(); };
  const online = () => { if(active||pendingLocal.current)void sync(active); };
  const interval = setInterval(()=>{if(pendingLocal.current)void sync(false);}, 12000);
  window.addEventListener('training-changed', refresh); window.addEventListener('online', online); window.addEventListener('focus', online);document.addEventListener('visibilitychange',online);
  return () => { clearInterval(interval); window.removeEventListener('training-changed', refresh); window.removeEventListener('online', online); window.removeEventListener('focus', online);document.removeEventListener('visibilitychange',online); };
 }, [active]);
 async function save(id: string, value: TrainingValue) { await saveTraining(scope, id, value); await load();void sync(false); }
 async function resolve(id: string, local: boolean) { await resolveTraining(scope, id, local); await load(); await sync(); }
 return <Context.Provider value={{ docs, ready, error, syncing, save, resolve, sync }}>{children}</Context.Provider>;
}
