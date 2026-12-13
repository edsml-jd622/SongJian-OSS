import {uploadRequest} from '@/lib/video-upload';
export const dynamic='force-dynamic';
async function serve(request:Request,{params}:{params:Promise<{id:string}>}){return uploadRequest(request,(await params).id);}
export const GET=serve;export const PUT=serve;export const POST=serve;
