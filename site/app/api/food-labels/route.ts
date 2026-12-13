import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { createLabel } from '@/lib/food-label-jobs';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB || !env.BUCKET)return Response.json({error:'识别服务不可用。'},{status:503});
 return createLabel(request,{db:env.DB,bucket:env.BUCKET});
}
