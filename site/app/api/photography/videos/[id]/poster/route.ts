import {env} from '@/lib/space-env';
import {imageSize} from 'image-size';
import {z} from 'zod';
import {authorizeOwner as authorize} from '@/lib/owner';
import {authorizedVideo,videoMediaResponse} from '@/lib/photography-video-server';
type Context={params:Promise<{id:string}>};
export const dynamic='force-dynamic';
async function serve(request:Request,context:Context){
 const {id}=await context.params,file=await authorizedVideo(id);
 if(!file)return new Response('Not found',{status:404,headers:{'Cache-Control':'private, no-store'}});
 if(new URL(request.url).searchParams.get('quality')==='lite'&&env.BUCKET){const key=file.key+'/poster-lite',meta=await env.BUCKET.head(key);if(meta)return videoMediaResponse(request,key,'image/jpeg',file.published,meta);}
 return videoMediaResponse(request,file.key+'/poster','image/jpeg',file.published);
}export const GET=serve;export const HEAD=serve;
export async function PUT(request:Request,{params}:Context){
 const denied=await authorize(request,true);if(denied)return denied;
 const {id}=await params;
 if(!z.string().uuid().safeParse(id).success||!env.DB||!env.BUCKET)return new Response('Not found',{status:404});
 const file=await env.DB.prepare('SELECT key FROM photography_videos WHERE id=?').bind(id).first<{key:string}>();
 if(!file)return new Response('Not found',{status:404});
 const max=512*1024;
 if(request.headers.get('content-type')!=='image/jpeg')return Response.json({error:'请使用JPEG视频封面。'},{status:400});
 if(Number(request.headers.get('content-length'))>max)return Response.json({error:'视频封面过大。'},{status:413});
 const reader=request.body?.getReader();if(!reader)return new Response('Missing image',{status:400});
 const parts:Uint8Array<ArrayBuffer>[]= [];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return new Response('Image too large',{status:413});}parts.push(new Uint8Array(value));}
 const bytes=new Uint8Array(await new Blob(parts).arrayBuffer());
 try{const dimensions=imageSize(bytes);if(dimensions.type!=='jpg'||!dimensions.width||!dimensions.height||Math.max(dimensions.width,dimensions.height)>1920)throw Error();}
 catch{return Response.json({error:'视频封面无效。'},{status:400});}
 await env.BUCKET.put(file.key+'/poster',bytes,{httpMetadata:{contentType:'image/jpeg'}});
 return Response.json({ok:true});
}
