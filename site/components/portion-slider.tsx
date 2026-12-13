'use client';
import {useEffect,useRef,useState} from 'react';
import {rulerSteps,tickValue} from '@/lib/portion-ruler';
import {Minus,Plus,ChevronDown} from 'lucide-react';
import {useLanguage} from './language';
import {foodUnitFactor,portionUnits,displayFoodQuantity} from '@/lib/food-units';
import type {FoodDefinition} from '@/lib/meal-composition';

type Props={label?:string;onUnit:(u:string)=>void;manual?:(u:string)=>void;value:number;unit:string;food:FoodDefinition;onChange:(next:number)=>void};
const pitch=8;
const reduced=()=>motionPreference().matches;
const bound=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));

export default function PortionSlider({value:base,unit,food,onChange:commit,onUnit,label,manual}:Props){
 const en=useLanguage().language==='en';
 const units=portionUnits(food);
 const factor=manual?1:foodUnitFactor(food,unit)??1;
 const value=base/factor;
 const onChange=(next:number)=>commit(Number((next*factor).toPrecision(14)));
 const shown=manual?food.basis.unit:unit;
 const number=value?displayFoodQuantity(value):'';
 const [typed,setTyped]=useState<string|null>(null);
 const hold=useRef({timer:0,repeated:false});
 function cancelHold(){window.clearTimeout(hold.current.timer)}
 useEffect(()=>{
  window.addEventListener('blur',cancelHold);
  return ()=>{cancelHold();window.removeEventListener('blur',cancelHold)};
 },[]);
 function adjust(direction:number){
  stop();
  const next=bound(Number(((state.current.sent||0)+direction*step).toFixed(10)),Math.min(limit,step),limit);
  state.current.sent=next;
  notify.current(next);
 }
 function button(dir:number){
  const disabled=dir>0?value>=limit:value<=Math.min(step,limit);
  return <button className="scale-step" type="button" disabled={disabled} aria-label={dir>0?(en?'Increase':'增加食用量'):(en?'Decrease':'减少食用量')}
   onPointerDown={e=>{
    if(e.button!==0||!e.isPrimary)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    cancelHold();hold.current.repeated=false;state.current.sent=value;
    const repeat=()=>{hold.current.repeated=true;adjust(dir);
     if(state.current.sent>step&&state.current.sent<limit)hold.current.timer=window.setTimeout(repeat,90)};
    hold.current.timer=window.setTimeout(repeat,390);
   }}
   onPointerCancel={cancelHold} onLostPointerCapture={cancelHold} onPointerUp={cancelHold}
   onContextMenu={e=>e.preventDefault()}
   onClick={e=>{if(!hold.current.repeated||!e.detail){state.current.sent=value;adjust(dir)}hold.current.repeated=false}}>
   {dir>0?<Plus size={20}/>:<Minus size={20}/>}
  </button>
 }
 const [steps]=useState(()=>rulerSteps(food.name,shown,value));
 const [mode,setMode]=useState(1);
 const step=Math.min(steps[mode],100000/factor);
 const limit=Math.min(100000,100000/factor);
 const maxTick=Math.max(1,Math.floor(limit/step+1e-8));
 const [moving,setMoving]=useState<number|null>(null);
 const pos=moving??(value||0)/step;
 const first=Math.floor(pos)-55;
 const pin=useRef<HTMLDivElement>(null);
 const stride=step>=10?20:10;
 const state=useRef({id:-1,frame:0,x:0,start:0,prev:0,time:0,v:0,sent:0,dragged:false});
 const notify=useRef(onChange);
 notify.current=onChange;
 function stop(){
  const s=state.current;
  cancelAnimationFrame(s.frame);s.frame=0;s.id=-1;setMoving(null);
 }
 useEffect(()=>{
  const s=state.current;
  const outside=(e:Event)=>{if(s.frame&&e.target!==rail.current)stop()};
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('keydown',outside,true);
  return ()=>{cancelAnimationFrame(s.frame);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',outside,true)};
 },[]);
 const rail=useRef<HTMLDivElement>(null);
 function move(tick:number){
  const t=bound(tick,1,maxTick);
  const q=tickValue(Math.round(t),step);
  setMoving(reduced()?Math.round(t):t+2.5*Math.tanh((tick-t)/4));
  if(q!==state.current.sent){
   if(Math.round(t)%5===0&&!reduced()&&pin.current&&!pin.current.getAnimations().length){
    pin.current.animate([{scale:'1 1'},{scale:'1.18 1.12'},{scale:'1 1'}],{duration:145});
   }
   state.current.sent=q;
   notify.current(q);
  }
 }
 function finish(e:React.PointerEvent<HTMLDivElement>){
  const s=state.current;
  if(s.id!==e.pointerId)return;
  s.id=-1;
  if(!s.dragged){
   const box=e.currentTarget.getBoundingClientRect();
   const delta=Math.round((e.clientX-box.left-box.width/2)/pitch);
   if(delta)move(s.start+delta);
   stop();return;
  }
  const speed=reduced()||e.timeStamp-s.time>80||Math.abs(s.v)<0.025?0:bound(s.v,-0.42,0.42);
  const from=bound(s.start+(s.x-s.prev)/pitch,-2,maxTick+3);
  const target=bound(Math.round(from+(from<1||from>maxTick?0:speed*160)),1,maxTick);
  if(reduced()){move(target);stop();return}
  const start=performance.now();
  const duration=speed?560:165;
  const glide=(now:number)=>{
   const t=bound((now-start)/duration,0,1);
   move(target+(from-target)*Math.pow(1-t,3.5));
   if(t<1)s.frame=requestAnimationFrame(glide);
   else stop();
  };
  s.frame=requestAnimationFrame(glide);
 }
 return <div className="portion-ruler">
  <div className="scale-caption">{en?'Portion':'食用量'}</div>
  <div className="scale-line">
   {button(-1)}
   <div className="scale-display">
    <input type="number" inputMode="decimal" aria-label={label??(en?'Portion quantity':'食用数量')} min="0" max={limit} step="any"
     style={{width:Math.max(1.3,(typed??number).length+.15)+'ch'}} value={typed??number}
     onFocus={e=>e.currentTarget.select()} onBlur={()=>setTyped(null)}
     onChange={e=>{setTyped(e.target.value);onChange(Number(e.target.value))}}
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}}/>
    {manual?<input className="scale-manual" aria-label={en?'Unit':'计量单位'} maxLength={20} required value={shown} onChange={e=>manual(e.target.value)}/>:
    <span className="scale-unit"><span>{shown==='l'?'L':shown}</span>
     {units.length>1&&<><ChevronDown size={16}/><select aria-label={en?'Portion unit':'食用单位'} value={unit} onChange={e=>onUnit(e.target.value)}>
      {units.map(u=><option key={u} value={u}>{u==='l'?'L':u}</option>)}
     </select></>}
    </span>}
   </div>
   {button(1)}
  </div>
  <div className="ruler-window" ref={rail} role="slider" tabIndex={0} aria-label={en?"Adjust portion":"拖动调整食用数量"}
   aria-valuemin={0} aria-valuemax={limit} aria-valuenow={value||0} aria-valuetext={(value||0)+' '+shown}
   onKeyDown={e=>{
    const delta=({ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,PageUp:10,PageDown:-10} as Record<string,number>)[e.key];
    if(!delta&&e.key!=='Home'&&e.key!=='End')return;
    e.preventDefault();stop();
    onChange(e.key==='Home'?step:e.key==='End'?tickValue(maxTick,step):bound(Number((value+delta*step).toFixed(5)),step,limit));
   }}
   onPointerDown={e=>{
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();stop();
    e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);
    Object.assign(state.current,{id:e.pointerId,x:e.clientX,prev:e.clientX,start:value/step,time:e.timeStamp,v:0,sent:value,dragged:false});
   }}
   onPointerMove={e=>{
    const s=state.current;if(s.id!==e.pointerId)return;
    if(!s.dragged&&Math.abs(e.clientX-s.x)<3)return;
    s.dragged=true;
    const dt=Math.max(1,e.timeStamp-s.time);
    s.v=(dt>80?0:s.v*.45)+.55*(s.prev-e.clientX)/pitch/dt;
    s.time=e.timeStamp;s.prev=e.clientX;
    move(s.start+(s.x-e.clientX)/pitch);
   }}
   onPointerUp={finish}
   onPointerCancel={stop} onLostPointerCapture={e=>{if(e.pointerId===state.current.id)stop()}}
   onBlur={stop}>
   <div className="ruler-strip" aria-hidden="true" style={{transform:'translateX('+((Math.floor(pos)-pos)*pitch)+'px)'}}>
   {Array.from({length:111},(_,j)=>{
    const k=first+j;
    if(k<0||k>maxTick)return null;
    return <i key={k} className={k%stride===0?'major':k%5===0?'middle':''} style={{left:(j-55)*pitch}}>
     {k%stride===0&&<span>{tickValue(k,step)}</span>}
    </i>
   })}
   </div><div ref={pin} className="ruler-pin" aria-hidden="true"/>
  </div>
  <div className="ruler-modes" role="group" aria-label={en?"Step size":"每格用量"}>{steps.map((n,i)=>
   <button key={n} type="button" aria-pressed={mode===i} onClick={()=>{stop();setMode(i)}}>
    {(en?['Fine','Standard','Fast']:['精细','标准','快速'])[i]}<small>{n} {shown==='l'?'L':shown}</small>
   </button>)}</div>
 </div>
}

import {motionPreference} from "./site-motion";
