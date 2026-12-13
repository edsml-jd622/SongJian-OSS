import {uploadRequest} from '@/lib/video-upload';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>uploadRequest(request);
export const POST=(request:Request)=>uploadRequest(request);
