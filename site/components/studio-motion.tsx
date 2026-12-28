'use client';
import {useEffect,useLayoutEffect,useRef,type ComponentProps} from 'react';
import {motionPreference} from './site-motion';

const ease='cubic-bezier(.2,.78,.24,1)';
const active=new Set<Animation>();
function play(el:Element,frames:Keyframe[],duration=280){
 if(motionPreference().matches||!el.animate)return;
 const a=el.animate(frames,{duration,easing:ease});
 active.add(a);
 a.finished.then(()=>active.delete(a),()=>active.delete(a));
 return a;
}

// Keep formatted values and accessible progress accurate even if interrupted.
export function Count({text}:{text:string}){
 const ref=useRef<HTMLElement>(null),before=useRef(text);
 useLayoutEffect(()=>{
  const node=ref.current,old=before.current;
  before.current=text;
  if(!node||old===text||motionPreference().matches)return;
  const parse=(s:string)=>s.match(/^([^0-9]*)([0-9][0-9,]*(?:\.\d+)?)([^0-9]*)$/);
  const a=parse(old),b=parse(text);
  if(!a||!b||a[1]!==b[1]||a[3]!==b[3])return;
  const x=Number(a[2].replaceAll(',','')),y=Number(b[2].replaceAll(',',''));
  const precision=b[2].split('.')[1]?.length??0;
  const format=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:precision,maximumFractionDigits:precision});
  const start=performance.now(),pref=motionPreference();
  let frame=0;
  function tick(t:number){
   const f=Math.min(1,Math.max(0,(t-start)/320));
   if(f>=1||pref.matches){node!.textContent=text;return}
   node!.textContent=b![1]+format.format(y+(x-y)*(1-f)**3)+b![3];
   frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(frame);
 },[text]);
 return <bdi ref={ref} className="sj-count">{text}</bdi>
}
export function Fill({value,max,...props}:ComponentProps<'progress'>&{value:number;max:number}){
 const ref=useRef<HTMLProgressElement>(null);
 useLayoutEffect(()=>{
  const el=ref.current;if(!el||max<=0)return;
  const target=Math.min(max,Math.max(0,value)),x=el.value;
  const start=performance.now(),pref=motionPreference();let frame=0;
  function tick(t:number){
   const f=Math.min(1,Math.max(0,(t-start)/340));
   el!.value=pref.matches||f===1?target:target+(x-target)*(1-f)**3;
   if(!pref.matches&&f<1&&target!==x)frame=requestAnimationFrame(tick);
  }
  tick(start);return ()=>cancelAnimationFrame(frame);
 },[value,max]);
 return <progress {...props} ref={ref} max={max} aria-valuenow={value}/>
}

export function turnCard(button:HTMLButtonElement,next:()=>void){
 const card=button.closest('.media-recall')?.querySelector('.media-recall-card');
 if(!card||motionPreference().matches)return next();
 if(card.hasAttribute('data-turning'))return;
 card.setAttribute('data-turning','');
 const a=play(card,[{transform:'perspective(950px) rotateY(0)'},{transform:'perspective(950px) rotateY(85deg)',opacity:.36}],145);
 const done=()=>{card.removeAttribute('data-turning');if(card.isConnected)next()};
 if(a)a.finished.then(done,done);else done();
}

const modals='dialog:is(.food-sheet,.finance-dialog,.organizer-dialog,.media-editor,.travel-dialog,.module-filter-modal,.cinema-viewer,.possessions-dialog)';
const pages='.journal[data-writing=true] .journal-page,.possessions[data-detail=true] .possession-detail';
const source='.media-card,.media-recall-card,.food-library-card,.journal-entries button,.possession-row,.cinema-photo,.finance-row-open,.pet-card,.diary-empty-meal,.diary-meal-heading,.schedule-items li';
const origin=new WeakMap<Element,HTMLElement>();
const closing=new WeakSet<Element>();
function path(from:DOMRect,to:DOMRect){
 const dx=from.left+from.width/2-to.left-to.width/2;
 const dy=from.top+from.height/2-to.top-to.height/2;
 return 'translate('+dx+'px,'+dy+'px) scale('+Math.min(1,from.width/to.width)+','+Math.min(1,from.height/to.height)+')'
}
function fly(target:HTMLElement,from:HTMLElement,reverse=false){
 const r=from.getBoundingClientRect(),end=target.getBoundingClientRect();
 if(!r.width||!r.height||!end.width||!end.height||r.bottom<0||r.top>innerHeight)return;
 const frames=[{transform:path(r,end),opacity:.38,borderRadius:'22px',transformOrigin:'center'},{opacity:1,transform:'none',transformOrigin:'center'}];
 return play(target,reverse?frames.reverse():frames,reverse?210:360)
}
export function exitCard(el:HTMLDialogElement|null,finish:()=>void){
 const card=el&&origin.get(el);
 if(!el||!card||!el.open||el.hasAttribute('data-dragged')||motionPreference().matches)return finish();
 if(closing.has(el))return;
 const art=el.querySelector<HTMLElement>('.media-preview-summary .media-cover,.cinema-viewer-image');
 const thumb=card.querySelector<HTMLElement>('.media-cover,img');
 const a=art&&thumb?fly(art,thumb,true):fly(el,card,true);
 if(art&&thumb&&a)play(el,[{opacity:1},{opacity:.3}],210);
 if(!a)return finish();
 closing.add(el);
 const done=()=>{closing.delete(el);if(el.open&&el.isConnected)finish()};
 a.finished.then(done,done);
}

