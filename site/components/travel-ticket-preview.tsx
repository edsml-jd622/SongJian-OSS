'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useId, useRef, useState } from 'react';
import { Download, Paperclip, X } from 'lucide-react';
import type { PrivateFile } from '@/lib/private-files';

export default function TravelTicketPreview({ trip, file, compact = false }: {
 trip: string; file: PrivateFile; compact?: boolean;
}) {
 const [open, setOpen] = useState(false);
 const trigger = useRef<HTMLButtonElement>(null);
 return <>
  <button ref={trigger} type="button" className="quiet travel-ticket-button" aria-haspopup="dialog"
   aria-label={compact ? '预览 ' + file.name : undefined} onClick={() => setOpen(true)}>
   <Paperclip size={15} aria-hidden="true"/>{file.name}
  </button>
  {open && <TicketDialog trip={trip} file={file} onClose={() => {
   setOpen(false);
   trigger.current?.focus({preventScroll:true});
  }}/>}
 </>;
}

function TicketDialog({ trip, file, onClose }: { trip: string; file: PrivateFile; onClose: () => void }) {
 const dialog = useRef<HTMLDialogElement>(null);
 const title = useId();
 const [url, setUrl] = useState('');
 const [error, setError] = useState('');
 const [attempt, setAttempt] = useState(0);

 useEffect(() => {
  const node = dialog.current;
  if (node && !node.open) node.showModal();
 }, []);

 useEffect(() => {
  const request = new AbortController();
  let objectUrl = '';
  async function load() {
   const response = await fetch('/api/travel/attachments?' + new URLSearchParams({trip,file:file.id}), {
    cache:'no-store', signal:request.signal,
   });
   if (!response.ok) throw Error();
   const blob = await response.blob();
   if (request.signal.aborted) return;
   if (blob.type !== file.mime || blob.size !== file.size) throw Error();
   objectUrl = URL.createObjectURL(blob);
   setUrl(objectUrl);
  }
  void load().catch(() => {
   if (!request.signal.aborted) setError('暂时无法读取这张票券。');
  });
  return () => {
   request.abort();
   if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
 }, [trip, file.id, file.mime, file.size, attempt]);

 return <dialog ref={dialog} className="travel-dialog travel-ticket-preview" aria-labelledby={title} onClose={onClose}>
  <header>
   <h2 id={title}>{file.name}</h2>
   <ControlI18n as="button" type="button" className="quiet icon-button travel-ticket-close" aria-label="关闭预览" autoFocus
    onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true"/></ControlI18n>
  </header>
  <div className="travel-ticket-body" aria-busy={!error && !url}>
   {!url && !error && <p role="status"><LabelI18n text={"正在打开票券…"}/></p>}
   {error && <div><p role="alert">{error}</p>{!url && <button type="button" className="secondary"
    onClick={() => {setError('');setAttempt(value => value+1);}}><LabelI18n text={"重试"}/></button>}</div>}
   {url && !error && (file.mime === 'application/pdf'
    ? <iframe src={url} title={file.name}/>
    : <img src={url} alt={file.name} onError={() => setError('无法显示图片，可以下载原文件查看。')}/>)}
  </div>
  <footer>{url && <a className="secondary travel-ticket-download" href={url} download={file.name}>
   <Download size={16} aria-hidden="true"/> <LabelI18n text={"下载原文件"}/>
  </a>}</footer>
 </dialog>;
}
