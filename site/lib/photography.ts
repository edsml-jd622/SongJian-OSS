import { z } from 'zod';
import type { PublicPhoto } from './photo.ts';

const id=z.string().uuid();
export const photographySeriesSchema=z.object({id,title:z.string().trim().min(1).max(100),subtitle:z.string().trim().max(120),intro:z.string().trim().max(1500),group:z.enum(['series','more']),published:z.boolean(),coverId:id.nullable(),videoId:id.nullable(),photoIds:z.array(id).max(600)}).strict().superRefine((s,ctx)=>{if(new Set(s.photoIds).size!==s.photoIds.length)ctx.addIssue({code:'custom',message:'照片不可重复。'});});
export const photographySettingsSchema=z.object({title:z.string().trim().min(1).max(80),subtitle:z.string().trim().max(120),intro:z.string().trim().max(1500),heroPhotoId:id.nullable(),heroVideoId:id.nullable(),series:z.array(photographySeriesSchema).max(30)}).strict().superRefine((s,ctx)=>{if(new Set(s.series.map(x=>x.id)).size!==s.series.length)ctx.addIssue({code:'custom',message:'专辑编号不可重复。'});const ids=s.series.flatMap(x=>x.photoIds);if(new Set(ids).size!==ids.length)ctx.addIssue({code:'custom',message:'每张照片只能属于一个专辑。'});});
export type PhotographySettings=z.infer<typeof photographySettingsSchema>;
export type PhotographySeries=PhotographySettings['series'][number];
export const defaultPhotographySettings:PhotographySettings={title:'松间',subtitle:'PHOTOGRAPHY',intro:'',heroPhotoId:null,heroVideoId:null,series:[]};
export function withoutPhotographyImage(settings:PhotographySettings,id:string) {
 return {...settings,heroPhotoId:settings.heroPhotoId===id?null:settings.heroPhotoId,series:settings.series.map(album=>({
  ...album,photoIds:album.photoIds.filter(photo=>photo!==id),coverId:album.coverId===id?null:album.coverId,
 }))};
}
export type PublicSeries=Omit<PhotographySeries,'published'|'coverId'|'videoId'|'photoIds'> & {cover:PublicPhoto;video:string|null;photos:PublicPhoto[]};
export type PublicPhotography={title:string;subtitle:string;intro:string;cover:PublicPhoto|null;video:string|null;videos:string[];series:PublicSeries[]};
// Only already-public photographs may cross this projection. Draft names,
// private membership IDs and private covers never reach public React props.
export function publicPhotography(settings:PhotographySettings,photos:PublicPhoto[]):PublicPhotography{
 const byId=new Map(photos.map(photo=>[photo.id,photo]));
 const series=settings.series.filter(s=>s.published).flatMap(s=>{
  const items=s.photoIds.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]).map((photo,i)=>({...photo,title:String(i+1).padStart(3,'0'),category:'',tags:[]})),cover=(s.coverId?items.find(p=>p.id===s.coverId):null)??items[0];
  if(!items.length||!cover)return [];
  return [{id:s.id,title:s.title,subtitle:s.subtitle,intro:s.intro,group:s.group,cover,video:s.videoId?'/api/photography/videos/'+s.videoId:null,photos:items}];
 });
 const video=settings.heroVideoId?'/api/photography/videos/'+settings.heroVideoId:null,visible=series.flatMap(s=>s.photos);
 return {title:settings.title,subtitle:settings.subtitle,intro:settings.intro,cover:(settings.heroPhotoId?visible.find(p=>p.id===settings.heroPhotoId):null)??series[0]?.cover??null,video,videos:video?[video]:series.flatMap(s=>s.video?[s.video]:[]),series};
}
export function videoIsPublic(settings:PhotographySettings,id:string,publicPhotoIds:Set<string>){return settings.heroVideoId===id||settings.series.some(s=>s.published&&s.videoId===id&&s.photoIds.some(photoId=>publicPhotoIds.has(photoId)));}
export function byteRange(value:string|null,size:number):{offset:number;length:number}|null|'invalid'{
 if(!value)return null;const match=/^bytes=(\d*)-(\d*)$/.exec(value);if(!match||(!match[1]&&!match[2]))return 'invalid';
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]?(match[2]?Math.min(Number(match[2]),size-1):size-1):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start||(!match[1]&&Number(match[2])<=0))return 'invalid';
 return {offset:start,length:end-start+1};
}
