'use client';
import {exitCard} from './studio-motion';
import { UiText, LocalizedControl } from '@/components/language';
import { useEffect,useRef,useState } from 'react';
import { ChevronLeft,ChevronRight,Download,Expand,Minimize,Share2,X,ZoomIn,ZoomOut } from 'lucide-react';
import type { PublicPhoto } from '@/lib/photo';
import OriginalImage from './original-image';
import BlurImage from './photography-image';
import { photoSource, photoSources } from '@/lib/photography-media';
export default function PhotographyViewer({photos,index,onIndex,onClose}:{photos:PublicPhoto[];index:number;onIndex:(index:number)=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),shell=useRef<HTMLDivElement>(null),thumbs=useRef<HTMLDivElement>(null),touch=useRef<{x:number;y:number}|null>(null);
 const [zoom,setZoom]=useState(1),[full,setFull]=useState(false),[status,setStatus]=useState(''),[pan,setPan]=useState({x:0,y:0}),[preferOriginal,setPreferOriginal]=useState(false);
 const closing=useRef(false);
 const drag=useRef<{x:number;y:number;panX:number;panY:number}|null>(null),photo=photos[index];
 function move(direction:number){onIndex((index+direction+photos.length)%photos.length);}
 async function close(){
  if(closing.current)return;
  closing.current=true;
  // Finish leaving native fullscreen before removing its dialog on mobile WebKit.
  try{if(shell.current&&document.fullscreenElement===shell.current&&typeof document.exitFullscreen==='function')await document.exitFullscreen();}catch{}
  exitCard(dialog.current,()=>dialog.current?.close());
 }
 async function fullscreen(){
  try{if(document.fullscreenElement)await document.exitFullscreen();else if(shell.current?.requestFullscreen)await shell.current.requestFullscreen();else{setFull(value=>!value);setStatus('当前浏览器不支持系统全屏，已切换沉浸浏览。');}}catch{setFull(value=>!value);setStatus('系统全屏不可用，已切换沉浸浏览。');}
 }
 async function download(){
  setStatus('正在准备图片…');try{const response=await fetch(photo.url+'?quality=original');if(!response.ok)throw Error();const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=photo.title.replace(/[\\/:*?"<>|]/g,'_')+(blob.type==='image/png'?'.png':blob.type==='image/webp'?'.webp':'.jpg');link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('已下载可用图片。');}catch{setStatus('下载失败，请重试。');}
 }
 async function share(){const url=new URL(location.href);url.searchParams.set('photo',photo.id);history.replaceState(history.state,'',url);try{await navigator.clipboard.writeText(url.href);setStatus('作品链接已复制。');}catch{setStatus('无法复制，可复制地址栏链接分享。');}}
 useEffect(()=>{
  // Use the optimized display image on phones; original downloads remain available.
  const mobile=window.matchMedia('(max-width:700px), (pointer:coarse)'),change=()=>setPreferOriginal(!mobile.matches);
  change();mobile.addEventListener('change',change);return()=>mobile.removeEventListener('change',change);
 },[]);
 useEffect(()=>{const previous=document.activeElement instanceof HTMLElement?document.activeElement:null,viewerShell=shell.current,body=document.body,root=document.documentElement,y=window.scrollY,saved={position:body.style.position,top:body.style.top,width:body.style.width},overflow=root.style.overflow;body.style.position='fixed';body.style.top=-y+'px';body.style.width='100%';root.style.overflow='hidden';dialog.current?.showModal();return()=>{if(viewerShell&&document.fullscreenElement===viewerShell&&typeof document.exitFullscreen==='function')void document.exitFullscreen().catch(()=>{});Object.assign(body.style,saved);root.style.overflow=overflow;window.scrollTo(0,y);if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
 useEffect(()=>{setZoom(1);setPan({x:0,y:0});setStatus('');thumbs.current?.querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest',inline:'center'});const url=new URL(location.href);url.searchParams.set('photo',photo.id);history.replaceState(history.state,'',url);},[photo.id]);
 useEffect(()=>{const change=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',change);return()=>document.removeEventListener('fullscreenchange',change);},[]);
 useEffect(()=>{
  const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
  if(photos.length<2||document.hidden||!navigator.onLine||connection?.saveData||['slow-2g','2g','3g'].includes(connection?.effectiveType??''))return;
  // Only one adjacent display image, never an original or the entire series.
  const next=photos[(index+1)%photos.length],image=new Image();
  const timer=setTimeout(()=>{image.fetchPriority='low';image.sizes='100vw';image.srcset=photoSources(next.url)??'';image.src=photoSource(next.url,800);},350);
  return()=>{clearTimeout(timer);image.srcset='';image.src='';};
 },[index,photos]);
 if(!photo)return null;
 return <LocalizedControl as="dialog" ref={dialog} className="cinema-viewer" aria-label={'查看作品：'+photo.title} onClose={()=>{const url=new URL(location.href);url.searchParams.delete('photo');history.replaceState(history.state,'',url);onClose();}} onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target instanceof HTMLInputElement)return;
  if(e.key==='ArrowLeft'){e.preventDefault();move(-1);}else if(e.key==='ArrowRight'){e.preventDefault();move(1);}else if(e.key.toLowerCase()==='f'){e.preventDefault();void fullscreen();}else if(e.key.toLowerCase()==='d'){e.preventDefault();void download();}else if(e.key==='+'||e.key==='='){e.preventDefault();setZoom(z=>Math.min(4,z+.5));}else if(e.key==='-'){e.preventDefault();setZoom(z=>Math.max(1,z-.5));}else if(e.key==='0'){setZoom(1);setPan({x:0,y:0});}else if(e.key==='Escape'){e.preventDefault();close();}
 }}><div ref={shell} className={'cinema-viewer-shell '+(full?'is-immersive':'')}>
 <header className="cinema-viewer-toolbar"><span>{String(index+1).padStart(3,'0')} / {String(photos.length).padStart(3,'0')}</span><div><LocalizedControl as="button" aria-label="切换全屏 (F)" onClick={()=>void fullscreen()}>{full?<Minimize size={18}/>:<Expand size={18}/>}</LocalizedControl><LocalizedControl as="button" aria-label="复制作品链接" onClick={()=>void share()}><Share2 size={18}/></LocalizedControl><LocalizedControl as="button" aria-label="下载图片 (D)" onClick={()=>void download()}><Download size={18}/></LocalizedControl><LocalizedControl as="button" aria-label={zoom>1?'缩小图片':'放大图片'} onClick={()=>{setZoom(z=>z>1?1:2);setPan({x:0,y:0});}}>{zoom>1?<ZoomOut size={18}/>:<ZoomIn size={18}/>}</LocalizedControl><LocalizedControl as="button" aria-label="关闭图片 (Esc)" onClick={close}><X size={20}/></LocalizedControl></div></header>
 <div className="cinema-viewer-stage"><div className="cinema-viewer-ambient" aria-hidden="true" style={{backgroundImage:preferOriginal?`url("${photo.url}")`:undefined}}/><div className={'cinema-viewer-image '+(zoom>1?'is-zoomed':'')} onWheel={e=>{if(Math.abs(e.deltaY)<2)return;setZoom(z=>Math.max(1,Math.min(4,z+(e.deltaY<0?.25:-.25))));}} onPointerDown={e=>{if(zoom<=1)return;drag.current={x:e.clientX,y:e.clientY,panX:pan.x,panY:pan.y};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const start=drag.current;if(start)setPan({x:Math.max(-innerWidth,Math.min(innerWidth,start.panX+e.clientX-start.x)),y:Math.max(-innerHeight,Math.min(innerHeight,start.panY+e.clientY-start.y))});}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;touch.current=null;}} onClick={()=>{if(zoom===1)setZoom(2);}} onDoubleClick={()=>{setZoom(1);setPan({x:0,y:0});}} onTouchStart={e=>{if(zoom===1&&e.touches.length===1)touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}} onTouchEnd={e=>{const start=touch.current;touch.current=null;if(!start||zoom!==1)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy))move(dx>0?-1:1);}}><div style={{transform:`translate(${pan.x}px,${pan.y}px) scale(${zoom})`}}><OriginalImage key={photo.id} src={photo.url} alt={photo.title} preferOriginal={preferOriginal&&zoom>1} responsive/></div></div>
 {photos.length>1&&<><LocalizedControl as="button" className="cinema-viewer-prev" aria-label="上一张作品" onClick={()=>move(-1)}><ChevronLeft/></LocalizedControl><LocalizedControl as="button" className="cinema-viewer-next" aria-label="下一张作品" onClick={()=>move(1)}><ChevronRight/></LocalizedControl></>}</div>
 <div className="cinema-viewer-caption"><b>{photo.title}</b><span>{photo.date}</span><span role="status">{<UiText text={status}/>}</span></div>
 <LocalizedControl as="div" className="cinema-thumbnails" ref={thumbs} aria-label="作品缩略图">{photos.map((item,i)=><LocalizedControl as="button" key={item.id} aria-label={'跳到作品：'+item.title} aria-current={index===i?'true':undefined} onClick={()=>onIndex(i)}><BlurImage src={item.url} sizes="70px" alt="" loading="lazy"/></LocalizedControl>)}</LocalizedControl><p className="cinema-viewer-help"><UiText text="← → 切换 · 点击 / 滚轮缩放 · 拖动平移 · F 全屏 · D 下载 · Esc 关闭"/></p>
 </div></LocalizedControl>;
}
