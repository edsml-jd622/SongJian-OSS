'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Download, Paperclip, Trash2, Upload } from 'lucide-react';
import { confirmInterface } from '@/lib/language';
import { attachmentByteLimit, attachmentFilename } from '@/lib/possessions';
import { selectedPrivateFileMime, type PrivateFile } from '@/lib/private-files';
import { spaceApi } from './use-space-data';
import '@/app/private-attachments.css';

type PendingFile = { id: string; file: File };
type Props = {
 initialFile?:File; endpoint: string; title: string; noun: string; empty: string; unsavedText?: string;
 className?: string; saved?: boolean; changed?: boolean; filenameHeader?: string;
 onFiles?: (files: PrivateFile[]) => void;
 preview?: (file: PrivateFile) => ReactNode;
 groups?: { id: string; label: string; options: { id: string; label: string }[] }[];
};
const errorMessage = (cause: unknown) => cause instanceof Error ? cause.message : '操作失败，请重试。';

export default function PrivateAttachments({ initialFile, endpoint, title, noun, empty, unsavedText, className,
 saved = true, changed = false, filenameHeader = 'X-Attachment-Filename', groups, onFiles, preview }: Props) {
 const [open, setOpen] = useState(!!initialFile);
 const [files, setFiles] = useState<PrivateFile[]>([]);
 const [selected, setSelected] = useState<PendingFile | null>(()=>initialFile?{id:crypto.randomUUID(),file:initialFile}:null);
 const [stop, setStop] = useState('');
 const [busy, setBusy] = useState(false);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 const [revision, setRevision] = useState(0);
 const input = useRef<HTMLInputElement>(null);
 const action = useRef(false);
 const labels = new Map(groups?.flatMap(group => group.options.map(row => [row.id, group.label + ' · ' + row.label] as const)));
 const targetStop = labels.has(stop) ? stop : '';

 useEffect(() => {
  if (!open || !saved) return;
  const request = new AbortController();
  setError('');
  setLoading(true);
  void spaceApi<PrivateFile[]>(endpoint, { signal: request.signal })
   .then(rows => { if (!request.signal.aborted) { setFiles(rows); onFiles?.(rows); } })
   .catch(cause => { if (!request.signal.aborted) setError(errorMessage(cause)); })
   .finally(() => { if (!request.signal.aborted) setLoading(false); });
  return () => request.abort();
 }, [endpoint, open, revision, saved, onFiles]);

 async function run(work: () => Promise<void>) {
  if (action.current) return;
  action.current = true;
  setBusy(true);
  setError('');
  setNotice('');
  try { await work(); }
  catch (cause) { setError(errorMessage(cause)); }
  finally { action.current = false; setBusy(false); }
 }
 function upload(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (!selected || !saved || changed) return;
  void run(async () => {
   const { file, id } = selected;
   const mime = selectedPrivateFileMime(file);
   if (!mime) throw Error('请选择 PDF、JPG、PNG 或 WebP 文件。');
   if (!file.size || file.size > attachmentByteLimit) throw Error('请选择 10 MB 以内的非空文件。');
   const name = new TextDecoder().decode(new TextEncoder().encode(attachmentFilename(file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_'), mime)));
   await spaceApi(endpoint + '&' + new URLSearchParams(groups ? { file: id, stop: targetStop } : { file: id }), {
    method: 'PUT', headers: { 'Content-Type': mime, [filenameHeader]: encodeURIComponent(name) }, body: file,
   });
   setSelected(null);
   if (input.current) input.current.value = '';
   setNotice(noun + '已上传。');
   setRevision(value => value + 1);
  });
 }
 function download(file: PrivateFile) {
  void run(async () => {
   const response = await fetch(endpoint + '&file=' + file.id, { cache: 'no-store' });
   if (!response.ok) throw Error('暂时无法下载此附件，请重试。');
   const url = URL.createObjectURL(await response.blob());
   const link = document.createElement('a');
   link.href = url;
   link.download = file.name;
   document.body.appendChild(link);
   link.click();
   link.remove();
   window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
 }
 function remove(file: PrivateFile) {
  if (!confirmInterface('删除' + noun + '「' + file.name + '」？')) return;
  void run(async () => {
   await spaceApi(endpoint + '&file=' + file.id, { method: 'DELETE' });
   setFiles(rows => rows.filter(row => row.id !== file.id));
   setNotice(noun + '已删除。');
   setRevision(value => value + 1);
  });
 }

 return <details open={initialFile?open:undefined} className={['private-attachments', className].filter(Boolean).join(' ')} onToggle={event => setOpen(event.currentTarget.open)}>
  <summary><Paperclip size={18} aria-hidden="true"/> {title}</summary>
  {!saved && <p>{unsavedText}</p>}
  {saved && <>
   <form className={'private-file-upload' + (groups ? ' travel-tool-upload' : '')} onSubmit={upload}>
    {groups && <label><LabelI18n text={"关联安排"}/><select value={targetStop} disabled={busy || changed} onChange={event => {
     setStop(event.target.value);
     setSelected(value => value ? { ...value, id: crypto.randomUUID() } : null);
    }}>
     <option value=""><LabelI18n text={"整趟旅行"}/></option>
     {groups.map(group => !!group.options.length && <optgroup key={group.id} label={group.label}>
      {group.options.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
     </optgroup>)}
    </select></label>}
    <label>{groups ? '票券文件' : <LabelI18n text={"选择文件"}/>}<input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
     disabled={busy || changed} onChange={event => {
      const file = event.currentTarget.files?.[0];
      setSelected(file ? { file, id: crypto.randomUUID() } : null);
     }}/>
     {initialFile&&selected&&<strong>{selected.file.name}</strong>}<small><LabelI18n text={"PDF、JPG、PNG 或 WebP，单个文件最多 10 MB。"}/></small></label>
    <button type="submit" className="primary" disabled={!selected || busy || changed}><Upload size={16}/> {busy ? <LabelI18n text={"处理中…"}/> : '上传' + noun}</button>
   </form>
   {changed && <p><LabelI18n text={"保存当前修改后可以继续上传票券。"}/></p>}
   {loading && <p role="status"><LabelI18n text={"正在读取"}/>{noun}…</p>}
   {notice && <p role="status">{notice}</p>}
   {error && <p role="alert">{error} <button type="button" className="quiet" disabled={busy} onClick={() => setRevision(value => value + 1)}><LabelI18n text={"重新读取附件"}/></button></p>}
   {!loading && !error && !files.length && <p>{empty}</p>}
   {!!files.length && <ul className={'private-file-list' + (groups ? ' travel-tool-files' : '')}>
    {files.map(file => <li key={file.id}>
     <div>{preview ? preview(file) : <strong>{file.name}</strong>}<small>{groups && ((file.stop && labels.get(file.stop)) || '整趟旅行') + ' · '}{Math.ceil(file.size / 1024)} KB</small></div>
     <button type="button" className="secondary" disabled={busy} onClick={() => download(file)} aria-label={'下载 ' + file.name}><Download size={16}/> <LabelI18n text={"下载"}/></button>
     {!file.linked && <button type="button" className="quiet" disabled={busy} onClick={() => remove(file)} aria-label={'删除 ' + file.name}><Trash2 size={16}/> <LabelI18n text={"删除"}/></button>}
    </li>)}
   </ul>}
  </>}
 </details>;
}
