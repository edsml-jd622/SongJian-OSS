'use client';
import { UiText, LocalizedControl, useLanguage } from '@/components/language';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Pause, Play } from 'lucide-react';
import PhotographyImage from './photography-image';
import type { PublicPhoto } from '@/lib/photo';
import {observeVideoPlayback} from '@/lib/video-playback';

// Keep the old frame below the new player until its first presented frame fades in.
function VideoLayer({src,active,shouldPlay,shown,loop,onFrame,onPlaying,onBlocked,onSlow,onEnded,onError}:{src:string;active:boolean;shouldPlay:boolean;shown:boolean;loop:boolean;onFrame:()=>void;onPlaying:(playing:boolean)=>void;onBlocked:()=>void;onSlow:()=>void;onEnded:()=>void;onError:()=>void}) {
 const player=useRef<HTMLVideoElement>(null);
 const callbacks=useRef({onFrame,onPlaying,onBlocked,onSlow});callbacks.current={onFrame,onPlaying,onBlocked,onSlow};
 useEffect(()=>{
  const node=player.current;if(!node)return;
  if(!active||!shouldPlay){node.pause();return;}
  let disposed=false;
  const stop=observeVideoPlayback(node,{onFrame:()=>callbacks.current.onFrame(),onPlaying:v=>callbacks.current.onPlaying(v),onSlow:()=>callbacks.current.onSlow()});
  node.muted=true;
  void node.play().catch(()=>{if(!disposed){callbacks.current.onPlaying(false);callbacks.current.onBlocked();}});
  return()=>{disposed=true;stop();node.pause();};
 },[active,shouldPlay]);
 return <video ref={player} src={src} muted loop={loop} playsInline preload={active&&shouldPlay?'auto':'none'} data-video-active={active?'true':'false'} aria-hidden="true" className={shown?'is-presented':''} style={{zIndex:active?2:1}} onPause={()=>{if(active)callbacks.current.onPlaying(false);}} onEnded={active?onEnded:undefined} onError={onError}/>;
}
export default function PhotographyHero({title,subtitle,intro,cover,video,videos,target,series=false}:{title:string;subtitle:string;intro:string;cover:PublicPhoto|null;video:string|null;videos?:string[];target:string;series?:boolean}) {
 const { language } = useLanguage();
 const englishTitle = language === 'en' && subtitle.trim().length > 0;
 const heading = englishTitle ? subtitle : title, kicker = englishTitle ? title : subtitle || 'PHOTOGRAPHY';
 const playlist=videos??(video?[video]:[]),[position,setPosition]=useState(0),[errors,setErrors]=useState<string[]>([]);
 const available=playlist.filter(v=>!errors.includes(v)),base=available[position%Math.max(1,available.length)]??null;
 const [preferLite,setPreferLite]=useState(true),[status,setStatus]=useState<'slow'|'blocked'|null>(null);
 const source=base?(base+(preferLite?'?quality=lite':'')):null;
 const [displayed,setDisplayed]=useState<string|null>(null),[underlay,setUnderlay]=useState<string|null>(null);
 const [enabled,setEnabled]=useState(false),[playing,setPlaying]=useState(false),[manual,setManual]=useState(false),[visible,setVisible]=useState(true),[reduced,setReduced]=useState(true),[saveData,setSaveData]=useState(false),[inView,setInView]=useState(true);
 const section=useRef<HTMLElement>(null),fadeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [posterFailure,setPosterFailure]=useState<string|null>(null);
 const first=playlist[0]??null,poster=first&&posterFailure!==first?first+'/poster':cover?.url;
 useEffect(()=>{
  const media=motionPreference(),change=()=>setReduced(media.matches),visibility=()=>setVisible(!document.hidden);
  change();visibility();const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;setSaveData(!!connection?.saveData);setPreferLite(matchMedia('(max-width: 700px)').matches||!!connection?.saveData||['slow-2g','2g','3g'].includes(connection?.effectiveType??''));
  media.addEventListener('change',change);document.addEventListener('visibilitychange',visibility);
  const observer='IntersectionObserver' in window?new IntersectionObserver(([entry])=>setInView(entry.isIntersecting),{threshold:.05}):null;if(section.current)observer?.observe(section.current);
  return()=>{observer?.disconnect();media.removeEventListener('change',change);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 useEffect(()=>{if(!manual)setEnabled(!reduced&&!saveData&&!!source);},[reduced,saveData,source,manual]);
 useEffect(()=>()=>{if(fadeTimer.current)clearTimeout(fadeTimer.current);},[]);
 const shouldPlay=enabled&&visible&&inView&&(!reduced||manual);
 const layers=Array.from(new Set([underlay,displayed,source].filter((s):s is string=>!!s)));
 function slow(){if(!preferLite){setPreferLite(true);return;}setPlaying(false);setEnabled(false);setStatus('slow');}
 function failed(src:string){if(src!==source)return;if(!preferLite){setPreferLite(true);return;}if(base)setErrors(e=>e.includes(base)?e:[...e,base]);setPlaying(false);setPosition(0);setStatus('slow');}
 function toggle(){if(enabled){setManual(true);setEnabled(false);setStatus(null);return;}setManual(true);setStatus(null);setErrors([]);setEnabled(true);const node=section.current?.querySelector<HTMLVideoElement>('video[data-video-active="true"]');if(node)void node.play().catch(()=>{setEnabled(false);setStatus('blocked');});}
 function present(src:string){
  if(src!==source||displayed===src)return;
  if(fadeTimer.current)clearTimeout(fadeTimer.current);
  setStatus(null);setUnderlay(displayed);setDisplayed(src);fadeTimer.current=setTimeout(()=>setUnderlay(null),700);
 }
 return <LocalizedControl as="section" ref={section} className={'cinema-hero '+(series?'cinema-series-hero':'')} aria-label={series?'系列介绍':'摄影主页开场'}>
  <div className="cinema-hero-media">{poster&&(first&&posterFailure!==first?<picture key={poster}>{first&&posterFailure!==first&&<source media="(max-width: 700px)" srcSet={poster+'?quality=lite'}/>}<img src={poster} alt={cover?.title??''} fetchPriority="high" loading="eager" onError={()=>{if(first&&posterFailure!==first)setPosterFailure(first);}}/></picture>:<PhotographyImage key={poster} src={poster} sizes="100vw" alt={cover?.title??''} fetchPriority="high" loading="eager"/>)}
   {layers.map(src=><VideoLayer key={src} src={src} active={src===source} loop={available.length===1} shouldPlay={shouldPlay} shown={src===displayed||src===underlay} onFrame={()=>present(src)} onPlaying={setPlaying} onBlocked={()=>{setEnabled(false);setStatus('blocked');}} onSlow={slow} onEnded={()=>{setPlaying(false);setPosition(i=>(i+1)%available.length);}} onError={()=>failed(src)}/>)}
  </div>
  <div className="cinema-hero-shade"/><div className="cinema-hero-copy"><p className="cinema-kicker">{kicker}</p><h1>{heading}</h1>{intro&&<p className="cinema-intro">{intro}</p>}<a className="cinema-link-button" href={'#'+target}>{<UiText text={series?'浏览全部照片':'进入系列作品'}/>}<ArrowDown size={16}/></a></div>
  {(source||playlist.length>0)&&<LocalizedControl as="button" className="cinema-play" onClick={toggle} aria-label={enabled?(playing?'暂停背景视频':'暂停视频加载'):status==='slow'?'重试播放视频':'播放背景视频'}>{enabled?<Pause size={18}/>:<Play size={18}/>}</LocalizedControl>}
  {status&&<span className="cinema-video-status" role="status">{<UiText text={status==='slow'?'网络较慢，点击重试':'点击播放视频'}/>}</span>}
  <LocalizedControl as="a" href={'#'+target} className="cinema-scroll" aria-label="向下浏览"><ArrowDown size={18}/></LocalizedControl>
 </LocalizedControl>;
}

import {motionPreference} from "./site-motion";
