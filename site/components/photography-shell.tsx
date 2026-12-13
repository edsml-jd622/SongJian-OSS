import { UiText, LocalizedControl, LanguageSwitch } from '@/components/language';
import { Aperture,ArrowLeft,LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';
import PhotographyReveal from './photography-reveal';
export default function PhotographyShell({children,series=false}:{children:ReactNode;series?:boolean}){
 return <div className="cinema-portfolio"><a href="#photography-main" className="cinema-skip"><UiText text="跳到作品"/></a><header className="cinema-nav"><a href="/" className="cinema-brand"><Aperture size={25}/><span><UiText text="松间"/><small>PHOTOGRAPHY</small></span></a><LocalizedControl as="nav" aria-label="摄影导航">{series?<a href="/#series"><ArrowLeft size={14}/><UiText text="全部系列"/></a>:<a href="#series"><UiText text="系列作品"/></a>}<a href={series?'/#more':'#more'}><UiText text="更多作品"/></a><LocalizedControl as="a" href="/space?section=overview" aria-label="个人空间"><LockKeyhole size={15}/><span><UiText text="个人空间"/></span></LocalizedControl><LanguageSwitch/></LocalizedControl></header><PhotographyReveal>{children}</PhotographyReveal><footer className="cinema-footer"><a href="/"><UiText text="松间 · PHOTOGRAPHY"/></a><small>© {new Date().getFullYear()}</small><a href="#photography-main"><UiText text="回到顶部 ↑"/></a></footer></div>;
}
