import {authorize} from '@/lib/owner';
import {smallBody} from '@/lib/bridge';
import {shareSelection} from '@/lib/daily-share';
import {previewDailyShare,shareJson} from '@/lib/daily-share-server';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 const input=shareSelection.safeParse(await smallBody(request).catch(()=>null));
 if(!input.success)return shareJson({error:'请选择日期和 1–60 条不重复的记录。'},400);
 try{return shareJson(await previewDailyShare(input.data));}
 catch{return shareJson({error:'记录已变化、尚未同步或内容过长，请重新选择并预览。'},409);}
}
