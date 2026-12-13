import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js';
import { DOMParser as DocumentParser, type Schema } from '@tiptap/pm/model';
import type { JSONContent } from '@tiptap/core';
import { journalDate, journalDocument, journalImageMax, journalImageTypes } from './journal';
import { journalHash, saveJournal, uploadJournalImage } from './journal-client';

const entryLimit = 750000;
const archiveLimit = 1024 * 1024 * 1024;
const placeholders = '/api/journal/media/';
const richTags = new Set('p div br h1 h2 h3 h4 h5 h6 strong b em i u s del ul ol li blockquote pre code hr'.split(' '));
const hiddenTags = new Set('script style link meta title template iframe object embed svg noscript head button nav'.split(' '));
const basename = (path: string) => path.split('/').at(-1) ?? '';
const ext = (path: string) => basename(path).split('.').at(-1)?.toLowerCase() ?? '';
const imageMime = (path: string) => journalImageTypes[ext(path) as keyof typeof journalImageTypes];

type Attachment = { path: string; entry: FileEntry; mime: string };
export type AppleEntry = { id: string; date: string; title: string; content: JSONContent; photos: Map<string,Attachment>; warnings: string[]; excerpt: string };
export type ApplePreview = { entries: AppleEntry[]; skipped: number; close: () => Promise<void> };

async function extract(entry: FileEntry, max: number, type = '') {
 if (entry.encrypted || entry.uncompressedSize > max) throw Error('附件超过限制或已加密。');
 const chunks: Uint8Array<ArrayBuffer>[] = [];
 let size = 0;
 await entry.getData(new WritableStream<Uint8Array>({
  write(chunk) {
   size += chunk.byteLength;
   if (size > max) throw Error('解压内容超过限制。');
   chunks.push(new Uint8Array(chunk));
  },
 }), {checkSignature:true,useWebWorkers:false});
 return new Blob(chunks,{type});
}

function attachmentPath(file: string, reference: string) {
 try {
  if (!reference || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) return '';
  const url = new URL(reference,'https://apple-journal.invalid/'+file.split('/').map(encodeURIComponent).join('/'));
  return url.origin === 'https://apple-journal.invalid' ? decodeURIComponent(url.pathname.slice(1)) : '';
 } catch { return ''; }
}

function dateAtStart(value: string) {
 const match = value.trim().match(/^\d{4}-\d{2}-\d{2}(?=$|[T\s._-])/);
 return match && journalDate(match[0]) ? match[0] : '';
}

