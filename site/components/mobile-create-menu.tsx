// Lucian UX/UI Prompt #011 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#011
'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Camera, Dumbbell, Utensils } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';

const actions = [
 { kind: 'meal', name: '饮食', icon: Utensils, color: 'linear-gradient(140deg,#FF8A65,#FF5A6E)' },
 { kind: 'fitness', name: '训练', icon: Dumbbell, color: 'linear-gradient(140deg,#5B8CFF,#3D6BFF)' },
 { kind: 'photo', name: '摄影', icon: Camera, color: 'linear-gradient(140deg,#FFC24B,#F59E0B)' },
].map((item, index) => {
 const angle = (174 - index * 28) * Math.PI / 180, radius = 190;
 return { ...item, x: radius * Math.cos(angle), y: -radius * Math.sin(angle) };
});
export default function MobileCreateMenu({ onCreate, photography = true }: { onCreate: (kind: string) => void; photography?: boolean }) {
 const visibleActions = actions.filter(item => photography || item.kind !== 'photo');
 const [open, setOpen] = useState(false), [picked, setPicked] = useState<string | null>(null);
 const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), id = useId();
 useEffect(() => {
  const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
  const desktop = matchMedia('(min-width:701px)');
  const resize = () => { if (desktop.matches) { setOpen(false); setPicked(null); if (timer.current) clearTimeout(timer.current); } };
  document.addEventListener('pointerdown', close); desktop.addEventListener('change', resize);
  return () => { document.removeEventListener('pointerdown', close); desktop.removeEventListener('change', resize); if (timer.current) clearTimeout(timer.current); };
 }, []);
 return <div ref={root} className={'ux u011 mobile-create-menu ' + (open ? 'is-open' : '')} onKeyDown={event => {
  if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
 }}>
  <span className="u011-halo" aria-hidden="true" />
  <LocalizedControl as="button" ref={trigger} className="u011-fab" type="button" aria-expanded={open} aria-controls={id} aria-label={open ? '关闭新增记录菜单' : '新增记录'} disabled={picked !== null} onClick={() => setOpen(!open)}><Plus aria-hidden="true" /></LocalizedControl>
  <LocalizedControl as="div" id={id} className="u011-actions" role="group" aria-label="新增记录类型" inert={!open}>
   {visibleActions.map((item, index) => <LocalizedControl as="button" type="button" key={item.kind} className={'u011-it ' + (picked === item.kind ? 'is-picked' : '')} tabIndex={open ? 0 : -1} aria-label={'新增' + item.name + '记录'} disabled={picked !== null} style={{ '--i': index, '--x': item.x + 'px', '--y': item.y + 'px', '--c': item.color } as CSSProperties} onKeyDown={event => {
    const direction = ['ArrowRight','ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 0;
    if (direction) { event.preventDefault(); root.current?.querySelectorAll<HTMLButtonElement>('.u011-it')[(index + direction + visibleActions.length) % visibleActions.length]?.focus(); }
   }} onClick={() => {
    if (picked) return; setPicked(item.kind);
    timer.current = setTimeout(() => { setOpen(false); setPicked(null); trigger.current?.focus({ preventScroll: true }); onCreate(item.kind); }, motionPreference().matches ? 0 : 260);
   }}><i aria-hidden="true"><item.icon /></i><span>{<UiText text={item.name}/>}</span></LocalizedControl>)}
  </LocalizedControl>
 </div>;
}

import {motionPreference} from "./site-motion";
