'use client';
import { UiText, LocalizedControl, useLanguage } from '@/components/language';
import { useRef, useLayoutEffect, useState, type RefObject, type ReactNode } from 'react';
import { Check, LoaderCircle, ArrowRight } from 'lucide-react';
export function SubmitButton({ state, label, disabled = false }: { state: string; label: string; disabled?: boolean }) {
 return <button type="submit" className={'primary submit ' + state} disabled={disabled || state === 'loading' || state === 'success'} aria-live="polite"><span>{<UiText text={state === 'loading' ? '正在保存' : state === 'success' ? '已保存' : state === 'error' ? '重试保存' : label}/>}</span>{state === 'loading' ? <LoaderCircle size={17} className="spin" /> : state === 'success' ? <Check size={17} /> : <ArrowRight size={17} />}</button>;
}
function useSelectionMotion(root: RefObject<HTMLElement | null>, bar: RefObject<HTMLSpanElement | null>, value: string, selector: string) {
 const initialized = useRef(false);
 useLayoutEffect(() => {
  const update = (animate: boolean) => {
   const button = root.current?.querySelector<HTMLButtonElement>(selector); const container = root.current, indicator = bar.current;
   if (!button || !container || !indicator) return;
   const current = getComputedStyle(indicator);
   const before = { left: parseFloat(current.left), right: parseFloat(current.right), top: parseFloat(current.top), bottom: parseFloat(current.bottom) };
   const target = { left: button.offsetLeft, right: container.clientWidth - button.offsetLeft - button.offsetWidth, top: button.offsetTop, bottom: container.clientHeight - button.offsetTop - button.offsetHeight };
   indicator.getAnimations().forEach(a => a.cancel());
   for (const edge of ['left', 'right', 'top', 'bottom'] as const) indicator.style[edge] = target[edge] + 'px';
   if (animate && initialized.current && !motionPreference().matches) {
    const horizontal = Math.abs(target.left - before.left) >= Math.abs(target.top - before.top);
    const forward = horizontal ? target.left >= before.left : target.top >= before.top;
    const leading = horizontal ? (forward ? 'right' : 'left') : (forward ? 'bottom' : 'top');
    const trailing = horizontal ? (forward ? 'left' : 'right') : (forward ? 'top' : 'bottom');
    for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
     if (!Number.isFinite(before[edge]) || before[edge] === target[edge]) continue;
     indicator.animate([{ [edge]: before[edge] + 'px' }, { [edge]: target[edge] + 'px' }], { duration: edge === leading ? 205 : 235, delay: edge === trailing ? 24 : 0, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'backwards' });
    }
   }
   initialized.current = true;
  };
  update(true);
  let width = root.current?.clientWidth, height = root.current?.clientHeight;
  const observer = new ResizeObserver(() => {
   if (width === root.current?.clientWidth && height === root.current?.clientHeight) return;
   width = root.current?.clientWidth; height = root.current?.clientHeight; update(false);
  });
  if (root.current) observer.observe(root.current);
  const media = motionPreference();
  const preference = () => update(false); media.addEventListener('change', preference);
  return () => { observer.disconnect(); media.removeEventListener('change', preference); };
 }, [value, selector, root, bar]);
}
export function Tabs({ items, value, onChange }: { items: string[]; value: string; onChange: (s: string) => void }) {
 const { language } = useLanguage();
 const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLSpanElement>(null);
 useSelectionMotion(root, bar, value + language, '[aria-pressed="true"]');
 return <div className="tabs" ref={root}>{items.map(item => <button type="button" key={item} aria-pressed={item === value} onClick={() => onChange(item)}>{<UiText text={item}/>}</button>)}<span ref={bar} className="tab-indicator" /></div>;
}
export function SlidingNav({ value, children }: { value: string; children: ReactNode }) {
 const root = useRef<HTMLElement>(null), bar = useRef<HTMLSpanElement>(null);
 useSelectionMotion(root, bar, value, '[aria-current="page"]');
 return <LocalizedControl as="nav" ref={root} className="sliding-nav" aria-label="个人空间导航"><span ref={bar} className="nav-indicator" aria-hidden="true" />{children}</LocalizedControl>;
}
export function MotionSurface({ value, order, children }: { value: string; order: number; children: ReactNode }) {
 const root = useRef<HTMLDivElement>(null), previous = useRef({ value, order });
 useLayoutEffect(() => {
  const node = root.current;
  if (!node || previous.current.value === value) return;
  const direction = order >= previous.current.order ? 1 : -1;
  previous.current = { value, order };
  const interrupted = node.getAnimations().length > 0;
  const current = getComputedStyle(node);
  const from = interrupted ? { transform: current.transform } : { transform: `translateX(${direction * 24}px)` };
  node.getAnimations().forEach(a => a.cancel());
  if (!motionPreference().matches) node.animate([from, { transform: 'translateX(0)' }], { duration: 240, easing: 'cubic-bezier(.25,.55,.25,1)' });
 }, [value, order]);
 return <div className="motion-surface"><div ref={root} className="motion-content">{children}</div></div>;
}
export function Toggle({ checked, onChange, label = '公开展示这张作品' }: { checked: boolean; onChange: () => void; label?: string }) {
 const [moved, setMoved] = useState(false);
 return <LocalizedControl as="button" type="button" role="switch" aria-label={label} aria-checked={checked} className={'toggle ' + (checked ? 'on' : '') + (moved ? ' moved' : '')} onClick={() => { setMoved(true); onChange(); }}><span /></LocalizedControl>;
}

import {motionPreference} from "./site-motion";
