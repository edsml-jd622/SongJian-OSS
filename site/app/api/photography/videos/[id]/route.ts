import {env} from '@/lib/space-env';
import {authorizedVideo,videoMediaResponse} from '@/lib/photography-video-server';
export const dynamic='force-dynamic';
async function serve(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params,file=await authorizedVideo(id);
 if(!file||!env.BUCKET)return new Response('Not found',{status:404,headers:{'Cache-Control':'private, no-store'}});
 const lite=new URL(request.url).searchParams.get('quality')==='lite';
 const keys=lite?[file.key+'/lite',file.key+'/display']:[file.key+'/display'];
 for(const key of keys){const meta=await env.BUCKET.head(key);if(meta)return videoMediaResponse(request,key,'video/mp4',file.published,meta);}
 return videoMediaResponse(request,file.key,file.mime,file.published);
}
export const GET=serve;export const HEAD=serve;
