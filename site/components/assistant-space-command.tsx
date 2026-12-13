'use client';
import { UiText as LabelI18n } from "@/components/language";
import {useState} from 'react';
import {spaceThemes,spaceThemeOptions,type SpaceTheme} from '@/lib/space-theme';
import {useSpaceTheme} from './space-theme';
import {useSpaceSession} from './space-session';
import {readPreferences} from './space-navigation';

const modules:Record<string,string>={总览:'overview',饮食:'meal',健身:'fitness',日记:'journal',文娱:'library',物品:'possessions',记账:'finance',订阅:'subscriptions',旅行:'travel',宠物:'pets',日程:'schedule',作品:'photo'};
type Setting={label:string;theme?:SpaceTheme;module?:string;change?:'first'|'hide'|'show';mode?:'compact'|'scroll'};
export function spaceCommand(q:string):Setting|undefined{
 if(/不要|不用|如何|怎么|如果|是否|能否|[?？]/.test(q))return;
 const theme=spaceThemeOptions.find(key=>q.includes(spaceThemes[key].label));
 if(theme&&/切|换|设置|启用/.test(q))return {theme,label:'切换到'+spaceThemes[theme].label};
 const name=Object.keys(modules).find(name=>q.includes(name));
 const change=/最前|第一|置顶/.test(q)?'first':/隐藏/.test(q)?'hide':/显示|恢复/.test(q)?'show':undefined;
 if(name&&change&&/导航|模块/.test(q)&&!(name==='总览'&&change==='hide'))return {module:modules[name],change,label:({first:'导航首位显示',hide:'隐藏模块',show:'显示模块'})[change]+'「'+name+'」'};
 if(/导航/.test(q)&&/切换|改为|改成/.test(q)){
  if(/横向|横滑/.test(q))return {mode:'scroll',label:'导航改为横向滑动'};
  if(/常用|更多/.test(q))return {mode:'compact',label:'导航改为常用模块＋更多'};
 }
}
export function AssistantSpaceCommand({command}:{command:Setting}){
 const {selectTheme}=useSpaceTheme(),{id,owner}=useSpaceSession();
 const [message,setMessage]=useState('');
 function apply(){
  try{
   if(command.theme)selectTheme(command.theme);
   else{
    if(command.module==='photo'&&!owner)throw Error('作品模块仅站主可用。');
    const key='sj-module-navigation-'+encodeURIComponent(id);
    const prefs=readPreferences(localStorage.getItem(key));
    if(command.mode)prefs.mode=command.mode;
    const mod=command.module;
    if(mod&&command.change){
     prefs.hidden=prefs.hidden.filter(value=>value!==mod);
     if(command.change==='hide'){prefs.hidden.push(mod);prefs.pinned=prefs.pinned.filter(value=>value!==mod);}
     if(command.change==='first'){
      prefs.order=[mod,...prefs.order.filter(value=>value!==mod)];
      if(prefs.mode==='compact'&&!prefs.pinned.includes(mod))prefs.pinned=[...prefs.pinned.slice(0,4),mod];
     }
    }
    const raw=JSON.stringify(prefs);localStorage.setItem(key,raw);
    window.dispatchEvent(new StorageEvent('storage',{key,newValue:raw}));
   }
   setMessage('已保存');
  }catch(error){setMessage((error as Error).message);}
 }
 return <section><p>{command.label}</p><button type="button" className="secondary" disabled={message==='已保存'} onClick={apply}><LabelI18n text={"确认更改"}/></button> <span role="status">{message}</span></section>;
}