// Lucian UX/UI Prompt #208 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#208
'use client';
import { LocalizedControl } from '@/components/language';
import { useEffect, useRef, type ReactNode } from 'react';

export default function DockNav({ value, children, label = '个人空间导航' }: { value: string; children: ReactNode; label?: string }) {
 const root = useRef<HTMLElement>(null);
 useEffect(() => {
  const node = root.current; if (!node) return;
  const items = Array.from(node.querySelectorAll<HTMLElement>('button,a')).map(el => ({ el, s: 28 }));
  const reduced = motionPreference(), fine = matchMedia('(hover: hover) and (pointer: fine)');
  let mx: number | null = null, focused = -1, raf = 0;
  function frame() {
   raf = 0; let busy = false;
   items.forEach((item, i) => {
    const c = (i - (items.length - 1) / 2) * 71;
    const target = reduced.matches ? 28 : mx !== null ? 28 + 26 * Math.exp(-Math.pow((mx - c) / 58, 2) * 1.6) : focused === i ? 54 * .8 : 28;
    item.s += (target - item.s) * (reduced.matches ? 1 : .28);
    if (Math.abs(target - item.s) > .1) busy = true; else item.s = target;
    item.el.style.setProperty('--s', item.s.toFixed(2) + 'px'); item.el.style.setProperty('--lift', ((item.s - 28) * .25).toFixed(2) + 'px');
   });
   if (busy) raf = requestAnimationFrame(frame);
  }
  function run() { if (!raf) raf = requestAnimationFrame(frame); }
  function move(e: PointerEvent) { if (!fine.matches || e.pointerType === 'touch') return; const r = node!.getBoundingClientRect(); mx = e.clientX - r.left - r.width / 2; run(); }
  function leave() { mx = null; run(); }
  function focus(e: FocusEvent) { focused = items.findIndex(item => item.el.contains(e.target as Node)); mx = null; run(); }
  function blur() { focused = -1; run(); }
  function click(e: MouseEvent) { const item = items.find(item => item.el.contains(e.target as Node)); if (!item || reduced.matches) return; item.el.classList.remove('is-hop'); void item.el.offsetWidth; item.el.classList.add('is-hop'); }
  node.addEventListener('pointermove', move); node.addEventListener('pointerleave', leave); node.addEventListener('focusin', focus); node.addEventListener('focusout', blur); node.addEventListener('click', click); reduced.addEventListener('change', run); fine.addEventListener('change', leave);
  return () => { cancelAnimationFrame(raf); node.removeEventListener('pointermove', move); node.removeEventListener('pointerleave', leave); node.removeEventListener('focusin', focus); node.removeEventListener('focusout', blur); node.removeEventListener('click', click); reduced.removeEventListener('change', run); fine.removeEventListener('change', leave); };
 }, [value]);
 return <LocalizedControl as="nav" ref={root} className="ux u208-dock" aria-label={label}>{children}</LocalizedControl>;
}

import {motionPreference} from "./site-motion";
