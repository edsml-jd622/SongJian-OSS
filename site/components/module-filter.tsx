'use client';

import { UiText as LabelI18n } from "@/components/language";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode } from 'react';
import { Funnel } from 'lucide-react';
import '@/app/module-filter.css';

export default function ModuleFilter({label,active,children}:{label:string;active:boolean;children:ReactNode}){
 const id=useId();
 const trigger=useRef<HTMLButtonElement>(null),modal=useRef<HTMLDialogElement>(null);
 const panel=useRef<HTMLDivElement>(null),fields=useRef<HTMLDivElement>(null);
 const animation=useRef<Animation|null>(null);
 const [open,setOpen]=useState(false);
 const place=useCallback(()=>{
  const button=trigger.current,target=panel.current,body=fields.current;
  if(!button||!target||!body)return;
  const anchor=button.getBoundingClientRect(),toolbar=button.parentElement!.getBoundingClientRect();
  const viewport=window.visualViewport;
  const start=(viewport?.offsetLeft??0)+12,end=(viewport?.offsetLeft??0)+(viewport?.width??window.innerWidth)-12;
  const top=(viewport?.offsetTop??0)+12,bottom=(viewport?.offsetTop??0)+(viewport?.height??window.innerHeight)-12;
  const width=Math.min(toolbar.width,390,end-start);
  const left=Math.max(start,Math.min(end-width,Math.max(toolbar.left,anchor.right-width)));
  target.style.width=width+'px';
  const below=bottom-anchor.bottom-8,above=anchor.top-top-8;
  const naturalHeight=target.offsetHeight+body.scrollHeight-body.clientHeight;
  const showAbove=below<naturalHeight&&above>below;
  const usableHeight=showAbove?above:below;
  const height=Math.min(naturalHeight,bottom-top,Math.max(Math.min(140,bottom-top),usableHeight));
  const y=Math.max(top,Math.min(bottom-height,showAbove?anchor.top-8-height:anchor.bottom+8));
  target.style.maxHeight=height+'px';
  target.style.left=left+'px';
  target.style.top=y+'px';
  target.style.transformOrigin=`${anchor.left+anchor.width/2-left}px ${anchor.top+anchor.height/2-y}px`;
 },[]);
 useLayoutEffect(()=>{
  if(open)place();
 },[open,place,children]);
 useEffect(()=>{
  if(!open)return;
  const viewport=window.visualViewport;
  const observer=new ResizeObserver(place);
  observer.observe(trigger.current!.parentElement!);
  viewport?.addEventListener('resize',place);
  viewport?.addEventListener('scroll',place);
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place);
  return ()=>{
   observer.disconnect();
   viewport?.removeEventListener('resize',place);
   viewport?.removeEventListener('scroll',place);
   window.removeEventListener('resize',place);
   window.removeEventListener('scroll',place);
  };
 },[open,place]);
 const reducedMotion=()=>motionPreference().matches;
 const collapsed={transform:'scale(.32)',opacity:0};
 function show(){
  const dialog=modal.current,target=panel.current;
  if(!dialog||!target||dialog.open)return;
  dialog.showModal();
  setOpen(true);
  place();
  target.focus({preventScroll:true});
  if(!reducedMotion())animation.current=target.animate([collapsed,{transform:'none',opacity:1}],{
   duration:260,easing:'cubic-bezier(.22,.78,.24,1.05)',
  });
 }
 function dismiss(){
  const dialog=modal.current,target=panel.current;
  if(!dialog?.open||!target||dialog.dataset.closing)return;
  if(reducedMotion()){dialog.close();return;}
  const {transform,opacity}=getComputedStyle(target);
  animation.current?.cancel();
  dialog.dataset.closing='true';
  const exit=target.animate([{transform,opacity},collapsed],{
   duration:180,easing:'cubic-bezier(.4,0,.74,.36)',fill:'forwards',
  });
  animation.current=exit;
  void exit.finished.then(()=>{
   dialog.close();
   exit.cancel();
  },()=>{});
 }
 return <>
  <button ref={trigger} type="button" className="module-filter-trigger" aria-label={label} title={label}
   aria-haspopup="dialog" aria-expanded={open} aria-controls={id} aria-description={active?'已调整筛选或显示设置':undefined} onClick={show}>
   <Funnel size={18} aria-hidden="true"/>
   {active&&<span className="module-filter-active" aria-hidden="true"/>}
  </button>
  <dialog ref={modal} id={id} className="module-filter-modal" aria-labelledby={id+'-title'}
   onCancel={event=>{event.preventDefault();dismiss();}}
   onClick={event=>{if(event.target===event.currentTarget)dismiss();}}
   onClose={event=>{delete event.currentTarget.dataset.closing;setOpen(false);trigger.current?.focus({preventScroll:true});}}>
   <div ref={panel} className="module-filter-panel" tabIndex={-1}>
    <header><h2 id={id+'-title'}>{label}</h2><button type="button" className="module-filter-action" onClick={dismiss}><LabelI18n text={"完成"}/></button></header>
    <div ref={fields} className="module-filter-fields">{children}</div>
   </div>
  </dialog>
 </>;
}

import {motionPreference} from "./site-motion";
