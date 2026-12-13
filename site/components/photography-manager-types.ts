import type {PhotographySettings} from '@/lib/photography';
export type ManagedPhoto={id:string;title:string;date:string;published:number;image_id:string};
export type PhotographyPayload={settings:PhotographySettings;revision:string;photos:ManagedPhoto[]};
export type PhotographyView='albums'|'home'|'photos'|'settings';
export type PhotographyRoute={view:PhotographyView;albumId?:string};
export function photographyRoute(search:string):PhotographyRoute {
 const params=new URLSearchParams(search),view=params.get('photoView'),albumId=params.get('photoAlbum');
 if(view==='home')return {view};
 if((view==='photos'||view==='settings')&&albumId&&/^[a-f0-9-]{36}$/i.test(albumId))return {view,albumId};
 return {view:'albums'};
}
export function photographyLocation(href:string,route:PhotographyRoute){
 const url=new URL(href);if(url.pathname==='/space')url.searchParams.set('section','photo');
 url.searchParams.set('photoView',route.view);if(route.albumId)url.searchParams.set('photoAlbum',route.albumId);else url.searchParams.delete('photoAlbum');return url;
}