async function parseEntry(file: FileEntry, lookup: Map<string, FileEntry>, schema: Schema) {
 const html = await (await extract(file,entryLimit)).text();
 const template = document.createElement('template');
 template.innerHTML = html; // Inert template. Build a fresh tree with an allowlist below.
 const root = template.content;
 const titleNode = root.querySelector('.title, .entry-title, .journal-entry-title, h1');
 const filenameTitle = basename(file.filename).match(/^\d{4}-\d{2}-\d{2}_(.+)\.html?$/i)?.[1] ?? '';
 const title = (titleNode?.textContent?.trim() || (/^\(\d+\)$/.test(filenameTitle) ? '' : filenameTitle.replaceAll('_',' '))).slice(0,200);
 const dateNode = root.querySelector('time, .entry-date, .creation-date, .date');
 const date = dateAtStart(basename(file.filename)) || dateAtStart(dateNode?.getAttribute('datetime') ?? '') || dateAtStart(dateNode?.textContent ?? '');
 const warnings = new Set<string>();
 if (!date) warnings.add('未识别到原日期，请手动选择日期。');
 const photos = new Map<string,Attachment>();
 const inert = root.ownerDocument, clean = inert.createElement('div');
 const body = root.querySelector('.bodyText, .entry-content, .entry-body, .journal-entry-content, main, article') ?? root;
 function walk(node: Node, parent: HTMLElement, depth: number) {
  if (depth > 35) throw Error('日记排版嵌套过深。');
  if (node.nodeType === Node.TEXT_NODE) { parent.appendChild(inert.createTextNode(node.textContent ?? '')); return; }
  if (!(node instanceof Element) || node === titleNode || node === dateNode) return;
  const tag = node.localName.toLowerCase();
  if (hiddenTags.has(tag)) return;
  if (node.matches('.gridItem,.assetGrid') && [...node.classList].some(value=>value.startsWith('assetType_') && !['assetType_photo','assetType_livePhoto'].includes(value))) {
   warnings.add('有非图片附件，需从原 ZIP 保留。'); return;
  }
  const reference = node.getAttribute('src') ?? node.getAttribute('href') ?? '';
  const relative = attachmentPath(file.filename,reference);
  const sibling = relative.replace(/(^|\/)Entries\/Resources\//i,'$1Resources/');
  const resource = lookup.has(relative) ? relative : sibling;
  const attachment = lookup.get(resource);
  if (tag === 'img' || (tag === 'a' && imageMime(resource))) {
   const mime = imageMime(resource);
   if (!attachment || !mime || attachment.uncompressedSize > journalImageMax || photos.size >= 100) {
    warnings.add('有图片缺失、格式不支持或超出容量限制。'); return;
   }
   if (mime==='image/heic' || mime==='image/heif') warnings.add('HEIC 照片需要浏览器支持解码。');
   const token = photos.size.toString(16).padStart(64,'0');
   photos.set(token,{path:resource,entry:attachment,mime});
   const image = inert.createElement('img');
   image.setAttribute('src',placeholders+token);
   image.setAttribute('alt',node.getAttribute('alt') ?? basename(resource));
   parent.appendChild(image);
   return;
  }
  if (['video','audio','source'].includes(tag) || (tag === 'a' && attachment)) {
   warnings.add('有非图片附件，需从原 ZIP 保留。'); return;
  }
  const output = richTags.has(tag) ? inert.createElement(tag) : parent;
  if (output !== parent) parent.appendChild(output);
  for (const child of Array.from(node.childNodes)) walk(child,output,depth+1);
 }
 for (const child of Array.from(body.childNodes)) walk(child,clean,0);
 if (body !== root) {
  for (const grid of root.querySelectorAll('.assetGrid')) {
   if (!body.contains(grid) && !grid.parentElement?.closest('.assetGrid')) walk(grid,clean,0);
  }
 }
 const {content,plainText} = journalDocument(DocumentParser.fromSchema(schema).parse(clean).toJSON());
 if (!plainText && !photos.size && !title) throw Error('未找到可导入内容。');
 const id = await journalHash('apple-journal:'+basename(file.filename)+'\n'+await journalHash(html));
 return {id,date,title,content,photos,warnings:[...warnings],excerpt:plainText.slice(0,100)};
}

export async function previewAppleJournal(file: File, schema: Schema) : Promise<ApplePreview> {
 if (!file.size || file.size > archiveLimit) throw Error('请选择 1 GB 以内的 Apple 日记 ZIP。');
 const reader = new ZipReader(new BlobReader(file),{useWebWorkers:false});
 try {
  const lookup = new Map<string,FileEntry>(), html: FileEntry[] = [];
  let total = 0;
  for await (const entry of reader.getEntriesGenerator()) {
   if (++total > 30000) throw Error('ZIP 文件数量超过限制。');
   if (entry.directory || entry.filename.startsWith('__MACOSX/') || entry.filename.split('/').includes('..')) continue;
   if (lookup.has(entry.filename)) throw Error('ZIP 包含重名文件，请从 Apple 日记重新导出。');
   lookup.set(entry.filename,entry);
   if (/(?:^|\/)Entries\/[^/]+\.html?$/i.test(entry.filename)) html.push(entry);
  }
  if (!html.length) throw Error('ZIP 内没有找到 Apple 日记 Entries 目录。');
  if (html.length > 5000 || html.reduce((size,item)=>size+item.uncompressedSize,0) > 30*1024*1024) throw Error('ZIP 中的日记正文超过导入限制。');
  const entries: AppleEntry[] = [];
  let skipped = 0;
  for (const item of html) {
   try { entries.push(await parseEntry(item,lookup,schema)); } catch { skipped++; }
  }
  entries.sort((a,b)=>a.date.localeCompare(b.date));
  return {entries,skipped,close:()=>reader.close()};
 } catch (e) { await reader.close(); throw e; }
}

export async function importAppleEntry(entry: AppleEntry, uploaded: Map<string,string>) {
 const content = structuredClone(entry.content);
 async function attach(node: JSONContent) {
  if (node.type === 'image') {
   const photo = entry.photos.get(String(node.attrs?.src).slice(placeholders.length));
   if (!photo) throw Error('找不到图片附件。');
   let src = uploaded.get(photo.path);
   if (!src) {
    src = await uploadJournalImage(await extract(photo.entry,journalImageMax,photo.mime));
    uploaded.set(photo.path,src);
   }
   node.attrs = {...node.attrs,src};
  }
  for (const item of node.content ?? []) await attach(item);
 }
 await attach(content);
 return saveJournal({id:entry.id,date:entry.date,title:entry.title,content,revision:0},crypto.randomUUID());
}
