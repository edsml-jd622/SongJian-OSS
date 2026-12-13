'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Ellipsis, Settings } from 'lucide-react';

export default function ModuleTools({label, children, showLabel = false, closeOnAction = true}: {
 label: string; children: ReactNode; showLabel?: boolean; closeOnAction?: boolean;
}) {
 const id = useId();
 const trigger = useRef<HTMLButtonElement>(null);
 const menu = useRef<HTMLDivElement>(null);
 const [open, setOpen] = useState(false);
 useSetting('csv',()=>{trigger.current?.focus();menu.current?.showPopover()},label==='物品工具');

 function place() {
  if (!trigger.current || !menu.current?.matches(':popover-open')) return;
  const panel = menu.current;
  const anchor = trigger.current.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = (viewport?.offsetLeft ?? 0) + 12;
  const right = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth) - 12;
  const top = (viewport?.offsetTop ?? 0) + 12;
  const bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) - 12;
  panel.style.maxWidth = Math.max(0, right - left) + 'px';
  const below = Math.max(0, bottom - anchor.bottom - 6);
  const above = Math.max(0, anchor.top - top - 6);
  const showAbove = panel.scrollHeight > below && above > below;
  panel.style.maxHeight = (showAbove ? above : below) + 'px';
  panel.style.left = Math.max(left, Math.min(right - panel.offsetWidth, anchor.right - panel.offsetWidth)) + 'px';
  panel.style.top = (showAbove ? Math.max(top, anchor.top - 6 - panel.offsetHeight) : anchor.bottom + 6) + 'px';
  panel.dataset.positioned = '';
 }

 useEffect(() => {
  if (!open) return;
  const viewport = window.visualViewport;
  const resize = new ResizeObserver(place);
  if (trigger.current) resize.observe(trigger.current);
  if (menu.current) resize.observe(menu.current);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  viewport?.addEventListener('resize', place);
  viewport?.addEventListener('scroll', place);
  return () => {
   resize.disconnect();
   window.removeEventListener('resize', place);
   window.removeEventListener('scroll', place, true);
   viewport?.removeEventListener('resize', place);
   viewport?.removeEventListener('scroll', place);
  };
 }, [open]);

 function dismiss() {
  if (!menu.current?.matches(':popover-open')) return;
  menu.current.hidePopover();
  trigger.current?.focus({preventScroll: true});
 }

 return <div className="private-module-tools" onKeyDown={event => {
  if (event.key === 'Escape' && menu.current?.matches(':popover-open')) {
   event.preventDefault();
   event.stopPropagation();
   dismiss();
  }
 }}>
  <button type="button" ref={trigger} className="private-module-tools-trigger" data-text={showLabel || undefined} popoverTarget={id}
   aria-label={label} title={label} aria-controls={id} aria-expanded={open}>
   {showLabel ? <>{label}<ChevronDown size={16} aria-hidden="true"/></> : label.endsWith('工具')?<Ellipsis size={20}/>: <Settings size={18} aria-hidden="true"/>}
  </button>
  <div id={id} ref={menu} popover="auto" className="private-module-tools-panel" role="group" aria-label={label}
   onToggle={event => {
    const shown = event.newState === 'open';
    if (shown) place();
    else delete event.currentTarget.dataset.positioned;
    setOpen(shown);
   }}
   onClick={event => { if (closeOnAction && (event.target as Element).closest('button')) dismiss(); }}>
   {children}
  </div>
 </div>;
}

import {useSetting} from "./settings-target";
