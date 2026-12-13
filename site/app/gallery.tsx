'use client';
import { UiText as LabelI18n } from "@/components/language";
import { UiText, LocalizedControl, useLanguage } from '@/components/language';
import { useEffect,useState } from 'react';
import { ArrowUpRight,Camera } from 'lucide-react';
import type { PublicPhoto } from '@/lib/photo';
import type { PublicPhotography,PublicSeries } from '@/lib/photography';
import BlurImage from '@/components/photography-image';
import PhotographyShell from '@/components/photography-shell';
import PhotographyHero from '@/components/photography-hero';
import PhotographyViewer from '@/components/photography-viewer';
function SeriesCard({series}:{series:PublicSeries}){const {language}=useLanguage(),englishTitle=language==='en'&&series.subtitle.trim().length>0;return <a className="cinema-series-card" href={'/series/'+series.id}><BlurImage src={series.cover.url} sizes="(max-width:700px) calc(100vw - 40px), (max-width:1100px) 50vw, 640px" alt={series.title} loading="lazy"/><div className="cinema-card-shade"/><div className="cinema-series-copy"><span>{englishTitle?series.title:series.subtitle||'PHOTOGRAPHIC SERIES'}</span><h3>{englishTitle?series.subtitle:series.title}</h3>{series.intro&&<p>{series.intro}</p>}<small>{series.photos.length} <UiText text="张作品"/></small></div><span className="cinema-card-arrow"><ArrowUpRight size={22}/></span></a>;}
export function PhotographyGrid({photos}:{photos:PublicPhoto[]}){
 const [selected,setSelected]=useState<string|null>(null);
 const filtered=photos;
 useEffect(()=>{const id=new URL(location.href).searchParams.get('photo');if(id&&photos.some(p=>p.id===id))setSelected(id);},[photos]);
 const viewing=selected?filtered.some(p=>p.id===selected)?filtered:photos:[];
 return <><div className="cinema-gallery-heading"><h2><UiText text="全部作品"/></h2><span>{filtered.length} <UiText text="张"/></span></div>
 {filtered.length?<div className="cinema-photo-grid">{filtered.map(photo=><LocalizedControl as="button" className="cinema-photo" key={photo.id} aria-label={'查看作品：'+photo.title} onClick={()=>setSelected(photo.id)}><BlurImage src={photo.url} sizes="(max-width:700px) calc((100vw - 46px) / 2), (max-width:1100px) 32vw, 420px" alt={photo.title} loading="lazy"/><span>{photo.title}<ArrowUpRight size={18}/></span></LocalizedControl>)}</div>:<p className="cinema-empty">{<UiText text={photos.length?'没有符合条件的作品':'暂无公开作品'}/>}</p>}
 {selected&&viewing.length>0&&<PhotographyViewer photos={viewing} index={Math.max(0,viewing.findIndex(p=>p.id===selected))} onIndex={index=>setSelected(viewing[index].id)} onClose={()=>setSelected(null)}/>}</>;
}
export default function Gallery({photos,portfolio}:{photos:PublicPhoto[];portfolio:PublicPhotography}){
 const {language}=useLanguage(),english=language==='en';
 const [shared,setShared]=useState<string|null>(null);
 useEffect(()=>{const id=new URL(location.href).searchParams.get('photo');if(id&&photos.some(p=>p.id===id))setShared(id);},[photos]);
 const selected=portfolio.series.filter(x=>x.group==='series'),more=portfolio.series.filter(x=>x.group==='more');
 return <PhotographyShell><main id="photography-main"><PhotographyHero title={portfolio.title} subtitle={portfolio.subtitle} intro={portfolio.intro} cover={portfolio.cover} video={portfolio.video} videos={portfolio.videos} target="series"/>
 <section className="cinema-section" id="series"><div className="cinema-section-heading"><div><p className="cinema-kicker">{english?<LabelI18n text={"系列作品"}/>:'SELECTED SERIES'}</p><h2>{english?'SELECTED SERIES':<LabelI18n text={"系列作品"}/>}</h2></div><small>{<UiText text={selected.length?`${selected.length} 个摄影系列`:''}/>}</small></div>{selected.length?<div className="cinema-series-grid">{selected.map(series=><SeriesCard key={series.id} series={series}/>)}</div>:<p className="cinema-empty"><Camera size={20}/> <UiText text="系列作品正在整理"/></p>}</section>
 <section className="cinema-section" id="more"><div className="cinema-section-heading"><div><p className="cinema-kicker">{english?<LabelI18n text={"更多作品"}/>:'MORE WORKS'}</p><h2>{english?'MORE WORKS':<LabelI18n text={"更多作品"}/>}</h2></div></div>{more.length>0&&<div className="cinema-more-grid">{more.map(series=><SeriesCard key={series.id} series={series}/>)}</div>}</section>
 {shared&&photos.length>0&&<PhotographyViewer photos={photos} index={Math.max(0,photos.findIndex(p=>p.id===shared))} onIndex={i=>setShared(photos[i].id)} onClose={()=>setShared(null)}/>}
 </main></PhotographyShell>;
}
