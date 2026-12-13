'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { LocalizedControl } from '@/components/language';

/** A top-layer dialog anchored to the set button, never part of the row layout. */
export default function TrainingSetMenu({ label, children }: { label: string; children: ReactNode }) {
 const trigger = useRef<HTMLButtonElement>(null), dialog = useRef<HTMLDialogElement>(null);
 const motion = useRef<Animation | null>(null), closing = useRef(false), mounted = useRef(true);
 const [open, setOpen] = useState(false);
 const place = useCallback(() => {
  const button = trigger.current, panel = dialog.current;
  if (!button || !panel?.open) return;
  const anchor = button.getBoundingClientRect(), box = panel.getBoundingClientRect();
  const viewport = window.visualViewport, leftEdge = viewport?.offsetLeft ?? 0, topEdge = viewport?.offsetTop ?? 0;
  const rightEdge = leftEdge + (viewport?.width ?? innerWidth), bottomEdge = topEdge + (viewport?.height ?? innerHeight);
  const below = bottomEdge - anchor.bottom - 8 >= box.height;
  panel.style.left = Math.max(leftEdge + 8, Math.min(anchor.right - box.width, rightEdge - box.width - 8)) + 'px';
  panel.style.top = Math.max(topEdge + 8, Math.min(below ? anchor.bottom + 6 : anchor.top - box.height - 6, bottomEdge - box.height - 8)) + 'px';
  panel.style.transformOrigin = below ? 'top right' : 'bottom right';
 }, []);
 const close = useCallback(() => {
  const panel = dialog.current;
  if (!panel?.open || closing.current) return;
  closing.current = true; motion.current?.cancel();
  const finish = () => {
   panel.close(); closing.current = false;
   if (mounted.current) { setOpen(false); trigger.current?.focus({ preventScroll: true }); }
  };
  if (motionPreference().matches) { finish(); return; }
  const animation = panel.animate([{ opacity: 1, transform: 'translateY(0) scale(1)' }, { opacity: 0, transform: 'translateY(-4px) scale(.97)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' });
  motion.current = animation;
  void animation.finished.then(finish).catch(() => {});
 }, []);
 function show() {
  const panel = dialog.current;
  if (!panel || panel.open) return;
  motion.current?.cancel(); closing.current = false;
  panel.showModal(); place(); panel.focus({ preventScroll: true }); setOpen(true);
  if (!motionPreference().matches) motion.current = panel.animate([{ opacity: 0, transform: 'translateY(5px) scale(.96)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 210, easing: 'cubic-bezier(.22,.8,.3,1)' });
 }
 useEffect(() => {
  mounted.current = true;
  return () => { mounted.current = false; motion.current?.cancel(); dialog.current?.close(); };
 }, []);
 useEffect(() => {
  if (!open) return;
  window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', place); viewport?.addEventListener('scroll', place);
  const observer = new ResizeObserver(place);
  if (dialog.current) observer.observe(dialog.current);
  return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); viewport?.removeEventListener('resize', place); viewport?.removeEventListener('scroll', place); observer.disconnect(); };
 }, [open, place]);
 return <div className="training-set-options">
  <LocalizedControl as="button" ref={trigger} type="button" className="training-set-menu-trigger" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={show}><MoreHorizontal size={20} /></LocalizedControl>
  <LocalizedControl as="dialog" ref={dialog} className="training-set-popover" aria-label={label} tabIndex={-1} onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }} onClose={event => { event.stopPropagation(); motion.current?.cancel(); closing.current = false; if (mounted.current) setOpen(false); }} onClick={event => {
   if (event.target !== event.currentTarget) return;
   const box = event.currentTarget.getBoundingClientRect();
   if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
  }}>{children}</LocalizedControl>
 </div>;
}

import {motionPreference} from "./site-motion";
