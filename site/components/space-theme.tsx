'use client';

import { Aperture,Leaf,Compass,Scroll,Anchor,Check } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { readSpaceTheme, spaceThemeCookie, spaceThemeOptions, spaceThemes, type SpaceTheme } from '@/lib/space-theme';
import { UiText, useLanguage } from './language';
import { translate } from '@/lib/language';

const ThemeContext = createContext({
 theme: 'songjian' as SpaceTheme,
 selectTheme: (_value: SpaceTheme) => {},
});

export const useSpaceTheme = () => useContext(ThemeContext);

export function SpaceThemeProvider({ spaceId, initial, children }: { spaceId: string; initial: SpaceTheme; children: ReactNode }) {
 const [theme, setTheme] = useState(initial);
 function selectTheme(value: SpaceTheme) {
  setTheme(value);
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = spaceThemeCookie(spaceId) + '=' + value + '; Path=/space; Max-Age=31536000; SameSite=Lax' + secure;
 }
 return <ThemeContext.Provider value={{ theme, selectTheme }}>
  <div data-space-theme={theme}>{children}</div>
 </ThemeContext.Provider>;
}

export function SpaceThemePicker() {
 const { theme, selectTheme } = useSpaceTheme();
 const { language } = useLanguage();
 const apply=(value:SpaceTheme)=>{
  if(value===theme)return;
  selectTheme(value);
  window.dispatchEvent(new CustomEvent('sj-preference-change',{detail:{name:'theme',value}}))
 };
 const icons={songjian:Aperture,'animal-island':Leaf,hyrule:Compass,shinobi:Scroll,'grand-line':Anchor};
 return <div className="sj-theme-strip" role="group" aria-label={translate("界面主题",language)}>
  <label className="space-theme-picker">
  <span><UiText text="界面主题"/></span>
  <select value={theme} onChange={event=>apply(readSpaceTheme(event.target.value))}>
   {spaceThemeOptions.map(value => <option key={value} value={value}>{translate(spaceThemes[value].label, language)}</option>)}
  </select>
 </label>
 <div className="sj-theme-options">
  {spaceThemeOptions.map(value=>{
   const Icon=icons[value];
   return <button key={value} type="button" className="sj-swatch" data-palette={value} aria-pressed={theme===value} onClick={()=>apply(value)}>
     <Icon size={24} aria-hidden="true"/><span>{translate(spaceThemes[value].label,language)}</span>
     {theme===value&&<Check size={16} aria-hidden="true"/>}
   </button>
  })}
 </div>
 </div>;
}
