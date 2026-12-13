import { env } from '@/lib/space-env';
import { smallBody } from '@/lib/bridge';
import { authorizeFoodLabelBridge } from '@/lib/food-label-bridge-auth';
import { labelBridge } from '@/lib/food-label-jobs';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{action:string}>}){
 const denied=await authorizeFoodLabelBridge(request);if(denied)return denied;
 if(!env.DB || !env.BUCKET)return Response.json({error:'识别服务不可用。'},{status:503});
 const data=await smallBody(request).catch(()=>null);
 if(!data || typeof data!=='object' || Array.isArray(data))return Response.json({error:'请求格式无效。'},{status:400});
 return labelBridge((await params).action,data,{db:env.DB,bucket:env.BUCKET});
}
