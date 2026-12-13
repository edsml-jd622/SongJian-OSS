'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useLayoutEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

type Props = {
 count: number; loading: boolean; section: string; query: string; from: string; to: string; kind: string; order: string;
 onQuery: (value: string) => void; onFrom: (value: string) => void; onTo: (value: string) => void;
 onKind: (value: string) => void; onOrder: (value: string) => void; onClear: () => void;
};
export default function RecordFilters(props: Props) {
 const [open, setOpen] = useState(false), root = useRef<HTMLDivElement>(null), surface = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null);
 const expanded = useRef(false), animations = useRef<Animation[]>([]), reduced = useRef(false);
 const active = !!(props.query || props.from || props.to || props.kind || props.order !== 'newest');
 const invalid = !!(props.from && props.to && props.from > props.to);
 useLayoutEffect(() => {
  const shell = root.current!, panel = surface.current!, inner = content.current!, media = motionPreference();
  let width = 0, height = 0, frame = 0;
  function measure() {
   const nextWidth = shell.clientWidth, contentWidth = Math.max(0, nextWidth - 2) + 'px';
   if (inner.style.width !== contentWidth) inner.style.width = contentWidth;
   const nextHeight = inner.scrollHeight;
   if (width === nextWidth && height === nextHeight) return;
   const running = animations.current.some(animation => animation.playState === 'running');
   const progress = animations.current[0] ? Number(animations.current[0].currentTime ?? 0) / 480 : expanded.current ? 1 : 0;
   width = nextWidth; height = nextHeight;
   animations.current.forEach(animation => animation.cancel());
   animations.current = [
    panel.animate([{ width: '44px', height: '44px', borderRadius: '22px' }, { width: width + 'px', height: height + 'px', borderRadius: '20px' }], { duration: 480, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'both' }),
    shell.animate([{ height: '44px' }, { height: height + 'px' }], { duration: 480, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'both' }),
   ];
   reduced.current = media.matches;
   for (const animation of animations.current) {
    animation.pause(); animation.currentTime = reduced.current ? expanded.current ? 480 : 0 : progress * 480;
    animation.playbackRate = expanded.current ? 1 : -1;
    if (running && !reduced.current) animation.play();
   }
  }
  const preference = () => { reduced.current = media.matches; if (media.matches) animations.current.forEach(animation => { animation.pause(); animation.currentTime = expanded.current ? 480 : 0; }); };
  const observer = new ResizeObserver(entries => {
   if (!entries.some(entry => entry.target === inner || Math.round(entry.contentRect.width) !== Math.round(width))) return;
   cancelAnimationFrame(frame); frame = requestAnimationFrame(measure);
  });
  measure(); observer.observe(shell); observer.observe(inner); media.addEventListener('change', preference);
  return () => { cancelAnimationFrame(frame); observer.disconnect(); media.removeEventListener('change', preference); animations.current.forEach(animation => animation.cancel()); };
 }, []);
 function toggle(next = !expanded.current) {
  if (!next && content.current?.contains(document.activeElement)) button.current?.focus();
  expanded.current = next; setOpen(next);
  for (const animation of animations.current) {
   if (reduced.current) { animation.pause(); animation.currentTime = next ? 480 : 0; }
   else { animation.playbackRate = next ? 1 : -1; animation.play(); }
  }

 }
 return <div className={'record-filter-group ' + (open ? 'is-open' : '')} onKeyDown={event => { if (event.key === 'Escape' && expanded.current) { event.preventDefault(); toggle(false); } }}>
  <div className="record-filter-shell" ref={root}>
   <h2 className="record-list-heading" aria-hidden={open}><UiText text="记录列表"/><small>{props.count.toString().padStart(2, '0')}</small></h2>
   <div className="record-filter-surface" ref={surface}>
    <div id={'record-filter-content-' + props.section} className="record-filter-content" ref={content} inert={!open} aria-hidden={!open}>
     <div className="record-filter-title"><UiText text="搜索与筛选"/></div>
     <div className="record-filter-inputs">
      <label className="record-search"><Search size={17} aria-hidden="true" /><LocalizedControl as="input" ref={input} type="search" aria-label="搜索记录" placeholder="搜索标题、笔记、标签或食物" value={props.query} onChange={event => props.onQuery(event.target.value)} /></label>
      <div className="record-filter-fields">
       <label><UiText text="开始日期"/><LocalizedControl as="input" aria-label="开始日期" type="date" value={props.from} onChange={event => props.onFrom(event.target.value)} /></label>
       <label><UiText text="结束日期"/><LocalizedControl as="input" aria-label="结束日期" type="date" value={props.to} onChange={event => props.onTo(event.target.value)} /></label>
       {props.section === 'library' && <label><UiText text="类型"/><select value={props.kind} onChange={event => props.onKind(event.target.value)}><option value=""><UiText text="全部作品"/></option><option value="book"><UiText text="书籍"/></option><option value="movie"><UiText text="电影"/></option><option value="music"><UiText text="音乐"/></option><option value="game"><UiText text="游戏"/></option></select></label>}
       <label><UiText text="排序"/><select value={props.order} onChange={event => props.onOrder(event.target.value)}><option value="newest"><UiText text="日期从新到旧"/></option><option value="oldest"><UiText text="日期从旧到新"/></option></select></label>
      </div>
      {invalid && <p role="alert" className="form-error"><UiText text="开始日期不能晚于结束日期。"/></p>}
      <div className="filter-summary"><span role="status">{<UiText text={props.loading ? '正在加载…' : `找到 ${props.count} 条记录`}/>}</span><button type="button" className="quiet" disabled={!active} onClick={props.onClear}><UiText text="清除筛选"/></button></div>
     </div>
    </div>
    <LocalizedControl as="button" type="button" ref={button} className="record-filter-toggle" aria-label={open ? '收起搜索与筛选' : '搜索与筛选'} aria-controls={'record-filter-content-' + props.section} aria-expanded={open} onClick={() => toggle()}><Search className="filter-search-icon" size={19} /><X className="filter-close-icon" size={19} />{active && !open && <LocalizedControl as="span" className="filter-active-dot" aria-label="已设置筛选" />}</LocalizedControl>
   </div>
  </div>
  {active && !open && <div className="collapsed-filter-summary"><span><UiText text="已筛选 ·"/>{props.count} <UiText text="条记录"/></span><button type="button" className="quiet" onClick={props.onClear}><UiText text="清除"/></button></div>}
 </div>;
}

import {motionPreference} from "./site-motion";
