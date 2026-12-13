'use client';
import {translate} from '@/lib/language';
import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {preferenceSync,type Name,type SyncState} from '@/lib/preference-sync';
import {readSpaceTheme,spaceThemeCookie} from '@/lib/space-theme';
import {UiText,useLanguage} from './language';
import {useSpaceTheme} from './space-theme';
import {applyMotion,saveMotion} from './site-motion';

type Sync=ReturnType<typeof preferenceSync>;
const Context=createContext<{state:SyncState;service?:Sync}|null>(null);
export function changed(name:Name,value:unknown){
 window.dispatchEvent(new CustomEvent('sj-preference-change',{detail:{name,value}}))
}
export default function SpacePreferences({scope,children}:{scope:string;children:ReactNode}){
 const theme=useSpaceTheme(),language=useLanguage();
 const latest=useRef({theme,language});latest.current={theme,language};
 const service=useRef<Sync|null>(null);
 const [state,notify]=useState<SyncState>({status:'syncing'});
 useLayoutEffect(()=>{
  const root=document.documentElement;
  root.dataset.sjScope=scope;
  applyMotion();
  return ()=>{delete root.dataset.sjScope;applyMotion()}
 },[scope]);
 useEffect(()=>{
  const navigation='sj-module-navigation-'+encodeURIComponent(scope);
  const storage={getItem:(key:string)=>localStorage.getItem(key),setItem:(key:string,value:string)=>localStorage.setItem(key,value)};
  const seed:Partial<Record<Name,unknown>>={};
  try{
   if(document.cookie.split('; ').some(s=>s.startsWith(spaceThemeCookie(scope)+'=')))seed.theme=latest.current.theme.theme;
   const lang=localStorage.getItem('songjian.language.'+encodeURIComponent(scope))??localStorage.getItem('songjian.language');
   if(lang==='en'||lang==='zh-CN')seed.language=lang;
   const motion=localStorage.getItem('sj-reduce-motion.'+encodeURIComponent(scope))??localStorage.getItem('sj-reduce-motion');
   if(motion==='1'||motion==='0')seed.motion=motion==='1';
   const nav=localStorage.getItem(navigation);
   if(nav){
    const value=JSON.parse(nav);
    seed.navigation={mode:value.mode,order:value.order??[],hidden:value.hidden??[],pinned:value.pinned??['overview']};
   }
  }catch{/* legacy settings unavailable */}
  const client=preferenceSync(scope,storage,window.fetch.bind(window),(name,value)=>{
   if(name==='theme')latest.current.theme.selectTheme(readSpaceTheme(String(value)));
   if(name==='language'&&(value==='en'||value==='zh-CN'))latest.current.language.setLanguage(value);
   if(name==='motion'&&typeof value==='boolean')saveMotion(value);
   if(name==='navigation'){
    const raw=JSON.stringify(value);
    try{localStorage.setItem(navigation,raw)}catch{/* tab only */}
    window.dispatchEvent(new StorageEvent('storage',{key:navigation,newValue:raw}));
   }
  },notify,seed);
  service.current=client;
  function edit(event:Event){
   const {name,value}=(event as CustomEvent).detail;
   client.change(name,value)
  }
  function refresh(){if(!document.hidden)void client.sync()}
  window.addEventListener('sj-preference-change',edit);
  window.addEventListener('online',refresh);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  const timer=setInterval(refresh,60000);
  void client.sync();
  return ()=>{
   client.stop();clearInterval(timer);
   window.removeEventListener('sj-preference-change',edit);
   window.removeEventListener('online',refresh);
   window.removeEventListener('focus',refresh);
   document.removeEventListener('visibilitychange',refresh)
  }
 },[scope]);
 return <Context.Provider value={{state,service:service.current??undefined}}>{children}</Context.Provider>
}
export function SyncNotice(){
 const {language}=useLanguage();
 const context=useContext(Context);
 if(!context)return null;
 const {state:{status,conflict},service}=context;
 const labels={theme:'主题',navigation:'导航布局',language:'界面语言',motion:'减少动效'};
 return <div className="sj-sync" role="status">
  {conflict?<><span><UiText text="其他设备也修改了"/>{translate(labels[conflict],language)}</span><div>
   <button type="button" onClick={()=>service?.resolve(conflict,false)}><UiText text="使用云端"/></button>
   <button type="button" onClick={()=>service?.resolve(conflict,true)}><UiText text="保留本机"/></button></div></>:<>
   <span>{translate({syncing:'正在同步外观与导航…',saved:'外观与导航已同步',offline:'暂时无法同步，联网后重试',blocked:'请刷新并确认登录账号',temporary:'本机存储不可用',conflict:''}[status],language)}</span>
   {status==='offline'&&<button type="button" onClick={()=>service?.sync()}><UiText text="重试"/></button>}
  </>}
 </div>
}
