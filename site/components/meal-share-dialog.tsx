'use client';
import { LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Share2 } from 'lucide-react';
import { FoodSheet } from './food-ui';
import { UiText, LocalizedControl, useLanguage } from './language';
import { mealShareImages } from '@/lib/meal-share-image';
import type { MealImageSnapshot } from '@/lib/meal-share';
export default function MealShareDialog({snapshot,onClose}:{snapshot:MealImageSnapshot;onClose:()=>void}) {
 const {language}=useLanguage();
 const [pages,setPages]=useState<{file:File;url:string}[]>([]),[index,setIndex]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[sharing,setSharing]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let alive=true;const urls:string[]=[];setLoading(true);setError('');setPages([]);setIndex(0);
  if(!snapshot.meals.length){setLoading(false);return;}
  void mealShareImages(snapshot,language).then(files=>{if(!alive)return;const next=files.map(file=>{const url=URL.createObjectURL(file);urls.push(url);return {file,url};});setPages(next);}).catch(()=>{if(alive)setError('图片生成失败，请重试。');}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;urls.forEach(url=>URL.revokeObjectURL(url));};
 },[snapshot,language,retry]);
 async function share(){
  setError('');const payload={files:pages.map(page=>page.file)};
  if(!navigator.share||!navigator.canShare?.(payload)){setError('当前浏览器不支持分享图片，请保存图片后发送。');return;}
  setSharing(true);try{await navigator.share(payload);}catch(error){if((error as DOMException).name!=='AbortError')setError('分享未完成，可以保存图片后发送。');}finally{setSharing(false);}
 }
 const page=pages[index];
 return <FoodSheet title={snapshot.date+' · 饮食分享'} onClose={onClose} busy={sharing} className="meal-image-share-sheet"><div className="meal-image-share-body">
  {loading?<p role="status" className="muted"><UiText text="正在生成图片…"/></p>:!snapshot.meals.length?<p className="empty"><UiText text="当天尚未记录饮食"/></p>:page?<><img className="meal-image-share-preview" src={page.url} alt={snapshot.date+' · '+(index+1)+' / '+pages.length}/>{pages.length>1&&<ControlI18n as="nav" className="meal-image-share-pagination" aria-label="图片分页"><LocalizedControl as="button" className="icon-button" aria-label="上一张" disabled={index===0} onClick={()=>setIndex(value=>value-1)}><ChevronLeft size={18}/></LocalizedControl><span aria-live="polite">{index+1} / {pages.length}</span><LocalizedControl as="button" className="icon-button" aria-label="下一张" disabled={index===pages.length-1} onClick={()=>setIndex(value=>value+1)}><ChevronRight size={18}/></LocalizedControl></ControlI18n>}</>:null}
  {error&&<p role="alert" className="form-error"><UiText text={error}/>{!pages.length&&<button type="button" className="quiet" onClick={()=>setRetry(value=>value+1)}><UiText text="重试"/></button>}</p>}
 </div>{page&&<footer className="meal-image-share-actions"><div><a className="secondary" href={page.url} download={page.file.name}><Download size={16}/><UiText text="保存图片"/></a><button type="button" className="primary" disabled={sharing} onClick={()=>void share()}><Share2 size={16}/><UiText text="分享图片"/></button></div>{pages.length>1&&<small><UiText text="保存当前页，分享全部图片"/></small>}</footer>}</FoodSheet>;
}
