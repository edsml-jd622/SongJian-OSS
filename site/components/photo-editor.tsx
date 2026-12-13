'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { UiText } from './language';
import '@/app/cover-treatment.css';

export function usePhotoUrl(file: File | null) {
 const [url, setUrl] = useState('');
 useEffect(() => {
  if (!file) { setUrl(''); return; }
  const created = URL.createObjectURL(file);
  setUrl(created);
  return () => URL.revokeObjectURL(created);
 }, [file]);
 return url;
}

export default function PhotoEditor({ file, onUse, onCancel }: {
 file: File; onUse: (photo: File) => void; onCancel: () => void; fitSubject?: boolean;
}) {
 const title = useId(), dialog = useRef<HTMLDialogElement>(null), cancelButton = useRef<HTMLButtonElement>(null);
 const shown = usePhotoUrl(file), [ready, setReady] = useState(''), [failed, setFailed] = useState('');

 useEffect(() => {
  const node = dialog.current;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  node?.showModal();
  cancelButton.current?.focus();
  return () => {
   node?.close();
   requestAnimationFrame(() => opener?.isConnected && opener.focus({ preventScroll: true }));
  };
 }, []);

 return createPortal(<dialog className="photo-editor" ref={dialog} aria-labelledby={title}
  onClose={event => event.stopPropagation()}
  onCancel={event => { event.preventDefault(); event.stopPropagation(); onCancel(); }}>
  <header>
   <button className="quiet" type="button" ref={cancelButton} onClick={onCancel}><UiText text="取消"/></button>
   <h2 id={title}><UiText text="预览图片"/></h2>
   <button className="primary" type="button" disabled={!shown || shown !== ready || shown === failed} onClick={() => onUse(file)}><UiText text="完成"/></button>
  </header>
  <div className="photo-editor-body">
   {shown && shown === failed && <p className="photo-editor-error" role="alert"><UiText text="无法读取这张图片，请重新选择。"/></p>}
   <figure className="photo-editor-figure"><div className="photo-editor-preview">
    {shown && <div className="photo-editor-image"><img key={shown} src={shown} alt={file.name}
     onLoad={() => setReady(shown)} onError={() => setFailed(shown)} draggable={false}/></div>}
   </div></figure>
  </div>
 </dialog>, document.body);
}
