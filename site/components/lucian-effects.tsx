// Lucian UX/UI Prompt #228 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#228
'use client';
import { useEffect } from 'react';

export default function LucianEffects() {
 useEffect(() => {
  const media = matchMedia('(hover: hover) and (pointer: fine)'), reduced = motionPreference();
  const selector = '.photo-card,.food-library-card,.diary-meal-card,.board-panel,.record,.stat-grid article';
  let x = -500, y = -500, opacity = 0, target = 0, raf = 0, last = 0;
  const touched = new Set<HTMLElement>();
  function paint() {
   touched.forEach(node => { if (!node.isConnected) touched.delete(node); });
   document.querySelectorAll<HTMLElement>(selector).forEach(node => {
    const r = node.getBoundingClientRect();
    if (r.bottom < -160 || r.top > innerHeight + 160) { node.style.setProperty('--o', '0'); return; }
    touched.add(node); node.classList.add('u228-card');
    node.style.setProperty('--cx', (x - r.left) + 'px'); node.style.setProperty('--cy', (y - r.top) + 'px'); node.style.setProperty('--o', String(opacity));
   });
  }
  function frame(now: number) {
   raf = 0; const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
   opacity += (target - opacity) * (reduced.matches ? 1 : Math.min(1, dt * (target ? 8 : 2.5)));
   if (Math.abs(target - opacity) < .005) opacity = target;
   paint(); if (opacity !== target) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function move(event: PointerEvent) { if (!media.matches || event.pointerType === 'touch') return; x = event.clientX; y = event.clientY; target = 1; kick(); }
  function leave() { target = 0; kick(); }
  function scroll() { if (opacity) kick(); }
  document.addEventListener('pointermove', move, { passive: true }); document.documentElement.addEventListener('pointerleave', leave); window.addEventListener('blur', leave); window.addEventListener('scroll', scroll, { passive: true }); media.addEventListener('change', leave);
  return () => { cancelAnimationFrame(raf); document.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', leave); window.removeEventListener('blur', leave); window.removeEventListener('scroll', scroll); media.removeEventListener('change', leave); touched.forEach(node => { node.classList.remove('u228-card'); ['--cx','--cy','--o'].forEach(key => node.style.removeProperty(key)); }); };
 }, []);
 return null;
}

import {motionPreference} from "./site-motion";
