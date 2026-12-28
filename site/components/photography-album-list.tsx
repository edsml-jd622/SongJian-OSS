'use client';
import { LocalizedControl as ControlI18n } from "@/components/language";
import { useState } from 'react';
import { ArrowDown,ArrowUp,Camera,ChevronRight,Settings2 } from 'lucide-react';
import { SpaceAddIcon as Plus } from '@/components/space-theme-icon';
import {UiText,LocalizedControl} from './language';
import BlurImage from './blur-image';
import type {PhotographySeries} from '@/lib/photography';
import type {ManagedPhoto} from './photography-manager-types';
export default function PhotographyAlbumList({albums,photos,onOpen,onSettings,onAdd,onReorder}:{albums:PhotographySeries[];photos:Map<string,ManagedPhoto>;onOpen:(id:string)=>void;onSettings:(id:string)=>void;onAdd:()=>void;onReorder:(index:number,step:number)=>void}){
 const [sorting,setSorting]=useState(false);
 return <ControlI18n as="section" aria-label="专辑列表"><div className="photo-page-toolbar"><span className="muted">{albums.length} <UiText text="个专辑"/></span><div>{albums.length>1&&<button type="button" className="secondary" aria-pressed={sorting} onClick={()=>setSorting(!sorting)}><UiText text={sorting?'完成排序':'调整顺序'}/></button>}{albums.length>0&&<button type="button" className="primary" disabled={albums.length>=30} onClick={onAdd}><Plus size={16}/><UiText text="新建专辑"/></button>}</div></div>
  {!albums.length?<div className="photo-manager-empty"><Camera size={32}/><h2><UiText text="还没有专辑"/></h2><button type="button" className="secondary" onClick={onAdd}><Plus size={16}/><UiText text="新建专辑"/></button></div>:<div className="photo-album-grid">{albums.map((album,index)=>{const cover=photos.get(album.coverId??'')??album.photoIds.flatMap(id=>photos.has(id)?[photos.get(id)!]:[])[0];return <article className="photo-album-card" key={album.id}>
   <button type="button" className="photo-album-open" onClick={()=>onOpen(album.id)}><div className="photo-album-cover">{cover?<BlurImage src={'/api/images/'+cover.image_id} alt="" loading="lazy"/>:<Camera size={32} strokeWidth={1.2}/>}<span className={'photo-privacy '+(album.published?'is-public':'')}><UiText text={album.published?'公开':'私密'}/></span></div><div className="photo-album-copy"><div><h2>{album.title}</h2><small>{album.photoIds.length} <UiText text="张照片"/></small></div><ChevronRight size={18}/></div></button>
   <footer><button type="button" className="quiet" onClick={()=>onSettings(album.id)}><Settings2 size={15}/><UiText text="专辑设置"/></button>{sorting&&albums.length>1&&<div><LocalizedControl as="button" type="button" className="icon-button" aria-label={'上移专辑：'+album.title} disabled={index===0} onClick={()=>onReorder(index,-1)}><ArrowUp size={16}/></LocalizedControl><LocalizedControl as="button" type="button" className="icon-button" aria-label={'下移专辑：'+album.title} disabled={index===albums.length-1} onClick={()=>onReorder(index,1)}><ArrowDown size={16}/></LocalizedControl></div>}</footer>
  </article>;})}</div>}
 </ControlI18n>;
}
