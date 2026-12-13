import {videoBridge} from '@/lib/video-storage-bridge';
export const dynamic='force-dynamic';
type Context={params:Promise<{action:string}>};
export async function GET(request:Request,{params}:Context){return videoBridge(request,(await params).action);}
export const POST=GET;
export const PUT=GET;