// Record only the clicked element, never a field value or a copy of a form.
export default function StudioMotion(){
 useEffect(()=>{
  const pref=motionPreference(),abort=new AbortController(),signal=abort.signal;
  let trigger:HTMLElement|null=null,stamp=0,scroll=0,detail:HTMLElement|null=null,opener:HTMLElement|null=null;
  const seen=new WeakSet<Element>();
  const nav='.meal-nav-capsule,.space-module-track';
  const indicators=new WeakMap<Element,{left:number;top:number;width:number}>();
  function track(root:Element){
   const current=root.querySelector<HTMLElement>('button[aria-current=page]');
   if(!current||!current.offsetWidth)return;
   const prev=indicators.get(root),left=current.offsetLeft,top=current.offsetTop,width=current.offsetWidth;
   indicators.set(root,{left,top,width});
   if(!prev||top!==prev.top||left===prev.left||pref.matches)return;
   const marker=document.createElement('i');
   marker.className='sj-glide';marker.setAttribute('aria-hidden','true');
   Object.assign(marker.style,{top:top+current.offsetHeight-4+'px',left:left+'px',width:width+'px'});
   root.appendChild(marker);
   const a=play(marker,[{transform:'translateX('+(prev.left-left)+'px) scaleX('+prev.width/width+')',opacity:.5},{opacity:1,offset:.62},{transform:'none',opacity:0}],280);
   if(a)a.finished.then(()=>marker.remove(),()=>marker.remove());else marker.remove();
  }
  document.querySelectorAll(nav).forEach(track);
  document.addEventListener('click',e=>{
   if(!(e.target instanceof Element))return;
   const item=e.target.closest<HTMLElement>(source);
   if(item&&!item.closest('dialog')){
    trigger=item;stamp=performance.now();
    if(item.matches('.journal-entries button,.possession-row'))scroll=window.scrollY;
   }else if(!e.target.closest('dialog'))trigger=null;
  },{capture:true,signal});
  function enter(el:HTMLElement){
   if(seen.has(el))return;
   seen.add(el);
   const dialog=el instanceof HTMLDialogElement;
   const card=performance.now()-stamp<2000?trigger:null;
   trigger=null;
   if(!dialog){detail=el;opener=card}
   if(pref.matches)return;
   const panel=el.querySelector<HTMLElement>(':scope > .module-filter-panel')||el;
   if(panel!==el)return; // Filters already have a position-aware entrance.
   if(dialog)el.getAnimations().filter(a=>a.constructor.name==='CSSAnimation').forEach(a=>a.cancel());
   if(card){
    origin.set(el,card);
    const thumb=card.querySelector<HTMLElement>('.media-cover,.possession-cover,img');
    const art=el.querySelector<HTMLElement>('.media-preview-summary .media-cover,.possession-cover,.cinema-viewer-image');
    if(thumb&&art&&thumb.offsetWidth&&art.offsetWidth){
     fly(art,thumb);
     play(el,[{opacity:.4},{opacity:1}],235);
     const copy=el.querySelector('.media-preview-info,.possession-detail-group,.cinema-viewer-caption');
     if(copy)play(copy,[{opacity:0,translate:'0 9px'},{opacity:0,offset:.28},{opacity:1,translate:'none'}],335);
     return;
    }
    if(fly(el,card))return;
   }
   play(el,[{opacity:.15,transform:dialog?'translateY(42px) scale(.975)':'translateX(32px)'},{opacity:1,transform:'none'}],300);
  }
  function refresh(){
   document.querySelectorAll<HTMLElement>(modals+'[open]').forEach(enter);
   const next=document.querySelector<HTMLElement>(pages);
   if(detail&&next!==detail){
    if(opener?.isConnected&&opener.offsetWidth&&innerWidth<=720){
     window.scrollTo({top:scroll,behavior:'instant'});
     opener.focus({preventScroll:true});
     play(opener,[{scale:'.975'},{scale:'1'}],180);
    }
    if(detail.isConnected)seen.delete(detail);
    opener=null;detail=null;
   }
   if(next)enter(next);
  }
  const observer=new MutationObserver(records=>{
   let changed=false;
   for(const r of records){
    if(r.type==='attributes'&&r.attributeName==='aria-current'){
     const parent=(r.target as Element).closest(nav);if(parent)track(parent);
    }else if(r.type==='attributes'){
     if(r.attributeName==='open'&&!(r.target as Element).hasAttribute('open'))seen.delete(r.target as Element);
     changed=true
    }else for(const n of [...r.addedNodes,...r.removedNodes]){
     if(!(n instanceof HTMLElement)||n.classList.contains('sj-glide'))continue;
     if(n.matches('dialog,.journal,.possession-detail,.journal-page')||n.querySelector('dialog,.possession-detail,.journal-page'))changed=true;
     if(n.isConnected){if(n.matches(nav))track(n);n.querySelectorAll(nav).forEach(track)}
    }
   }
   if(changed)refresh()
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','data-writing','data-detail','aria-current']});
  refresh();
  const stopFlow=flowMotion();
  const stopGesture=gestures(signal,()=>scroll);
  const stop=()=>{if(pref.matches){active.forEach(a=>a.cancel());stopGesture()}};
  pref.addEventListener('change',stop);
  return ()=>{abort.abort();stopFlow();observer.disconnect();stopGesture();pref.removeEventListener('change',stop);active.forEach(a=>a.cancel())}
 },[]);
 return null
}

function gestures(signal:AbortSignal,scroll:()=>number){
 const pref=motionPreference();
 let drag:null|{id:number;x:number;y:number;at:number;prev:number;v:number;offset:number;started:boolean;
  el:HTMLElement;dialog:HTMLDialogElement|null;under:HTMLElement|null;back:HTMLButtonElement|null;recall:boolean}=null;
 const opts={signal,capture:true};
 const reset=()=>{
  if(!drag)return;
  const {el,under,dialog}=drag;
  el.style.removeProperty('translate');el.removeAttribute('data-sliding');
  dialog?.removeAttribute('data-dragged');
  if(under){under.removeAttribute('data-under');under.inert=false;under.style.removeProperty('--sj-x');under.style.removeProperty('--sj-y')}
  document.documentElement.style.removeProperty('--sj-depth');
  drag=null;
 };
 document.addEventListener('pointerdown',e=>{
  if(!e.isPrimary){reset();return}
  if(drag||pref.matches||e.button!==0||!(e.target instanceof Element)||e.target.closest('button,a,input,textarea,select,summary,[contenteditable],video,[role=slider]'))return;
  const head=e.target.closest('header'),modal=head?.closest<HTMLDialogElement>(modals)??null;
  const recall=e.target.closest<HTMLElement>('.media-recall-card');
  const el=modal?.querySelector<HTMLElement>(':scope > .module-filter-panel')||modal||recall||e.target.closest<HTMLElement>(pages);
  if(!el||modal?.matches('.cinema-viewer')||(!modal&&(innerWidth>720||e.clientX<25||document.querySelector('dialog[open]'))))return;
  if(!modal&&!recall&&e.clientX>Math.max(104,innerWidth*.35)&&!e.target.closest('.journal-writing-nav,.possession-detail-toolbar'))return;
  const under=modal||recall?null:el.parentElement?.querySelector<HTMLElement>('.journal-library,.possessions-list')??null;
  const back=el.querySelector<HTMLButtonElement>('.possession-back,.journal-return');
  if(!modal&&!recall&&(!under||under.offsetWidth||!back||back.disabled))return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,prev:0,v:0,offset:0,started:false,el,under,dialog:modal,back,recall:!!recall}
 },opts);
 document.addEventListener('pointermove',e=>{
  const d=drag;if(!d||d.id!==e.pointerId)return;
  if(!d.el.isConnected||pref.matches||(d.dialog&&!d.dialog.open)){reset();return}
  const dx=e.clientX-d.x,dy=e.clientY-d.y,delta=d.dialog?dy:dx;
  if(!d.started){
   if(Math.hypot(dx,dy)<8)return;
   if((!d.recall&&delta<=0)||Math.abs(delta)<Math.abs(d.dialog?dx:dy)*1.25){reset();return}
   d.started=true;d.el.setPointerCapture?.(d.id);
   d.el.dataset.sliding='';d.dialog?.setAttribute('data-dragged','');
   if(d.under){d.under.inert=true;d.under.dataset.under='';d.under.style.setProperty('--sj-y',(window.scrollY-scroll())+'px')}
  }
  d.v=(delta-d.prev)/Math.max(1,e.timeStamp-d.at);d.prev=delta;d.at=e.timeStamp;
  d.offset=d.recall?delta*.38:Math.max(0,delta);
  d.el.style.translate=d.dialog?'0 '+d.offset+'px':d.offset+'px 0';
  d.under?.style.setProperty('--sj-x',Math.min(0,(d.offset-innerWidth)*.3)+'px');
  if(d.dialog)document.documentElement.style.setProperty('--sj-depth',String(.96+.04*Math.min(1,d.offset/Math.max(1,d.el.offsetHeight))));
 },opts);
 document.addEventListener('pointerup',e=>{
  const d=drag;if(!d||d.id!==e.pointerId)return;
  if(!d.started){reset();return}
  const dist=Math.abs(d.offset),speed=e.timeStamp-d.at<95?d.v:0;
  const commit=dist>(d.dialog?Math.min(130,d.el.offsetHeight*.32):d.recall?30:innerWidth*.32)||(dist>20&&speed>.65);
  const {el,dialog,under}=d;
  const dest=commit?(dialog?innerHeight-el.getBoundingClientRect().top+d.offset:innerWidth):0;
  const done=()=>{
   if(drag!==d)return;
   if(commit&&el.isConnected){
    if(dialog?.open)dialog.dispatchEvent(new Event('cancel',{cancelable:true}));
    else if(d.recall)el.closest('.media-recall')?.querySelector<HTMLButtonElement>('.media-recall-actions .primary')?.click();
    else d.back?.click();
   }
   reset();
  };
  if(d.recall&&commit){done();return}
  if(under)play(under,[{translate:getComputedStyle(under).translate},{translate:(commit?0:-innerWidth*.3)+'px '+(window.scrollY-scroll())+'px'}],180);
  const a=play(el,[{translate:el.style.translate},{translate:dialog?'0 '+dest+'px':dest+'px 0'}],180);
  if(a)a.finished.then(done,reset);else done();
 },opts);
 document.addEventListener('pointercancel',reset,opts);
 window.addEventListener('blur',reset,{signal});
 return reset;
}


const lists='.diary-meals,.diary-foods,.finance-list,.schedule-items,.pet-event-list,.journal-entries,.media-list,.possessions-rows,.food-library-grid,.photo-album-grid,.travel-plan-list,.today-plan';
function flowMotion(){
 const positions=new WeakMap<Element,Map<Element,[number,number]>>();
 function update(list:Element){
  if(!list.isConnected)return;
  const next=new Map<Element,[number,number]>(),prev=positions.get(list);
  for(const row of Array.from(list.children)){
   if(row instanceof HTMLElement)next.set(row,[row.offsetLeft,row.offsetTop]);
  }
  positions.set(list,next);
  if(!prev||motionPreference().matches)return;
  for(const [row,[x,y]] of next){
   const last=prev.get(row);
   if(!last)play(row,[{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 0'}],230);
   else if(last[0]!==x||last[1]!==y)play(row,[{translate:(last[0]-x)+'px '+(last[1]-y)+'px'},{translate:'0 0'}],245);
  }
 }
 document.querySelectorAll(lists).forEach(update);
 const observer=new MutationObserver(records=>{
  const changed=new Set<Element>();
  for(const r of records){
   if(r.target instanceof Element&&r.target.matches(lists))changed.add(r.target);
   for(const n of r.addedNodes)if(n instanceof HTMLElement){
    if(n.matches(lists))changed.add(n);
    n.querySelectorAll(lists).forEach(el=>changed.add(el));
   }
  }
  changed.forEach(update)
 });
 observer.observe(document.body,{subtree:true,childList:true});
 return ()=>observer.disconnect();
}
