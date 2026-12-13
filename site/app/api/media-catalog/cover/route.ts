import { authorize } from '@/lib/owner';
import { catalogCoverPath,catalogOrigin } from '@/lib/media-library';

export const dynamic='force-dynamic';
const notFound=()=>new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
const imageTypes=new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif']);
const maxBytes=5*1024*1024;

export async function GET(request: Request) {
 const denied=await authorize(request); if(denied)return denied;
 const path=new URL(request.url).searchParams.get('path')??'';
 if(path.length>250 || !catalogCoverPath.test(path))return notFound();
 try {
  const response=await fetch(new URL(path,catalogOrigin),{redirect:'manual',signal:AbortSignal.timeout(6500)});
  const mime=response.headers.get('Content-Type')?.split(';')[0]??'';
  if (!response.ok || !imageTypes.has(mime) || !response.body || Number(response.headers.get('Content-Length'))>maxBytes) {
   void response.body?.cancel().catch(()=>{});
   return notFound();
  }
  let size=0;
  const body=response.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
   transform(chunk,controller) {
    size+=chunk.byteLength;
    if(size>maxBytes)controller.error(Error('Cover exceeds size limit'));
    else controller.enqueue(chunk);
   },
  }));
  return new Response(body,{headers:{
   'Content-Type':mime,'Cache-Control':'private, max-age=1800','X-Content-Type-Options':'nosniff',
   'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox",
  }});
 } catch{return notFound();}
}
