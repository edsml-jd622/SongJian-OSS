'use client';
import { refreshAfterSave } from '@/lib/save-feedback';
import { confirmInterface } from '@/lib/language';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import SaveBar from './save-bar';
import { Toggle } from './motion';
import { recordPatchSchema, recordRevision, type LifeRecord } from '@/lib/record';
import { parseTags } from '@/lib/photo';

export default function RecordEditor({ record, pending, onClose, onSaved }: { record: LifeRecord; pending: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
 const detail = JSON.parse(record.detail);
 const [title, setTitle] = useState(record.title), [date, setDate] = useState(record.date), [status, setStatus] = useState(record.status);
 const [notes, setNotes] = useState<string>(detail.notes || ''), [minutes, setMinutes] = useState(String(detail.minutes ?? 0)), [energy, setEnergy] = useState(String(detail.energyKcal ?? ''));
 const [category, setCategory] = useState<string>(detail.category || '日常'), [tags, setTags] = useState<string>((detail.tags || []).join('，')), [published, setPublished] = useState(!!record.published);
 const [state, setState] = useState('idle'), [error, setError] = useState('');
 const baseline = useRef(JSON.stringify({title,date,status,notes,minutes,energy,category,tags,published}));
 const dirty = baseline.current !== JSON.stringify({title,date,status,notes,minutes,energy,category,tags,published});
 const dialog = useRef<HTMLDialogElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
 const close = () => { if(state!=='loading'&&(state==='success'||!dirty||confirmInterface('放弃尚未保存的修改？')))dialog.current?.close(); };
 useEffect(() => {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const node = dialog.current; node?.showModal();
  return () => { if (timer.current) clearTimeout(timer.current); node?.close(); previous?.focus({ preventScroll: true }); };
 }, []);
 async function save(event: React.FormEvent) {
  event.preventDefault(); if (state === 'loading' || state === 'success') return;
  const patch = { title, date, ...(!pending ? { status, notes } : {}),
   ...(['fitness', 'study'].includes(record.kind) ? { minutes: Number(minutes) } : {}),
   ...(record.kind === 'fitness' ? { energyKcal: energy === '' ? null : Number(energy) } : {}),
   ...(record.kind === 'photo' ? { photo: { category, tags: parseTags(tags) }, published } : {}),
  };
  const parsed = recordPatchSchema.safeParse(patch);
  if (!parsed.success) { setError('请检查标题、日期、时长和消耗；分类为 1–100 字，标签最多 12 个、每个最多 30 字。'); return; }
  setState('loading'); setError('');
  try {
   const response = await fetch('/api/records/' + record.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({...parsed.data, expected: await recordRevision(record)}) });
   const result = await response.json().catch(() => { throw Error('连接暂不可用，请重试；未保存的输入仍保留。'); }) as { error?: string }; if (!response.ok) throw new Error(result.error || '保存失败，请重试。');
   setState('success'); if(!await refreshAfterSave(onSaved,setError))return; timer.current = setTimeout(() => dialog.current?.close(), 900);
  } catch (reason) { setError((reason as Error).message); setState('error'); }
 }
 return <dialog ref={dialog} className="entry-dialog" aria-labelledby="edit-record-title" onClose={onClose} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
  <form onSubmit={save}><header><h2 id="edit-record-title" tabIndex={-1} ref={node => { node?.setAttribute('autofocus', ''); }}><UiText text="编辑记录"/></h2><LocalizedControl as="button" type="button" className="icon-button" aria-label="关闭编辑" disabled={state === 'loading'} onClick={close}><X size={20} /></LocalizedControl></header>
   <div className="form-content"><fieldset disabled={state === 'loading' || state === 'success'}>
    <label><UiText text="标题"/><input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></label>
    <div className="form-row"><label><UiText text="日期"/><input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label><label><UiText text="状态"/><select value={status} disabled={pending} onChange={event => setStatus(event.target.value)}>{['计划中', '进行中', '已完成'].map(item => <option value={item} key={item}>{<UiText text={item}/>}</option>)}</select></label></div>
    {pending && <p className="muted" role="status"><UiText text="分析排队或进行中，可修改标题和日期；说明、状态和营养请在分析结束后修改。"/></p>}
    {['fitness', 'study'].includes(record.kind) && <label><UiText text="时长（分钟）"/><input type="number" required min="0" max="100000" step="1" value={minutes} onChange={event => setMinutes(event.target.value)} /></label>}
    {record.kind === 'fitness' && <label><UiText text="运动消耗（kcal，选填）"/><input type="number" inputMode="decimal" min="0" max="100000" step="any" value={energy} onChange={event => setEnergy(event.target.value)} /><small><UiText text="清空表示未记录，填写 0 表示实际记录为零。"/></small></label>}
    {record.kind === 'photo' && <><label><UiText text="作品分类"/><input required maxLength={100} value={category} onChange={event => setCategory(event.target.value)} /></label><label><UiText text="标签"/><input maxLength={400} value={tags} onChange={event => setTags(event.target.value)} /><small><UiText text="用逗号分隔，最多 12 个。"/></small></label><div className="publish-row"><span><UiText text="公开展示这张作品"/></span><Toggle checked={published} onChange={() => setPublished(!published)} /></div></>}
    <label>{<UiText text={record.kind === 'meal' ? '食材与份量补充' : '笔记 / 计划'}/>}<textarea rows={4} maxLength={10000} disabled={pending} value={notes} onChange={event => setNotes(event.target.value)} />{record.kind === 'meal' && !pending && <small><UiText text="修改说明不会重新运行 AI；食物与营养可在记录详情中单独修改。"/></small>}</label>
   </fieldset>{error && <p className="form-error" role="alert">{<UiText text={error}/>}</p>}</div>
   <SaveBar dirty={dirty} state={state} label="保存修改" onDiscard={()=>dialog.current?.close()} />
  </form>
 </dialog>;
}
