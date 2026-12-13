'use client';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { TrainingMotion } from '@/lib/training-motion-3d';
export function TrainingLoopVideo({motion,thumbnail=false,paused=false,videoRef}:{motion:TrainingMotion;thumbnail?:boolean;paused?:boolean;videoRef?:RefObject<HTMLVideoElement|null>}){
 const internal=useRef<HTMLVideoElement>(null),ref=videoRef??internal;
 useEffect(()=>{
  const element=ref.current;if(!element)return;
  let visible=false;
  const update=()=>{if(visible&&!paused&&document.visibilityState==='visible'){element.muted=true;void element.play().catch(()=>{});}else element.pause();};
  const observer=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??false;update();},{threshold:0.1});
  observer.observe(element);document.addEventListener('visibilitychange',update);
  return()=>{observer.disconnect();document.removeEventListener('visibilitychange',update);element.pause();};
 },[ref,motion.base,motion.video,paused]);
 return <LocalizedControl as="video" ref={ref} className={thumbnail?'training-action-thumb training-model-thumb':undefined} autoPlay={!paused} muted playsInline loop preload="metadata" disablePictureInPicture poster={`${motion.base}/poster.webp`} src={`${motion.base}/${motion.video}`} aria-hidden={thumbnail||undefined} aria-label={thumbnail?undefined:`${motion.name}动作动画，目标肌肉区域标红`}/>;
}
export default function Training3DStudy({motion}:{motion:TrainingMotion}){
 const video=useRef<HTMLVideoElement>(null),[slow,setSlow]=useState(false),[paused,setPaused]=useState(false);
 return <div className="training-3d-study"><TrainingLoopVideo motion={motion} videoRef={video} paused={paused}/><div className="training-inline"><button type="button" onClick={()=>setPaused(!paused)}>{<UiText text={paused?'播放':'暂停'}/>}</button><button type="button" aria-pressed={slow} onClick={()=>{const value=!slow;setSlow(value);if(video.current)video.current.playbackRate=value?0.5:1;}}><UiText text="慢速播放"/></button><a href={`${motion.base}/${motion.video}`} target="_blank" rel="noreferrer"><UiText text="单独打开视频"/></a></div><p className="training-muscle-legend"><i/><UiText text="主要目标："/>{motion.muscles}</p></div>;
}
