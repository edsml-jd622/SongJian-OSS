'use client';
import {useEffect,useRef,type ReactNode} from 'react';

// Progressive enhancement: without JS/observer support all content stays visible.
export default function PhotographyReveal({children}:{children:ReactNode}) {
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const container=root.current;if(!container||!('IntersectionObserver' in window))return;
  const media=motionPreference();
  const nodes=Array.from(container.querySelectorAll<HTMLElement>('.cinema-section-heading,.cinema-gallery-heading,.cinema-series-card,.cinema-photo'));
  const animations=new Set<Animation>(),revealed=new WeakSet<HTMLElement>();
  const observer=new IntersectionObserver(entries=>{
   const entering=entries.filter(e=>e.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top||a.boundingClientRect.left-b.boundingClientRect.left);
   entering.forEach((entry,index)=>{
    const node=entry.target as HTMLElement;observer.unobserve(node);node.removeAttribute('data-reveal-pending');
    if(revealed.has(node))return;revealed.add(node);
    if(media.matches||!node.animate)return;
    const animation=node.animate([{opacity:0,transform:`translateY(${node.matches('.cinema-series-card,.cinema-photo')?30:20}px)`},{opacity:1,transform:'translateY(0)'}],{duration:600,delay:Math.min(index,2)*80,easing:'cubic-bezier(.22,.75,.25,1)',fill:'backwards'});
    animations.add(animation);void animation.finished.catch(()=>{}).finally(()=>animations.delete(animation));
   });
  },{threshold:0,rootMargin:'0px 0px 32px 0px'});
  for(const node of nodes){
   // Keep restored positions and anchors visible on hydration.
   if(node.getBoundingClientRect().top<innerHeight||media.matches){revealed.add(node);continue;}
   node.setAttribute('data-reveal-pending','');observer.observe(node);
  }
  const showAll=()=>{if(media.matches){observer.disconnect();nodes.forEach(n=>n.removeAttribute('data-reveal-pending'));animations.forEach(a=>a.cancel());}};
  const focus=(event:FocusEvent)=>{const node=(event.target as HTMLElement).closest<HTMLElement>('[data-reveal-pending]');if(node){revealed.add(node);node.removeAttribute('data-reveal-pending');observer.unobserve(node);}};
  media.addEventListener('change',showAll);container.addEventListener('focusin',focus);
  return()=>{observer.disconnect();nodes.forEach(n=>n.removeAttribute('data-reveal-pending'));animations.forEach(a=>a.cancel());media.removeEventListener('change',showAll);container.removeEventListener('focusin',focus);};
 },[]);
 return <div ref={root} className="cinema-reveal-root">{children}</div>;
}

import {motionPreference} from "./site-motion";
