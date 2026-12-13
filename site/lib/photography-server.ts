import { env } from '@/lib/space-env';
import { defaultPhotographySettings,photographySettingsSchema,publicPhotography } from './photography';
import { foodRevision } from './meal-composition';
import type { PublicPhoto } from './photo';
import { cache } from 'react';
export async function validatePhotographyLinks(db:D1Database,s:import('./photography').PhotographySettings){
 const photos=await db.prepare("SELECT id FROM records WHERE kind='photo' AND image_id IS NOT NULL").all<{id:string}>(),photoIds=new Set(photos.results.map(row=>row.id));
 if([s.heroPhotoId,...s.series.flatMap(x=>[x.coverId,...x.photoIds])].some(id=>id&&!photoIds.has(id)))return Response.json({error:'有照片已删除，请重新选择。'},{status:400});
 if(s.series.flatMap(x=>x.photoIds).length!==photoIds.size)return Response.json({error:'每张照片必须属于一个专辑，请先移动照片，再移除空专辑。'},{status:400});
 const videos=await db.prepare('SELECT id FROM photography_videos').all<{id:string}>(),videoIds=new Set(videos.results.map(row=>row.id));
 if([s.heroVideoId,...s.series.map(x=>x.videoId)].some(id=>id&&!videoIds.has(id)))return Response.json({error:'视频不存在，请重新上传。'},{status:400});
 return null;
}

export async function readPhotographySettings(){
 const row=env.DB?await env.DB.prepare("SELECT value FROM photography_settings WHERE id='main'").first<{value:string}>():null;
 return {settings:row?photographySettingsSchema.parse(JSON.parse(row.value)):structuredClone(defaultPhotographySettings),revision:row?await foodRevision(row.value):null,raw:row?.value??null};
}
export const readPublicPhotography=cache(async function readPublicPhotography(){
 const {settings}=await readPhotographySettings();
 if(env.DB){
  const pending=await env.DB.prepare("SELECT id FROM photography_video_jobs WHERE legacy=0 AND state!='ready'").all<{id:string}>();
  const hidden=new Set(pending.results.map(row=>row.id));
  if(settings.heroVideoId&&hidden.has(settings.heroVideoId))settings.heroVideoId=null;
  for(const series of settings.series)if(series.videoId&&hidden.has(series.videoId))series.videoId=null;
 }
 const rows=env.DB?await env.DB.prepare("SELECT id,title,date,detail,image_id FROM records WHERE kind='photo' AND published=1 AND image_id IS NOT NULL ORDER BY date DESC,created_at DESC").all<{id:string;title:string;date:string;detail:string;image_id:string}>():{results:[]};
 const photos:PublicPhoto[]=rows.results.map(row=>({id:row.id,title:row.title,date:row.date,category:'',tags:[],url:'/api/images/'+row.image_id}));
 const portfolio=publicPhotography(settings,photos);
 return {photos:portfolio.series.flatMap(s=>s.photos),portfolio};
});
