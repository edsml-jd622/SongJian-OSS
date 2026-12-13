'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useState } from 'react';
import { parseTags, photoMetadataSchema } from '@/lib/photo';
import { SubmitButton } from './motion';
export default function PhotoMetadata({ id, category, tags, onSaved }: { id: string; category: string; tags: string[]; onSaved: () => Promise<void> }) {
 const [editing, setEditing] = useState(false), [nextCategory, setCategory] = useState(category), [nextTags, setTags] = useState(tags.join('，')), [state, setState] = useState('idle'), [error, setError] = useState('');
 async function save(event: React.FormEvent) {
  event.preventDefault(); if (state === 'loading' || state === 'success') return;
  const result = photoMetadataSchema.safeParse({ category: nextCategory, tags: parseTags(nextTags) });
  if (!result.success) { setError('分类不能为空，最多 12 个标签，每个标签最多 30 字。'); return; }
  setState('loading'); setError('');
  try {
   const response = await fetch('/api/records/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo: result.data }) });
   const body = await response.json() as { error?: string }; if (!response.ok) throw new Error(body.error || '保存失败。');
   setState('success'); await onSaved(); setEditing(false); setState('idle');
  } catch (e) { setError((e as Error).message); setState('error'); }
 }
 return <div className="photo-metadata"><p><UiText text="分类："/>{category}{tags.length > 0 && <span> · {tags.map(tag => '#' + tag).join(' ')}</span>}</p>{editing ? <form onSubmit={save}><fieldset disabled={state === 'loading' || state === 'success'}><label><UiText text="分类"/><input value={nextCategory} onChange={e => setCategory(e.target.value)} required maxLength={100} /></label><label><UiText text="标签"/><LocalizedControl as="input" value={nextTags} onChange={e => setTags(e.target.value)} placeholder="例如：花卉，阳光，春天" /><small><UiText text="用逗号分隔，最多 12 个"/></small></label></fieldset>{error && <p className="form-error" role="alert">{<UiText text={error}/>}</p>}<div className="inline-actions"><LocalizedControl as={SubmitButton} state={state} label="保存分类标签" /><button type="button" className="quiet" disabled={state === 'loading' || state === 'success'} onClick={() => setEditing(false)}><UiText text="取消"/></button></div></form> : <button className="quiet" onClick={() => { setCategory(category); setTags(tags.join('，')); setError(''); setState('idle'); setEditing(true); }}><UiText text="编辑分类和标签"/></button>}</div>;
}
