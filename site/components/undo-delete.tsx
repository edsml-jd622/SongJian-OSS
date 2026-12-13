'use client';
import { useEffect, useRef, useState } from 'react';
import { UiText } from './language';
type Pending = { id: string; title: string; commit: () => Promise<void>; timer: ReturnType<typeof setTimeout>; busy: boolean };
export function useUndoDelete(onError: (message: string) => void) {
 const items = useRef(new Map<string, Pending>()), [view, setView] = useState<Pending[]>([]);
 const errors = useRef(onError); errors.current = onError;
 const publish = () => setView([...items.current.values()]);
 useEffect(() => () => { for (const item of items.current.values()) clearTimeout(item.timer); items.current.clear(); }, []);
 function schedule(id: string, title: string, commit: () => Promise<void>) {
  if (items.current.has(id)) return;
  const item: Pending = { id, title, commit, busy: false, timer: setTimeout(async () => {
   item.busy = true; publish();
   try { await item.commit(); } catch (error) { errors.current(error instanceof Error ? error.message : '删除失败，内容仍保留。'); }
   finally { items.current.delete(id); publish(); }
  }, 6000) };
  items.current.set(id, item); publish();
 }
 function undo(id: string) { const item = items.current.get(id); if (!item || item.busy) return; clearTimeout(item.timer); items.current.delete(id); publish(); }
 return { pending: view, schedule, undo };
}
export default function UndoDelete({ pending, undo }: Pick<ReturnType<typeof useUndoDelete>, 'pending' | 'undo'>) {
 if (!pending.length) return null;
 return <div className="undo-deletions" aria-live="polite">{pending.map(item => <div className="undo-deletion" key={item.id}><span>{item.title} · <UiText text={item.busy ? '正在删除…' : '将在 6 秒后删除'}/></span><button type="button" disabled={item.busy} onClick={() => undo(item.id)}><UiText text="撤销"/></button></div>)}</div>;
}
