import {videoStatus} from '@/lib/video-upload';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return videoStatus(request,(await params).id);}
