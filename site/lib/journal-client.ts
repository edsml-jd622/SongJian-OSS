import { spaceApi } from '@/components/use-space-data';
import { uploadPreview } from '@/lib/upload-preview';
import { journalImageMax, type JournalEntry } from './journal';

export async function journalHash(data: ArrayBuffer | string) {
 const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}

export async function uploadJournalImage(file: Blob) {
 if (file.size > journalImageMax) throw Error('单张图片最多 20 MB。');
 const type = file.type || (file instanceof File && /\.hei[cf]$/i.test(file.name) ? 'image/heic' : '');
 let image = file;
 if (['image/heic','image/heif'].includes(type)) {
  try { image = await uploadPreview(new File([file],'apple-photo',{type})); }
  catch { throw Error('当前浏览器无法转换这张 HEIC 照片，请在可打开原照片的 Apple 设备上重试，或先转换为 JPEG。'); }
 }
 const hash = await journalHash(await image.arrayBuffer());
 return (await spaceApi<{src:string}>('/api/journal/media/'+hash,{method:'PUT',headers:{'Content-Type':image.type},body:image})).src;
}

export function saveJournal(entry: JournalEntry, writeId: string) {
 return spaceApi<{revision:number;duplicate:boolean}>('/api/journal/'+entry.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...entry,writeId})});
}

export function downloadJournal(file: Blob, name: string) {
 const url=URL.createObjectURL(file), link=document.createElement('a');
 link.href=url; link.download=name; link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
