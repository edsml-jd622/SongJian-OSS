'use client';

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type ElementType, type JSX, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { languageFromQuery, resolveLanguage, translate, urlWithLanguage, type Language } from '@/lib/language';

const preferenceKey = 'songjian.language';
const LanguageContext = createContext<{ language: Language; setLanguage: (language: Language) => void }>({ language: 'zh-CN', setLanguage: () => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
 ReactMotionEffect(()=>{const sync=()=>applyMotion();sync();window.addEventListener('storage',sync);return ()=>window.removeEventListener('storage',sync)},[]);
 const [language, updateLanguage] = useState<Language>('zh-CN');
 const pathname = usePathname(), search = useSearchParams()?.toString() ?? '';
 const setLanguage = useCallback((next: Language) => {
  updateLanguage(next);
  try { localStorage.setItem(scopedKey(preferenceKey), next); } catch { /* Switching still works without persistence. */ }
  const href = urlWithLanguage(window.location.href, next);
  if (href !== window.location.pathname + window.location.search + window.location.hash) {
   window.history.replaceState(window.history.state, '', href);
  }
 }, []);
 useEffect(() => {
  let saved: string | null = null;
  try { saved = localStorage.getItem(scopedKey(preferenceKey))??localStorage.getItem(preferenceKey); } catch { /* URL preferences work with storage disabled. */ }
  setLanguage(resolveLanguage(window.location.search, saved));
 }, [pathname, search, setLanguage]);
 useEffect(() => {
  // An explicit language in this tab's URL always wins over another tab's preference.
  const sync = (event: StorageEvent) => {
   if (event.key === scopedKey(preferenceKey) && !languageFromQuery(window.location.search)) {
    setLanguage(resolveLanguage(window.location.search, event.newValue));
   }
  };
  window.addEventListener('storage', sync);
  return () => window.removeEventListener('storage', sync);
 }, [setLanguage]);
 useEffect(() => { document.documentElement.lang = language; }, [language]);
 const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage]);
 return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() { return useContext(LanguageContext); }

// Render only interface strings through this component. User-authored content stays untouched.
export function UiText({ text }: { text: ReactNode }) {
 const { language } = useLanguage();
 return typeof text === 'string' ? translate(text, language) : text;
}

// Localizes display-only props while preserving refs, events and stored form values.
export function LocalizedControl<K extends keyof JSX.IntrinsicElements>(props: { as: K } & JSX.IntrinsicElements[K]): ReactNode;
export function LocalizedControl<P extends object>(props: { as: ComponentType<P> } & P): ReactNode;
export function LocalizedControl({ as, ...props }: { as: ElementType } & Record<string, unknown>) {
 const { language } = useLanguage();
 const localized = { ...props } as Record<string, unknown>;
 for (const key of ['aria-label', 'aria-description', 'title', 'placeholder', 'alt', 'label']) {
  if (typeof localized[key] === 'string') localized[key] = translate(localized[key], language);
 }
 return createElement(as, localized);
}

export function LanguageSwitch() {
 const { language, setLanguage } = useLanguage();
 function choose(value:Language){
  setLanguage(value);
  window.dispatchEvent(new CustomEvent('sj-preference-change',{detail:{name:'language',value}}))
 }
 return <div className="language-switch" role="group" aria-label={language === 'en' ? 'Interface language' : '界面语言'}>
  <button type="button" lang="zh-CN" aria-label="切换为汉语" aria-pressed={language === 'zh-CN'} onClick={() => choose('zh-CN')}>中文</button>
  <button type="button" lang="en" aria-label="Switch to English" aria-pressed={language === 'en'} onClick={() => choose('en')}>EN</button>
 </div>;
}

import {useLayoutEffect as ReactMotionEffect} from "react";
import {applyMotion,preferenceKey as scopedKey} from "./site-motion";
