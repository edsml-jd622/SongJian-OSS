'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { Image } from '@tiptap/extension-image';
import { Markdown } from '@tiptap/markdown';
import { Bold, CalendarDays, ChevronDown, Download, Trash2, Heading2, ImagePlus, Italic, List, ListOrdered, Quote, Undo2 } from 'lucide-react';
import { journalDate, journalMedia, type JournalEntry } from '@/lib/journal';
import { downloadJournal, saveJournal, uploadJournalImage } from '@/lib/journal-client';
import { confirmInterface } from '@/lib/language';
import { spaceApi } from './use-space-data';

const PrivateImage = Image.extend({
 parseHTML() { return [{tag:'img[src]',getAttrs:element=>journalMedia.test(element.getAttribute('src') ?? '') ? null : false}]; },
});
export const journalExtensions = [StarterKit.configure({link:false}), PrivateImage, Markdown];
type Props = { entry: JournalEntry; onChange: () => void; onDelete: () => void; onDirty: (dirty: boolean) => void };

export default function JournalEditor({entry,onChange,onDelete,onDirty}: Props) {
 const [title,setTitle] = useState(entry.title), [date,setDate] = useState(entry.date);
 const [version,setVersion] = useState(0), [saved,setSaved] = useState(0);
 const [working,setWorking] = useState(false), [error,setError] = useState(''), [uploading,setUploading] = useState(false), [exporting,setExporting] = useState(false);
 const seq = useRef(0), rev = useRef(entry.revision), busy = useRef(false);
 const attempt = useRef<{seq:number;writeId:string;entry:JournalEntry} | null>(null);
 const pending = version !== saved;
 const dirty = pending || working || uploading;
 const fileInput = useRef<HTMLInputElement>(null);
 const changed = () => { setVersion(++seq.current); };
 const editor = useEditor({
  extensions:journalExtensions, content:entry.content, immediatelyRender:false, onUpdate:changed,
  editorProps:{ attributes:{class:'journal-writing', 'aria-label':'日记正文', role:'textbox','aria-multiline':'true'} },
 });
 const format = useEditorState({editor,selector:({editor:e})=>({
  bold:!!e?.isActive('bold'),italic:!!e?.isActive('italic'),heading:!!e?.isActive('heading',{level:2}),
  bullets:!!e?.isActive('bulletList'),numbered:!!e?.isActive('orderedList'),quote:!!e?.isActive('blockquote'),
 })});

 useEffect(()=>{onDirty(dirty); return ()=>onDirty(false);},[dirty,onDirty]);
 useEffect(()=>{
  if (!dirty) return;
  const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
  window.addEventListener('beforeunload',protect);
  return ()=>window.removeEventListener('beforeunload',protect);
 },[dirty]);

 const save = useCallback(async () => {
  if (!editor || !pending || busy.current || !journalDate(date)) return;
  if (!attempt.current && !rev.current && !title.trim() && editor.isEmpty) {setSaved(version);return;}
  // Keep the exact submitted snapshot until acknowledged, including after network errors.
  const write = attempt.current ?? {seq:version,writeId:crypto.randomUUID(),entry:{id:entry.id,title,date,content:editor.getJSON(),revision:rev.current}};
  attempt.current = write;
  busy.current = true; setWorking(true); setError('');
  try {
   const result = await saveJournal(write.entry,write.writeId);
   rev.current = result.revision; attempt.current = null; setSaved(write.seq); onChange();
  } catch (e) {
   if (navigator.onLine && e instanceof Error && /日期、标题或正文|过长|图片尚未/.test(e.message)) attempt.current = null;
   setError((e as Error).message);
  } finally { busy.current=false;setWorking(false); }
 },[editor,pending,date,title,entry.id,version,onChange]);

 useEffect(()=>{
  if (!editor || !pending || working || error || !journalDate(date)) return;
  const timer = setTimeout(()=>void save(),850);
  return ()=>clearTimeout(timer);
 },[editor,pending,working,error,date,save]);

 async function addImage(file: File) {
  if (!editor) return;
  setUploading(true);
  try { editor.chain().focus().setImage({src:await uploadJournalImage(file),alt:file.name}).run(); }
  catch (e) { setError((e as Error).message); }
  finally { setUploading(false); }
 }

 async function exportMarkdown() {
  if (!editor) return;
  setExporting(true);
  try {
   const attachments = new Set<string>();
   editor.state.doc.descendants(node=>{if(node.type.name==='image')attachments.add(node.attrs.src);});
   const safeTitle = title.trim().replace(/[\r\n]+/g,' ');
   let markdown = (safeTitle ? '# '+safeTitle+'\n\n' : '') + date + '\n\n' + editor.getMarkdown();
   if (!attachments.size) { downloadJournal(new Blob([markdown],{type:'text/markdown;charset=utf-8'}),date+'.md'); return; }
   const {BlobReader,BlobWriter,TextReader,ZipWriter} = await import('@zip.js/zip.js');
   const zip = new ZipWriter(new BlobWriter('application/zip'),{useWebWorkers:false});
   for (const src of attachments) {
    if (!journalMedia.test(src)) continue;
    const response = await fetch(src,{cache:'no-store'});
    if (!response.ok) throw Error('无法下载日记图片，请重试。');
    const image = await response.blob();
    const extension = image.type === 'image/png' ? 'png' : image.type === 'image/webp' ? 'webp' : 'jpg';
    const relative = 'images/'+src.split('/').at(-1)+'.'+extension;
    await zip.add(relative,new BlobReader(image),{level:0});
    markdown = markdown.replaceAll(src,relative);
   }
   await zip.add(date+'.md',new TextReader(markdown));
   downloadJournal(await zip.close(),date+'.zip');
  } catch(e) { setError((e as Error).message); }
  finally { setExporting(false); }
 }

 async function remove() {
  if (!rev.current || dirty || busy.current || !confirmInterface('删除这篇日记？')) return;
  busy.current = true; setWorking(true);
  try { await spaceApi('/api/journal/'+entry.id+'?revision='+rev.current,{method:'DELETE'}); onDelete(); }
  catch (e) { setError((e as Error).message); }
  finally { busy.current=false;setWorking(false); }
 }

 return <ControlI18n as="section" className="journal-editor" aria-label="编辑日记">
  <div className="journal-entry-fields">
   <label className="journal-day-picker">
    <CalendarDays size={16} aria-hidden="true"/>
    <span aria-hidden="true">{journalDate(date)?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')):<LabelI18n text={"选择日期"}/>}</span>
    <ChevronDown size={14} aria-hidden="true"/>
    <ControlI18n as="input" aria-label="日记日期" type="date" required value={date} onChange={event=>{setDate(event.target.value);changed();}}/>
   </label>
   <ControlI18n as="input" className="journal-title" aria-label="日记标题（选填）" placeholder="添加标题" maxLength={200} value={title} onChange={event=>{setTitle(event.target.value);changed();}}/>
  </div>
  <ControlI18n as="div" className="journal-toolbar" role="group" aria-label="正文格式">
   <ControlI18n as="button" type="button" aria-label="粗体" aria-pressed={format?.bold ?? false} disabled={!editor} onClick={()=>editor?.chain().focus().toggleBold().run()}><Bold size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="斜体" aria-pressed={format?.italic ?? false} disabled={!editor} onClick={()=>editor?.chain().focus().toggleItalic().run()}><Italic size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="小标题" aria-pressed={format?.heading ?? false} disabled={!editor} onClick={()=>editor?.chain().focus().toggleHeading({level:2}).run()}><Heading2 size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="项目列表" aria-pressed={format?.bullets ?? false} disabled={!editor} onClick={()=>editor?.chain().focus().toggleBulletList().run()}><List size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="编号列表" aria-pressed={format?.numbered ?? false} disabled={!editor} onClick={()=>editor?.chain().focus().toggleOrderedList().run()}><ListOrdered size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="引用" aria-pressed={format?.quote ?? false} disabled={!editor} onClick={()=>editor?.chain().focus().toggleBlockquote().run()}><Quote size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="撤销编辑" disabled={!editor} onClick={()=>editor?.chain().focus().undo().run()}><Undo2 size={16}/></ControlI18n>
   <ControlI18n as="button" type="button" aria-label="插入图片" disabled={!editor || uploading} onClick={()=>fileInput.current?.click()}><ImagePlus size={16}/></ControlI18n>
   <input hidden ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={event=>{const file=event.target.files?.[0];if(file)void addImage(file);event.target.value='';}}/>
  </ControlI18n>
  <EditorContent editor={editor}/>
  {error && <p className="journal-error" role="alert">{error}</p>}
  <div className="journal-editor-footer">
   <span aria-live="polite">{uploading ? '正在上传图片…' : working ? <LabelI18n text={"正在保存…"}/> : !journalDate(date) ? '请选择有效日期' : pending ? '有未保存修改' : rev.current ? <LabelI18n text={"已保存"}/> : '自动保存'}</span>
   <ControlI18n as="button" className="journal-tool" type="button" title="导出 Markdown" aria-label={exporting?'正在导出':'导出 Markdown'} disabled={!editor || exporting} onClick={()=>void exportMarkdown()}><Download size={18}/></ControlI18n>
   {!!rev.current && <ControlI18n as="button" className="journal-tool journal-delete" title="删除日记" aria-label="删除日记" type="button" disabled={dirty} onClick={()=>void remove()}><Trash2 size={17}/></ControlI18n>}
   <button className="primary" type="button" disabled={!pending || working || !journalDate(date)} onClick={()=>void save()}><LabelI18n text={"保存"}/></button>
  </div>
 </ControlI18n>;
}
