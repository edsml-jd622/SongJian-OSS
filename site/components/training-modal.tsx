'use client';
import {useEffect,useId,useRef} from 'react';
import {X} from 'lucide-react';
import {LocalizedControl} from './language';
export function TrainingModal({ title, children, onClose, wide = false }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
 const ref = useRef<HTMLDialogElement>(null);
 const titleId = useId();
 useEffect(() => {
  const dialog = ref.current;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog?.showModal();
  return () => {
   dialog?.close();
   requestAnimationFrame(() => opener?.isConnected && opener.focus({ preventScroll: true }));
  };
 }, []);
 return <dialog className={'training-modal ' + (wide ? 'training-wide' : '')} ref={ref} aria-labelledby={titleId}
  onCancel={event => { event.preventDefault(); onClose(); }}
  onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
  <header><h2 id={titleId} tabIndex={-1} ref={node => { node?.setAttribute('autofocus', ''); }}>{title}</h2>
   <LocalizedControl as="button" className="icon-button" aria-label="关闭" onClick={onClose}><X size={20}/></LocalizedControl>
  </header>
  <div className="training-modal-body">{children}</div>
 </dialog>;
}
