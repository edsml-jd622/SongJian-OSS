import {z} from 'zod';
export const VIDEO_MAX_BYTES=1024*1024*1024;
export const VIDEO_PART_BYTES=8*1024*1024;
export const VIDEO_ARTIFACT_MAX=24*1024*1024;
export const videoMime=z.enum(['video/mp4','video/webm','video/quicktime']);
export const videoId=z.string().uuid(),videoSha=z.string().regex(/^[a-f0-9]{64}$/);
export function videoSignature(bytes:Uint8Array,mime:string){return mime==='video/webm'?bytes[0]===26&&bytes[1]===69&&bytes[2]===223&&bytes[3]===163:new TextDecoder().decode(bytes.subarray(4,8))==='ftyp';}
export class VideoError extends Error{constructor(public status:number,message:string){super(message);}}
export function videoJson(body:unknown,status=200){return Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});}
export function videoError(error:unknown){return error instanceof VideoError?videoJson({error:error.message},error.status):videoJson({error:'视频处理暂不可用，请稍后重试。'},503);}
