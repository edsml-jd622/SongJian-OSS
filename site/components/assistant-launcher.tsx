'use client';

import { LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Sparkles } from 'lucide-react';
import SpaceThemeIcon from './space-theme-icon';

type Point = { x: number; y: number };
type Drag = { id: number; start: Point; offset: Point; moved: boolean };
const size = 52;
const clamp = (ratio: number) => Math.min(1, Math.max(0, ratio));
const validRatio = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;

export default function AssistantLauncher({ scope, onOpen, buttonRef }: {
 scope: string;
 onOpen: () => void;
 buttonRef: React.RefObject<HTMLButtonElement | null>;
}) {
 const layer = useRef<HTMLDivElement>(null);
 const drag = useRef<Drag | null>(null);
 const suppressClick = useRef(false);
 const [position, setPosition] = useState<Point | null>(null);
 const [dragging, setDragging] = useState(false);
 const key = 'songjian.assistant.position.' + scope;

 useEffect(() => {
  try {
   const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
   setPosition(validRatio(saved?.x) && validRatio(saved?.y) ? { x: saved.x, y: saved.y } : null);
  } catch { setPosition(null); }
 }, [key]);

 function save(point: Point | null) {
  setPosition(point);
  try {
   if (point) localStorage.setItem(key, JSON.stringify(point));
   else localStorage.removeItem(key);
  } catch { /* The in-page position still applies. */ }
 }

 function pointAt(x: number, y: number) {
  const rect = layer.current!.getBoundingClientRect();
  return { x: clamp((x - rect.left) / Math.max(1, rect.width - size)), y: clamp((y - rect.top) / Math.max(1, rect.height - size)) };
 }

 function move(event: PointerEvent<HTMLButtonElement>) {
  const current = drag.current;
  if (!current || current.id !== event.pointerId) return;
  if (!current.moved && Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y) < 7) return;
  current.moved = true;
  suppressClick.current = true;
  setDragging(true);
  setPosition(pointAt(event.clientX - current.offset.x, event.clientY - current.offset.y));
 }

 function finish(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
  const current = drag.current;
  if (!current || current.id !== event.pointerId) return;
  drag.current = null;
  setDragging(false);
  if (current.moved) {
   if (commit) save(pointAt(event.clientX - current.offset.x, event.clientY - current.offset.y));
   else save(position);
  }
 }

 const style = position ? {
  '--assistant-x': position.x,
  '--assistant-y': position.y,
 } as CSSProperties : undefined;
 return <div className="assistant-float" ref={layer}>
  <ControlI18n as="button" className="assistant-launch" type="button" title="AI 助手 · 可拖动"
   ref={buttonRef} aria-label="AI 助手" aria-haspopup="dialog"
   aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
   style={style} data-positioned={!!position} data-dragging={dragging}
   onPointerDown={event => {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    suppressClick.current = false;
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY },
     offset: { x: event.clientX - rect.left, y: event.clientY - rect.top }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
   }}
   onPointerMove={move}
   onPointerUp={event => finish(event, true)}
   onPointerCancel={event => finish(event, false)}
   onLostPointerCapture={event => finish(event, false)}
   onKeyDown={event => {
    if (event.key === 'Home') {
     event.preventDefault();
     save(null);
     return;
    }
    const x = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const y = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (!x && !y) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    save(pointAt(rect.left + x * 16, rect.top + y * 16));
   }}
   onClick={event => {
    if (event.detail !== 0 && suppressClick.current) {
     suppressClick.current = false;
     return;
    }
    onOpen();
   }}>
   <SpaceThemeIcon slot="assistant" fallback={Sparkles} size={23} strokeWidth={2}/>
  </ControlI18n>
 </div>;
}
