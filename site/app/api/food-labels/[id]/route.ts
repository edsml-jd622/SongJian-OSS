import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { cancelLabel, labelStatus, labelId } from '@/lib/food-label-jobs';
export const dynamic='force-dynamic';
async function handle(request:Request,params:Promise<{id:string}>,write:boolean){
 const denied=await authorize(request,write);if(denied)return denied;
 const id=labelId.safeParse((await params).id);
 if(!id.success)return Response.json({error:'识别编号无效。'},{status:400});
 if(!env.DB || !env.BUCKET)return Response.json({error:'识别服务不可用。'},{status:503});
 return write?cancelLabel(id.data,{db:env.DB,bucket:env.BUCKET}):labelStatus(id.data,{db:env.DB,bucket:env.BUCKET});
}
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){return handle(request,params,false);}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){return handle(request,params,true);}
