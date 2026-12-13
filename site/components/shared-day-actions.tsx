'use client';
import {useEffect,useRef,useState} from 'react';
import {UiText,useLanguage} from './language';
import {dailyShareImages} from '@/lib/daily-share-image';
import type {DailySnapshot} from '@/lib/daily-share';
export default function SharedDayActions({snapshot,link}:{snapshot:DailySnapshot;link?:string}){
 const {language}=useLanguage();
 const [pages,setPages]=useState<{file:File;url:string}[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>()=>{for(const page of pages)URL.revokeObjectURL(page.url);},[pages]);
 async function images(){if(busy)return;setBusy(true);setMessage('');try{const files=await dailyShareImages(snapshot,language);if(alive.current)setPages(files.map(file=>({file,url:URL.createObjectURL(file)})));}catch{if(alive.current)setMessage('图片生成失败，请重试。');}finally{if(alive.current)setBusy(false);}}
 async function copy(){try{await navigator.clipboard.writeText(link??location.href);setMessage('分享链接已复制。');}catch{setMessage('无法复制，请使用下方链接。');}}
 async function systemShare(files?:File[]){
  try{const payload=files?{files}: {title:snapshot.date+' · 松间',url:link??location.href};if(!navigator.share||(files&&!navigator.canShare?.(payload))){setMessage('当前浏览器不支持系统分享，请保存图片或复制链接。');return;}await navigator.share(payload);}catch(e){if((e as DOMException).name!=='AbortError')setMessage('分享未完成，可以保存图片或复制链接。');}
 }
 return <section className="share-export"><div className="share-action-row"><button type="button" className="secondary" disabled={busy} onClick={()=>void images()}><UiText text={busy?'正在生成图片…':'生成分享图片'}/></button>{link&&<><button type="button" className="quiet" onClick={()=>void copy()}><UiText text="复制链接"/></button><button type="button" className="quiet" onClick={()=>void systemShare()}><UiText text="系统分享"/></button></>}</div>{link&&<a className="share-link" href={link} target="_blank" rel="noreferrer">{link}</a>}{message&&<p role="status" className="share-muted"><UiText text={message}/></p>}{pages.length>0&&<><p className="share-muted"><UiText text="图片已生成，可保存或长按图片保存。内容较长时自动分成多张。"/></p><button type="button" className="secondary" onClick={()=>void systemShare(pages.map(p=>p.file))}><UiText text="分享图片"/></button><div className="share-image-pages">{pages.map((page,i)=><figure key={page.url}><img src={page.url} alt={snapshot.date+' · '+(i+1)} loading="lazy"/><a className="secondary" href={page.url} download={page.file.name}><UiText text="保存图片"/> {i+1} / {pages.length}</a></figure>)}</div></>}</section>;
}
