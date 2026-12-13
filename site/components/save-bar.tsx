// Lucian UX/UI Prompt #250 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#250
'use client';
import { confirmInterface } from '@/lib/language';
import { UiText } from '@/components/language';
import { useEffect, useState, type ReactNode } from 'react';
import { SubmitButton } from './motion';

export default function SaveBar({ dirty, changes, state = 'idle', onDiscard, onSave, label, disabled = false, saveDisabled = false, children }: { dirty: boolean; changes?: number; state?: string; onDiscard: () => void; onSave?: () => void; label: string; disabled?: boolean; saveDisabled?: boolean; children?: ReactNode }) {
 const [warn, setWarn] = useState(false);
 useEffect(() => {
  if (!dirty || state === 'success') return;
  const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
  window.addEventListener('beforeunload', beforeUnload);
  return () => window.removeEventListener('beforeunload', beforeUnload);
 }, [dirty, state]);
 return <div className={'u250-savebar ' + (dirty ? 'is-dirty ' : '') + (state === 'success' ? 'is-ok ' : '') + (warn ? 'is-warn' : '')} onAnimationEnd={() => setWarn(false)}>
  <span role="status" aria-live="polite">{state === 'success' ? <UiText text="已保存"/> : state === 'loading' ? <UiText text="正在保存…"/> : state === 'error' ? <UiText text="保存失败，修改已保留"/> : dirty ? <><b className="u250-count" key={changes}>{changes ?? 1}</b> <UiText text="处未保存"/></> : children}</span>
  <button type="button" className="u250-discard" disabled={disabled || state === 'loading'} onClick={() => { if (state === 'success' || !dirty || confirmInterface('放弃尚未保存的修改？')) onDiscard(); else setWarn(true); }}><UiText text={state === 'success' ? '关闭' : '取消'}/></button>
  {onSave ? <button type="button" className="primary submit" disabled={disabled || saveDisabled || state === 'loading' || state === 'success'} onClick={onSave}>{<UiText text={state === 'loading' ? '正在保存' : state === 'success' ? '已保存' : state === 'error' ? '重试保存' : label}/>}</button> : <SubmitButton state={state} label={label} disabled={disabled || saveDisabled} />}
 </div>;
}
