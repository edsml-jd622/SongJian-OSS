import { z } from 'zod';
import type { JSONContent } from '@tiptap/core';

export const journalId = /^[a-f0-9]{64}$|^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const journalMedia = /^\/api\/journal\/media\/[a-f0-9]{64}$/;
export const journalImageMax = 20 * 1024 * 1024;
export const journalImageTypes = {
 jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
} as const;

export type JournalSummary = { id: string; date: string; title: string; excerpt: string };
export type JournalEntry = Omit<JournalSummary, 'excerpt'> & { content: JSONContent; revision: number };

export function journalDate(value: string) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
 const date = new Date(value + 'T00:00:00Z');
 return Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
}

export const journalWrite = z.object({
 title: z.string().trim().max(200),
 date: z.string().refine(journalDate),
 revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
 writeId: z.string().uuid(),
 content: z.unknown(),
});

export function journalDocument(value: unknown) {
 let text = '', count = 0;
 const images = new Set<string>();
 const blocks = new Set(['doc','paragraph','heading','blockquote','bulletList','orderedList','listItem','horizontalRule','codeBlock','image']);
 const marks = new Set(['bold','italic','strike','code','underline']);
 const textBlocks = new Set(['paragraph','heading','codeBlock']);
 function visit(value: unknown, parent: string, depth: number): JSONContent {
  if (!value || typeof value !== 'object' || depth > 24 || ++count > 15000) throw Error('日记格式无效。');
  const node = value as JSONContent;
  const type = node.type ?? '';
  const valid = parent === '' ? type === 'doc'
    : ['paragraph','heading'].includes(parent) ? ['text','hardBreak'].includes(type)
    : parent === 'codeBlock' ? type === 'text'
    : ['bulletList','orderedList'].includes(parent) ? type === 'listItem'
    : blocks.has(type) && type !== 'doc' && type !== 'listItem';
  if (!valid) throw Error('日记包含不支持的内容。');
  if (type === 'text') {
   if (typeof node.text !== 'string' || !node.text) throw Error('日记文字格式无效。');
   text += node.text;
   const formatting = node.marks ?? [];
   if (!Array.isArray(formatting) || formatting.length > marks.size || formatting.some(mark => !marks.has(mark?.type))) throw Error('日记包含不支持的文字样式。');
   const cleanMarks = [...new Set(formatting.map(mark => mark.type))].map(type => ({type}));
   return {type, text:node.text, ...(cleanMarks.length && parent !== 'codeBlock' ? {marks:cleanMarks} : {})};
  }
  if (type === 'image') {
   const {src, alt} = node.attrs ?? {};
   if (typeof src !== 'string' || !journalMedia.test(src)) throw Error('请先将图片上传到本空间。');
   images.add(src.slice('/api/journal/media/'.length));
   return {type, attrs:{src, alt:typeof alt === 'string' ? alt.slice(0,200) : ''}};
  }
  if (type === 'hardBreak' || type === 'horizontalRule') { text += '\n'; return {type}; }
  if (node.content !== undefined && !Array.isArray(node.content)) throw Error('日记结构无效。');
  const content = node.content?.map(child => visit(child,type,depth+1)) ?? [];
  if (textBlocks.has(type)) text += '\n';
  if (type === 'doc' && !content.length) content.push({type:'paragraph'});
  if ((type === 'blockquote' || type === 'listItem') && !content.length) content.push({type:'paragraph'});
  if (type === 'listItem' && content[0].type !== 'paragraph') content.unshift({type:'paragraph'});
  if (['bulletList','orderedList'].includes(type) && !content.length) throw Error('日记列表为空。');
  const attrs = type === 'heading' ? {level:Math.max(1,Math.min(6,Math.trunc(Number(node.attrs?.level)||1)))}
   : type === 'orderedList' ? {start:Math.max(1,Math.min(9999,Math.trunc(Number(node.attrs?.start)||1)))} : undefined;
  return {type, ...(attrs ? {attrs} : {}), ...(content.length ? {content} : {})};
 }
 const content = visit(value,'',0);
 return {content, plainText:text.trim(), images:[...images]};
}
