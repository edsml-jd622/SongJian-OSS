import {env} from '@/lib/space-env';
import {z} from 'zod';
import {getRequestExecutionContext} from 'vinext/shims/request-context';
import {isOwner} from '@/lib/owner';
import {readPhotographySettings} from './photography-server';
import {byteRange,videoIsPublic} from './photography';

export async function authorizedVideo(id:string){
 if(!z.string().uuid().safeParse(id).success||!env.DB||!env.BUCKET)return null;
 const [{settings},ids,file]=await Promise.all([
  readPhotographySettings(),
  env.DB.prepare("SELECT id FROM records WHERE kind='photo' AND published=1 AND image_id IS NOT NULL").all<{id:string}>(),
  env.DB.prepare('SELECT v.key,v.mime,v.bytes,j.state,j.legacy FROM photography_videos v LEFT JOIN photography_video_jobs j ON j.id=v.id WHERE v.id=?').bind(id).first<{key:string;mime:string;bytes:number;state:string|null;legacy:number|null}>(),
 ]);
 if(!file)return null;
 if(file.legacy===0&&file.state!=='ready')return null;
 const published=videoIsPublic(settings,id,new Set(ids.results.map(row=>row.id)));
 if(!published&&!(await isOwner()))return null;
 return {...file,published};
}

// The full-body cache is internal. The caller MUST check live permission first.
// Client responses stay private/no-store so edge hits never bypass that check.
export async function videoMediaResponse(request:Request,key:string,mime:string,published:boolean,knownMeta?:R2Object){
 const bucket=env.BUCKET;if(!bucket)return new Response('Not found',{status:404});
 const meta=knownMeta??await bucket.head(key);
 if(!meta)return new Response('Not found',{status:404,headers:{'Cache-Control':'private, no-store'}});
 const size=meta.size,etag=meta.httpEtag;
 const rangeValue=request.headers.get('if-range')&&request.headers.get('if-range')!==etag?null:request.headers.get('range');
 const range=byteRange(rangeValue,size);
 const headers=new Headers({'Content-Type':mime,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','ETag':etag});
 if(range==='invalid'){headers.set('Content-Range','bytes */'+size);return new Response(null,{status:416,headers});}
 if(range)headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${size}`);
 headers.set('Content-Length',String(range?range.length:size));
 if(request.method==='HEAD')return new Response(null,{status:range?206:200,headers});
 const cache=published&&size<=8*1024*1024?(caches as CacheStorage&{default:Cache}).default:null;
 // A new object ETag creates a new key, including poster replacements.
 const cacheUrl=new URL('/__internal-video-cache/v2/'+encodeURIComponent(key),request.url);cacheUrl.searchParams.set('etag',etag);
 const cacheKey=new Request(cacheUrl),matchKey=new Request(cacheUrl,{headers:range?{Range:`bytes=${range.offset}-${range.offset+range.length-1}`}:{}});
 if(cache){
  try{const hit=await cache.match(matchKey);if(hit&&hit.status===(range?206:200)){headers.set('X-Video-Cache','HIT');return new Response(hit.body,{status:hit.status,headers});}}catch{/* Cache failure must not stop playback. */}
 }
 const object=await bucket.get(key,range?{range}:undefined);
 if(!object)return new Response('Not found',{status:404,headers:{'Cache-Control':'private, no-store'}});
 headers.set('X-Video-Cache',cache?'MISS':'BYPASS');
 const response=new Response(object.body,{status:range?206:200,headers});
 if(cache){
  const cachedHeaders=new Headers({'Content-Type':mime,'Content-Length':String(size),'Cache-Control':'public, max-age=86400','ETag':etag});
  // Cache API cannot store 206. Warm a full copy without delaying the range.
  const full=range?null:response.clone();
  const store=(async()=>{const body=full?.body??(await bucket.get(key))?.body;if(body)await cache.put(cacheKey,new Response(body,{headers:cachedHeaders}));})().catch(()=>{});
  const context=getRequestExecutionContext();if(context)context.waitUntil(store);else await store;
 }
 return response;
}
