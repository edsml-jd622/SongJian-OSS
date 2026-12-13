'use client';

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
 if (spaceThemeOptions.length < 2) return null;
 return <label className="space-theme-picker">
  <span><UiText text="界面主题"/></span>
  <select value={theme} onChange={event => {
   const value=readSpaceTheme(event.target.value);
   selectTheme(value);
   window.dispatchEvent(new CustomEvent('sj-preference-change',{detail:{name:'theme',value}}))
  }}>
   {spaceThemeOptions.map(value => <option key={value} value={value}>{translate(spaceThemes[value].label, language)}</option>)}
  </select>
 </label>;
}
