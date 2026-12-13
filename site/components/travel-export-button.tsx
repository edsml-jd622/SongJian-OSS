'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import type { PrivateFile } from '@/lib/private-files';
import type { Plan } from '@/lib/travel-plan';
import { downloadTravelPlan } from '@/lib/travel-plan-html';
import { confirmInterface } from '@/lib/language';
import { spaceApi } from './use-space-data';

async function embedTicket(trip: string, file: PrivateFile) {
 const params = new URLSearchParams({trip, file:file.id});
 const response = await fetch('/api/travel/attachments?' + params, {cache:'no-store'});
 if (!response.ok) throw Error('暂时无法读取票券「' + file.name + '」，请重试。');
 const body = await response.blob();
 if (body.size !== file.size || body.type !== file.mime) throw Error('票券已变更，请重新导出。');
 return new Promise<PrivateFile & { preview: { mime: string; base64: string } }>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(Error('无法读取票券「' + file.name + '」。'));
  reader.onload = () => resolve({...file, preview:{mime:file.mime,base64:String(reader.result).split(',')[1]}});
  reader.readAsDataURL(body);
 });
}

export default function TravelExportButton({ plan, trip, disabled, className }: {
 plan: Plan; trip?: string; disabled?: boolean; className?: string;
}) {
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 async function download() {
  setBusy(true); setError('');
  try {
   if (!trip) { downloadTravelPlan(plan); return; }
   const files = await spaceApi<PrivateFile[]>('/api/travel/attachments?trip=' + encodeURIComponent(trip));
   const embed = files.length > 0 && confirmInterface('在 HTML 内嵌票券，打开行程即可在弹窗中查看。拿到这份 HTML 的人也能看到票券。点「取消」则只导出需要登录的票券链接。');
   if (embed && files.reduce((total, file) => total + file.size, 0) > 32 * 1024 * 1024) {
    throw Error('票券合计超过 32 MB。可以重新导出并选择仅保留链接。');
   }
   const exported = [];
   for (const file of files) exported.push(embed ? await embedTicket(trip,file) : file);
   downloadTravelPlan(plan, { origin:location.origin, trip, files:exported });
  } catch (cause) { setError(cause instanceof Error ? cause.message : '暂时无法导出行程，请重试。'); }
  finally { setBusy(false); }
 }
 return <>
  <button type="button" className={className} disabled={disabled || busy} onClick={() => void download()}>
   {className && <Download size={16}/>} {busy ? '正在导出…' : trip ? '导出 HTML' : '导出草稿 HTML'}
  </button>
  {error && <p role="alert">{error}</p>}
 </>;
}
