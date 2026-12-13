import {readSharedDay,shareJson} from '@/lib/daily-share-server';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params,value=await readSharedDay(id);
 return value?shareJson(value):shareJson({error:'分享不存在、已撤销或已过期。'},404);
}
