'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useState } from 'react';

export default function BenchPressStudy() {
 const[frame,setFrame]=useState(0),[playing,setPlaying]=useState(false),[highlight,setHighlight]=useState(true),[slow,setSlow]=useState(false);
 useEffect(()=>{for(let i=1;i<=48;i++){const image=new Image();image.src=`/training/bench-press-study/frame-${String(i).padStart(2,'0')}${highlight?'':'-plain'}.svg`;}},[highlight]);
 useEffect(()=>{if(!playing)return;const t=setInterval(()=>{if(document.visibilityState==='visible')setFrame(f=>(f+1)%48);},slow?180:100);return()=>clearInterval(t);},[playing,slow]);
 return <div className="training-motion-study"><LocalizedControl as="img" className="training-motion-image" src={`/training/bench-press-study/frame-${String(frame+1).padStart(2,'0')}${highlight?'':'-plain'}.svg`} alt={`哑铃卧推连续示意，第 ${frame+1} 帧${highlight?'，胸大肌标红':''}`}/><div className="training-motion-controls"><button type="button" onClick={()=>setPlaying(!playing)}>{<UiText text={playing?'暂停动画':'播放动画'}/>}</button><button type="button" aria-pressed={slow} onClick={()=>setSlow(!slow)}><UiText text="慢速"/></button><button type="button" aria-pressed={highlight} onClick={()=>setHighlight(!highlight)}><UiText text="肌肉高亮"/></button><label><UiText text="动作进度"/><LocalizedControl as="input" aria-label="卧推动作进度" type="range" min={1} max={48} value={frame+1} onChange={e=>{setPlaying(false);setFrame(Number(e.target.value)-1);}}/></label></div><p className="training-muscle-legend"><i/><UiText text="主要目标：胸大肌"/></p><small><UiText text="48 帧矢量试验 · 红色表示目标部位，不代表实际发力强度。"/><a href="/training/bench-press-study/README.md" target="_blank" rel="noreferrer"><UiText text="改绘说明与许可"/></a></small></div>;
}
