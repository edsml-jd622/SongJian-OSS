'use client';
import {Fragment,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowLeft,ChevronRight,Search,type LucideIcon} from 'lucide-react';
import {useLanguage} from './language';
import {changed,SyncNotice} from './space-preferences';
import {saveMotion} from './site-motion';

type Group=[string,string,LucideIcon,[string,ReactNode][]];

export function MotionSwitch(){
 const {language}=useLanguage();
 const [on,set]=useState(false);
 useEffect(()=>{
  const sync=()=>set(document.documentElement.hasAttribute('data-sj-still'));
  sync();window.addEventListener('sj-motion',sync);
  return ()=>window.removeEventListener('sj-motion',sync)
 },[]);
 return <button type="button" role="switch" aria-checked={on} onClick={()=>{saveMotion(!on);changed('motion',!on)}}>
  {language==='en'?'Reduce motion':'减少动效'}<small className="sj-value">{on?(language==='en'?'On':'已开启'):(language==='en'?'System':'跟随系统')}</small><i className="sj-toggle" aria-hidden/>
 </button>
}

export function SettingsCenter({groups}:{groups:Group[]}){
 const {language}=useLanguage(),en=language==='en';
 const [query,search]=useState(''),[page,go]=useState('');
 const root=useRef<HTMLDivElement>(null),offset=useRef(0);
 const key=query.toLowerCase().replace(/\s/g,'');
 useEffect(()=>{
  const details=root.current?.closest('details');
  function reset(){if(!details?.open){go('');search('');if(root.current)root.current.scrollTop=0}}
  details?.addEventListener('toggle',reset);
  return ()=>details?.removeEventListener('toggle',reset);
 },[]);
 function open(next:string){
  const el=root.current!;
  if(next)offset.current=el.scrollTop;
  go(next);
  requestAnimationFrame(()=>{
   el.scrollTop=next?0:offset.current;
   el.querySelector<HTMLElement>(next?'.sj-back':'[data-group="'+page+'"]')?.focus({preventScroll:true})
  })
 }
 const results=groups.map(([zh,english,Icon,rows])=>{
  const name=en?english:zh;
  const visible=rows.filter(([keywords,item])=>item&&[zh,english,keywords].join('').toLowerCase().replace(/\s/g,'').includes(key));
  if(!visible.length||page&&page!==zh)return null;
  if(!page&&!key)return <button type="button" key={zh} data-group={zh} onClick={()=>open(zh)}>
   <span className="sj-icon"><Icon size={18}/></span>{name}<ChevronRight size={16}/></button>;
  return <Fragment key={zh}>
   {page?<button type="button" className="sj-back" onClick={()=>open('')}><ArrowLeft size={18}/>{name}</button>:<strong>{name}</strong>}
   {visible.map(([label,node])=><Fragment key={label}>{node}</Fragment>)}
  </Fragment>
 }).filter(Boolean);
 return <div ref={root} className="space-account-panel sj-center" onKeyDown={e=>{
  if((e.target as Element).closest('dialog'))return;
  if(e.key==='Escape'&&(page||query)){e.stopPropagation();e.preventDefault();if(page)open('');else search('')}
 }}>
  {!page&&<label className="sj-search"><Search size={17}/><input type="search" value={query} onChange={e=>search(e.target.value)}
   aria-label={en?'Search settings':'搜索设置'} placeholder={en?'Search settings':'搜索设置'}/></label>}
  {results.length?results:<p role="status">{en?'No matches':'没有找到相关设置'}</p>}
  {!page&&!key&&<SyncNotice/>}
 </div>
}
