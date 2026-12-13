'use client';

import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {DietSettings,DeviceSettings,RestSettings,VoiceSettings,BriefSettings} from './settings-preferences';
import {changed} from './space-preferences';
import {SettingsCenter,MotionSwitch} from './settings-center';
import {requestSetting} from './settings-target';
import {Palette,Utensils,Dumbbell,Mic,Bell,Database,Shield,ChevronRight} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Members from './member-controls';
import Invitations from './space-invitations';
import { Ticket, Aperture, Camera, Download, Ellipsis, HeartPulse, LogOut, Menu, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { UiText, LanguageSwitch, useLanguage } from './language';
import { translate } from '@/lib/language';
import { SpaceThemePicker } from './space-theme';
import { useSpaceSession } from './space-session';
import SpaceThemeIcon from './space-theme-icon';
import {takeAssistantPageAction} from '@/lib/assistant-page-action';

export type SpaceModule = { id: string; name: string; icon: LucideIcon };
type Preferences = { mode: 'scroll' | 'compact'; order:string[]; hidden: string[]; pinned: string[] };
const pinLimit = 5;
const defaults: Preferences = { mode: 'scroll', order:[], hidden: [], pinned: ['overview','meal','fitness','journal','schedule'] };

export function readPreferences(raw: string | null): Preferences {
 if (!raw) return defaults;
 try {
  const data = JSON.parse(raw);
  const ids = (list: unknown) => Array.isArray(list) ? [...new Set(list.filter((id): id is string => typeof id === 'string' && id !== 'overview'))] : [];
  return {
   mode: data.mode === 'compact' ? 'compact' : 'scroll',
   order:Array.isArray(data.order)?[...new Set<string>(data.order.filter((v:unknown)=>typeof v==='string'))]:[],
   hidden: ids(data.hidden),
   pinned: ['overview', ...ids(data.pinned ?? defaults.pinned)].slice(0, pinLimit),
  };
 } catch { return defaults; }
}

export default function SpaceNavigation({items,value,onChange,onGym,onSetting,onExport,owner}:{
 onGym?:()=>void; onSetting?:(id:string,target:string)=>void; items: SpaceModule[]; value: string; onChange: (id: string) => void; onExport: () => void; owner: boolean;
}) {
 const { id } = useSpaceSession();
 const { language } = useLanguage();
 const key = 'sj-module-navigation-' + encodeURIComponent(id);
 const [preferences, setPreferences] = useState(() => {
  try { return readPreferences(localStorage.getItem(key)); } catch { return defaults; }
 });
 const [draft, setDraft] = useState<Preferences | null>(null);
 const [edges, setEdges] = useState({ start: false, end: false });
 const [managing,setManaging]=useState(false);
 const [inviting,setInviting]=useState(false);
 const account = useRef<HTMLDetailsElement>(null);
 const more = useRef<HTMLDetailsElement>(null);
 const track = useRef<HTMLDivElement>(null);
 const dialog = useRef<HTMLDialogElement>(null);
 const rank=(id:string)=>{const i=preferences.order.indexOf(id);return i<0?Infinity:i;};
 const visible = items.filter(item => !preferences.hidden.includes(item.id)).sort((a,b)=>rank(a.id)-rank(b.id));
 const compact = preferences.mode === 'compact';
 const main = compact ? visible.filter(item => preferences.pinned.includes(item.id)) : visible;
 const overflow = compact ? visible.filter(item => !preferences.pinned.includes(item.id)) : [];
 const overflowActive = overflow.some(item => item.id === value);

 useEffect(() => {
  try { setPreferences(readPreferences(localStorage.getItem(key))); } catch { setPreferences(defaults); }
  const sync = (event: StorageEvent) => {
   if (event.key === key || event.key === null) setPreferences(readPreferences(event.newValue));
  };
  window.addEventListener('storage', sync);
  return () => window.removeEventListener('storage', sync);
 }, [key]);

 useEffect(() => {
  if (account.current) account.current.open = false;
  if (more.current) more.current.open = false;
 }, [value, compact]);

 useEffect(() => {
  const close = (event: PointerEvent) => {
   for (const item of [account.current, more.current]) {
    if (item && !item.contains(event.target as Node)) item.open = false;
   }
  };
  document.addEventListener('pointerdown', close);
  return () => document.removeEventListener('pointerdown', close);
 }, []);

 useLayoutEffect(() => {
  const element = track.current;
  if (!element || compact) return;
  const fitModules = () => {
   const styles = getComputedStyle(element);
   const gap = parseFloat(styles.columnGap);
   const min = parseFloat(styles.getPropertyValue('--module-min-width'));
   const width = element.clientWidth;
   const columns = Math.max(1, Math.floor((width + gap) / (min + gap)));
   element.style.setProperty('--module-width', ((width + gap) / columns - gap) + 'px');
  };
  const measure = () => {
   const start = element.scrollLeft > 1;
   const end = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
   setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
  };
  const keepActiveVisible = () => {
   const active = element.querySelector('[aria-current="page"]');
   if (!active) return;
   const bounds = element.getBoundingClientRect(), button = active.getBoundingClientRect();
   if (button.left < bounds.left - 1) element.scrollLeft += button.left - bounds.left;
   else if (button.right > bounds.right + 1) element.scrollLeft += button.right - bounds.right;
  };
  const update = () => { fitModules(); keepActiveVisible(); measure(); };
  update();
  const resize = new ResizeObserver(update);
  resize.observe(element);
  element.addEventListener('scroll', measure, { passive: true });
  measure();
  return () => { resize.disconnect(); element.removeEventListener('scroll', measure); };
 }, [value, compact, preferences.hidden]);

 function openSettings() {
  if (account.current) account.current.open = false;
  if (more.current) more.current.open = false;
  setDraft(preferences);
 }
 useEffect(()=>{
  if(takeAssistantPageAction('space-settings')&&account.current){
   account.current.open=true;
   account.current.querySelector('summary')?.focus({preventScroll:true});
  }
 },[]);
 useEffect(() => { if (draft && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [draft]);
 function closeSettings() {
  dialog.current?.close();
  setDraft(null);
  account.current?.querySelector('summary')?.focus();
 }
 function saveSettings() {
  if (!draft) return;
  setPreferences(draft);
  changed('navigation',draft);
  try { localStorage.setItem(key, JSON.stringify(draft)); } catch { /* Preferences still apply to this tab. */ }
  closeSettings();
 }
 function changeVisibility(moduleId: string, shown: boolean) {
  setDraft(current => current && ({
   ...current,
   hidden: shown ? current.hidden.filter(item => item !== moduleId) : [...current.hidden, moduleId],
   pinned: shown ? current.pinned : current.pinned.filter(item => item !== moduleId),
  }));
 }
 function changePin(moduleId: string, pinned: boolean) {
  setDraft(current => {
   if (!current || (pinned && current.pinned.length >= pinLimit)) return current;
   return { ...current, pinned: pinned ? [...current.pinned,moduleId] : current.pinned.filter(item => item !== moduleId) };
  });
 }
 function jump(module:string,target:string,zh:string,en:string){
  if(module&&!items.some(item=>item.id===module))return null;
  return <button type="button" onClick={()=>{
   if(account.current){account.current.open=false;account.current.querySelector('summary')?.focus()}
   if(module)onSetting?.(module,target);else requestSetting(target)
  }}>{language==='en'?en:zh}<ChevronRight size={16}/></button>
 }
 function moduleButton(item: SpaceModule, inMore = false) {
  return <button key={item.id} type="button" aria-current={value === item.id ? 'page' : undefined} onClick={() => {
   if (inMore && more.current) { more.current.open = false; more.current.querySelector('summary')?.focus(); }
   onChange(item.id);
  }}>
   <SpaceThemeIcon slot={item.id} fallback={item.icon} size={19} strokeWidth={1.7}/><span><UiText text={item.name}/></span>
  </button>;
 }

 return <header className="space-header" onKeyDown={event => {
  if (event.key !== 'Escape'||(event.target as Element).closest('dialog')) return;
  for (const item of [account.current, more.current]) if (item?.open) {
   event.preventDefault();
   item.open = false;
   item.querySelector('summary')?.focus();
  }
 }}>
  <ControlI18n as="a" className="space-brand" href="/" aria-label="松间摄影主页"><SpaceThemeIcon slot="brand" fallback={Aperture} size={24} strokeWidth={2}/><span><UiText text="松间"/><small>LIFE STUDIO</small></span></ControlI18n>
  <nav className="space-modules" data-mode={preferences.mode} aria-label={translate('松间模块导航',language)}>
   <div className="space-module-strip" data-start={!compact && edges.start} data-end={!compact && edges.end}>
    <div className="space-module-track" ref={track} onKeyDown={event => {
     const buttons = Array.from(track.current?.querySelectorAll('button') ?? []);
     const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
     if (index < 0) return;
     const byKey = { Home: 0, End: buttons.length - 1, ArrowRight: (index + 1) % buttons.length, ArrowLeft: (index + buttons.length - 1) % buttons.length };
     if (!Object.hasOwn(byKey,event.key)) return;
     event.preventDefault();
     buttons[byKey[event.key as keyof typeof byKey]]?.focus();
    }}>{main.map(item => moduleButton(item))}</div>
   </div>
   {overflow.length > 0 && <details ref={more} className="space-module-more">
    <summary data-current={overflowActive} aria-label={translate(overflowActive ? '更多模块（当前模块在内）' : '更多模块',language)}>
     <SpaceThemeIcon slot="menu" fallback={Ellipsis} size={19}/><span><UiText text="更多"/></span>
    </summary>
    <div className="space-module-more-panel">{overflow.map(item => moduleButton(item,true))}</div>
   </details>}
  </nav>
  <details ref={account} className="space-account">
   <summary aria-label="空间设置与账号"><SpaceThemeIcon slot="menu" fallback={Menu} size={20}/><span><UiText text="我的空间"/></span></summary>
   <SettingsCenter groups={[
    ['外观与交互','Appearance',Palette,[
     ['界面语言 Language',<div className="space-account-language"><UiText text="界面语言"/><LanguageSwitch/></div>],
     ['主题 配色 theme',<SpaceThemePicker/>],
     ['减少动效 动画 motion',<MotionSwitch/>],
     ['导航与模块 隐藏 排序 navigation',<button type="button" aria-haspopup="dialog" onClick={openSettings}><Settings2 size={17}/><UiText text="导航与模块"/><small className="sj-value">{preferences.mode==='scroll'?(language==='en'?'Scroll':'横向滑动'):(language==='en'?'Pinned + more':'常用＋更多')}</small></button>]
    ]],
    ['饮食与健康','Nutrition',Utensils,[
     ['每日营养目标 热量 蛋白质 calories 饮食助手 目标方向 体重趋势 餐次 完整度',items.some(i=>i.id==='meal')&&<DietSettings/>]
    ]],
    ['健身与设备','Fitness & devices',Dumbbell,[
     ['默认休息时间 计时 rest',items.some(i=>i.id==='fitness')&&<RestSettings scope={id} load={onGym}/>],
     ['训练设置 默认 休息 计时 声音 震动 openGym',jump('fitness','gym','openGym 训练设置','openGym settings')],
     ['连接手机 配对 绑定 openGym',items.some(i=>i.id==='fitness')&&<DeviceSettings/>],
     ['健康数据 health',<Link href="/space/health"><HeartPulse size={17}/><UiText text="健康数据"/></Link>]
    ]],
    ['奥莉 AI 助手','AI assistant',Mic,[
     ['语音设置 转写 额度 配额 连续对话 朗读 记忆 voice quota',<VoiceSettings scope={id}>{jump('','voice','连续对话与纠错记忆','Conversation & corrections')}</VoiceSettings>]
    ]],
    ['通知与提醒','Notifications',Bell,[
     ['私人简报 计划 推送 通知',<BriefSettings scope={id}/>]
    ]],
    ['数据与存储','Data & storage',Database,[
     ['日记导入 Apple',jump('journal','journal','导入 Apple 日记','Import Apple Journal')],
     ['物品 CSV 导入 导出',jump('possessions','csv','物品导入与导出','Import or export items')],
     ['账单导入 微信 支付宝 记账',jump('finance','finance','导入账单','Import statements')],
     ['训练导入 导出 草稿 openGym',jump('fitness','archive','原训练与本机草稿','Training archive & drafts')],
     ['照片存储',owner && <Link href="/space/storage"><Camera size={17}/><UiText text="照片存储"/></Link>],
     ['导出个人记录',<button type="button" onClick={() => { if(account.current) account.current.open=false; onExport(); }}><Download size={17}/><UiText text="导出个人记录"/></button>]
    ]],
    ['账号与安全','Account & security',Shield,[
     ['账号 用量 注销 '+(owner?'成员':''),<button type="button" aria-haspopup="dialog" onClick={()=>{if(account.current)account.current.open=false;setManaging(true)}}><Settings2 size={17}/>{owner?<LabelI18n text={"成员与用量"}/>:<LabelI18n text={"账号与用量"}/>}</button>],
     ['邀请码',owner && <button type="button" aria-haspopup="dialog" onClick={()=>{if(account.current) account.current.open=false;setInviting(true)}}><Ticket size={17}/><LabelI18n text={"邀请码"}/></button>],
     ['修改密码',<a href="/account/password"><UiText text="修改密码"/></a>],
     ['公开摄影主页',<a href="/" target="_blank" rel="noreferrer"><Camera size={17}/><UiText text="公开摄影主页"/></a>],
     ['退出登录',<a href="/signout?return_to=%2F"><LogOut size={17}/><UiText text="退出登录"/></a>]
    ]]
   ]}/>
  </details>
  {managing&&<Members scope={id} owner={owner} close={()=>{setManaging(false);account.current?.querySelector('summary')?.focus()}}/>}
  {owner&&inviting&&<Invitations onClose={()=>{setInviting(false);account.current?.querySelector('summary')?.focus()}}/>}
  <dialog className="space-nav-settings" ref={dialog} aria-labelledby="space-nav-settings-title" onCancel={event => { event.preventDefault(); closeSettings(); }}>
   {draft && <form onSubmit={event => { event.preventDefault(); saveSettings(); }}>
    <header><h2 id="space-nav-settings-title"><UiText text="导航与模块"/></h2></header>
    <div className="space-nav-settings-body">
     <fieldset className="space-nav-mode">
      <legend><UiText text="顶部导航方式"/></legend>
      <label><input type="radio" name="space-nav-mode" checked={draft.mode === 'scroll'} onChange={() => setDraft({...draft,mode:'scroll'})}/><UiText text="横向滑动"/></label>
      <label><input type="radio" name="space-nav-mode" checked={draft.mode === 'compact'} onChange={() => setDraft({...draft,mode:'compact'})}/><UiText text="常用模块＋更多"/></label>
     </fieldset>
     <fieldset>
      <legend><UiText text="显示模块"/></legend>
      <p><UiText text="隐藏只影响顶部导航。总览始终显示。"/></p>
      {draft.mode === 'compact' && <p><UiText text="最多显示 5 个常用模块，含总览。"/></p>}
      <ul className="space-nav-options">
       {items.map(item => {
        const fixed = item.id === 'overview';
        const shown = !draft.hidden.includes(item.id);
        const pinned = draft.pinned.includes(item.id);
        return <li key={item.id}>
         <span><SpaceThemeIcon slot={item.id} fallback={item.icon} size={18}/><UiText text={item.name}/></span>
         <label><input type="checkbox" checked={shown} disabled={fixed} aria-label={translate('显示',language)+' '+translate(item.name,language)} onChange={event => changeVisibility(item.id,event.target.checked)}/><UiText text="显示"/></label>
         {draft.mode === 'compact' && <label><input type="checkbox" checked={pinned} disabled={fixed || !shown || (!pinned && draft.pinned.length >= pinLimit)}
          aria-label={translate('常用',language)+' '+translate(item.name,language)} onChange={event => changePin(item.id,event.target.checked)}/><UiText text="常用"/></label>}
        </li>;
       })}
      </ul>
     </fieldset>
    </div>
    <footer><button type="button" className="secondary" onClick={closeSettings}><UiText text="取消"/></button><button type="submit" className="primary"><UiText text="保存"/></button></footer>
   </form>}
  </dialog>
 </header>;
}
