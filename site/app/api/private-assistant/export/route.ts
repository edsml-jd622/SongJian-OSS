import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { financeMonth } from '@/lib/finance';
import { exportPossessionsCsv } from '@/lib/possessions-csv';
import type { Possession } from '@/lib/possessions';
import { GET as finance } from '@/app/api/finance/route';
import { GET as possessions } from '@/app/api/possessions/[[...path]]/route';

export const dynamic = 'force-dynamic';

export async function GET(request:Request) {
 const denied=await authorize(request);
 if (denied) return denied;
 const {searchParams}=new URL(request.url);
 const kind=searchParams.get('kind');
 const month=financeMonth.safeParse(searchParams.get('month')).data;
 const headers=new Headers(request.headers);
 headers.set('X-Private-Space',currentSpace()?.id??'owner');
 const internal=(path:string)=>new Request(new URL(path,request.url),{headers});
 let response:Response;
 let filename:string;
 let csv=false;
 if (kind==='finance' && month) {
  response=await finance(internal('/api/finance?view=export&month='+month));
  filename='songjian-ledger-'+month+'.json';
 } else if (kind==='subscriptions') {
  response=await finance(internal('/api/finance?view=subscriptions'));
  filename='songjian-subscriptions.json';
 } else if (kind==='possessions') {
  response=await possessions(internal('/api/possessions/export'));
  filename='songjian-possessions.csv';
  csv=true;
 } else {
  return Response.json({error:'请选择有效的导出类型和月份。'},{status:400});
 }
 if (!response.ok) return response;
 const body=csv?'\ufeff'+exportPossessionsCsv(await response.json<Possession[]>()):response.body;
 return new Response(body,{headers:{
  'Content-Type':csv?'text/csv; charset=utf-8':'application/json; charset=utf-8',
  'Content-Disposition':'attachment; filename="'+filename+'"',
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 }});
}
