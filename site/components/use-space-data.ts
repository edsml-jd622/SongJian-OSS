'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LifeRecord } from '@/lib/record';
import type { Favorite } from './meal-analysis';
type Queue = { jobs: { id: string; state: string; error: string | null }[]; configured: boolean; online: boolean; ready: boolean; compositionReady?: boolean; nutritionEstimatesReady?: boolean };
export class SpaceApiError extends Error {
 constructor(message:string,readonly code?:string){super(message);}
}
export async function spaceApi<T = { ok: boolean }>(path: string, options?: RequestInit): Promise<T> {
 const response = await fetch(path, { cache: 'no-store', ...options });
 let body: T & { error?: string;code?:string };
 try { body = await response.json(); } catch { throw Error('连接暂不可用，请重试；未保存的输入仍保留。'); }
 if (!response.ok) throw new SpaceApiError(body.error || '操作失败，请稍后重试。',body.code);
 return body;
}
export function useSpaceData(section: string, enabled: boolean) {
 const [records, setRecords] = useState<LifeRecord[]>([]), [queue, setQueue] = useState<Queue>({ jobs: [], configured: false, online: false, ready: false });
 const [favorites, setFavorites] = useState<Favorite[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
 const pending = useRef(new Map<string, Promise<unknown>>()), queueSnapshot = useRef(''), current = useRef(section), alive = useRef(true);
 current.current = section;
 useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
 const read = useCallback(async <T,>(path: string, receive: (value: T) => void) => {
  // Share concurrent reads, including a focus event arriving during polling.
  const existing = pending.current.get(path);
  if (existing) return existing as Promise<T>;
  const request = spaceApi<T>(path).then(value => { if (alive.current) receive(value); return value; });
  pending.current.set(path, request);
  try { return await request; } finally { pending.current.delete(path); }
 }, []);
 const readRecords = useCallback(() => read<LifeRecord[]>('/api/records', setRecords), [read]);
 useEffect(() => {
  if (!enabled) return;
  const update = () => { void readRecords().catch(() => {}); };
  window.addEventListener('songjian-meals-updated', update);
  window.addEventListener('songjian-records-updated', update);
  return () => {
   window.removeEventListener('songjian-meals-updated', update);
   window.removeEventListener('songjian-records-updated', update);
  };
 }, [enabled, readRecords]);
 const readJobs = useCallback(async () => {
  const next = await read<Queue>('/api/jobs', setQueue);
  const snapshot = JSON.stringify(next.jobs);
  const changed = queueSnapshot.current !== snapshot;
  queueSnapshot.current = snapshot;
  return { changed, active: next.jobs.some(job => ['queued', 'processing'].includes(job.state)) };
 }, [read]);
 const refreshFavorites = useCallback(async () => { await read<Favorite[]>('/api/foods', setFavorites); }, [read]);
 const refresh = useCallback(async (strict = false) => {
  setError('');
  // A mutation may finish during an older read. Wait, then fetch its new result.
  await Promise.allSettled([...pending.current.values()]);
  const jobs = ['overview', 'meal'].includes(current.current) ? [readJobs()] : [];
  const result = await Promise.allSettled([readRecords(), ...jobs]);
  const failed = result.find(item => item.status === 'rejected');
  if (alive.current) { setLoading(false); if (failed?.status === 'rejected') setError(failed.reason instanceof Error ? failed.reason.message : '加载失败，请重试。'); }
  if (strict && failed?.status === 'rejected') throw failed.reason;
 }, [readJobs, readRecords]);
 useEffect(() => {
  if (!enabled) return;
  let stopped = false, timer: ReturnType<typeof setTimeout> | undefined, busy = false;
  const needsRecords = section !== 'photo' && section !== 'journal' && section !== 'possessions' && section !== 'finance' && section !== 'subscriptions', needsJobs = ['overview', 'meal'].includes(section);
  async function update(initial = false) {
   if (stopped || busy || document.hidden || !navigator.onLine) return;
   if (!needsRecords && !needsJobs) return;
   busy = true; let active = queue.jobs.some(job => ['queued', 'processing'].includes(job.state));
   try {
    // Jobs are cheap; record lists are refreshed only on entry/focus or change.
    const results = await Promise.allSettled([initial && needsRecords ? readRecords() : Promise.resolve(), needsJobs ? readJobs() : Promise.resolve(null)]);
    const jobResult = results[1];
    const next = jobResult.status === 'fulfilled' ? jobResult.value as {changed:boolean;active:boolean}|null : null;
    if (next) active = next.active;
    if (needsRecords && !initial && next?.changed) await readRecords();
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    if (!stopped) setError('');
   } catch (reason) { if (!stopped) setError(reason instanceof Error ? reason.message : '加载失败，请重试。'); }
   finally {
    busy = false;
    if (!stopped) {
     setLoading(false);
     // Idle: no timer. Re-entering/focusing refreshes service readiness.
     if (active) timer = setTimeout(() => void update(), 15000);
    }
   }
  }
  const focus = () => { if (timer) clearTimeout(timer); void update(true); };
  void update(true);
  window.addEventListener('focus', focus); window.addEventListener('online', focus); document.addEventListener('visibilitychange', focus);
  return () => { stopped = true; if (timer) clearTimeout(timer); window.removeEventListener('focus', focus); window.removeEventListener('online', focus); document.removeEventListener('visibilitychange', focus); };
 }, [section, enabled, readJobs, readRecords, queue.jobs.some(job => ['queued', 'processing'].includes(job.state))]);
 const forgetRecord = (id: string) => setRecords(values => values.filter(value => value.id !== id));
 return { records, queue, favorites, loading, error, setError, refresh, refreshFavorites, forgetRecord };
}
