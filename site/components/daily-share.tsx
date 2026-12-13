'use client';
import {lazy,Suspense,useEffect,useState} from 'react';
import {Share2} from 'lucide-react';
import {UiText,LocalizedControl} from './language';
import SpaceThemeIcon from './space-theme-icon';
import {deviceToday} from '@/lib/meal-diary';
import {takeAssistantPageAction} from '@/lib/assistant-page-action';
const ShareDialog=lazy(()=>import('./daily-share-dialog'));
type Scope='both'|'meal'|'fitness';
export default function DailyShareButton({date=deviceToday(),scope='both'}:{date?:string;scope?:Scope}){
 const [open,setOpen]=useState(false);
 const [history,setHistory]=useState(false);
 useEffect(()=>{if(scope==='both'&&takeAssistantPageAction('share-history')){setHistory(true);setOpen(true);}},[scope]);
 return <><LocalizedControl as="button" type="button" className="quiet daily-share-trigger" aria-label="分享当日记录" onClick={()=>{setHistory(false);setOpen(true);}}><SpaceThemeIcon slot="share" fallback={Share2} size={16}/><UiText text="分享"/></LocalizedControl>{open&&<Suspense fallback={<span role="status"><UiText text="正在打开分享…"/></span>}><ShareDialog initialDate={date} scope={scope} initialHistory={history} onClose={()=>setOpen(false)}/></Suspense>}</>;
}
