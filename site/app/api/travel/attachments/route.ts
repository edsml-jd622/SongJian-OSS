import { withAttachmentWrite } from '@/lib/assistant-attachment-holds';
import { planDatabase, getTravelPlan, planError, planJson } from '@/lib/travel-plan-data';
import { planId } from '@/lib/travel-plan';
import { env } from '@/lib/space-env';
import { listPrivateFiles, putPrivateFile, readPrivateFile } from '@/lib/private-file-storage';

export const dynamic = 'force-dynamic';

async function access(request: Request, write = false) {
 const params = new URL(request.url).searchParams;
 const inline = !write && params.get('inline') === '1' && !!params.get('file');
 const db = await planDatabase(request, write, inline);
 if (db instanceof Response) return db;
 const trip = planId.safeParse(params.get('trip'));
 const file = params.get('file');
 if (!trip.success || (file !== null && !planId.safeParse(file).success)) return planError('旅行或附件编号无效。', 400);
 const plan = await getTravelPlan(db, trip.data);
 if (!plan) return planError('请先保存旅行计划。', 404);
 const bucket = env.BUCKET;
 if (!bucket) return planError('票券存储暂不可用。', 503);
 const prefix = 'travel/tickets/' + trip.data + '/';
 return { db,bucket, plan, file, params, prefix, inline };
}

async function linkedTickets(ctx:Exclude<Awaited<ReturnType<typeof access>>,Response>){
 const origins=new Map<string,Set<string>>();
 for(const day of ctx.plan.days) for(const stop of day.stops){
  if(!stop.locked||!stop.ticketSource) continue;
  const allowed=origins.get(stop.ticketSource)??new Set<string>();
  allowed.add(stop.id);origins.set(stop.ticketSource,allowed);
 }
 return (await Promise.all([...origins].map(async ([origin,stops])=>{
  const prefix='travel/tickets/'+origin+'/';
  if(!await getTravelPlan(ctx.db,origin))return [];
  return (await listPrivateFiles(ctx.bucket,prefix)).filter(file=>file.stop&&stops.has(file.stop))
   .map(file=>({prefix,file:{...file,linked:true as const}}));
 }))).flat();
}

export async function GET(request: Request) {
 const ctx = await access(request);
 if (ctx instanceof Response) return ctx;
 if(ctx.file){
  const local=await readPrivateFile(ctx.bucket,ctx.prefix+ctx.file,planError,ctx.inline);
  if(local.status!==404) return local;
  const inherited=(await linkedTickets(ctx)).find(row=>row.file.id===ctx.file);
  return inherited?readPrivateFile(ctx.bucket,inherited.prefix+ctx.file,planError,ctx.inline):local;
 }
 const files=await listPrivateFiles(ctx.bucket,ctx.prefix);
 const present=new Set(files.map(file=>file.id));
 return planJson([...files,...(await linkedTickets(ctx)).flatMap(({file})=>{
  if(present.has(file.id)) return [];
  present.add(file.id);return [file];
 })]);
}

export async function PUT(request: Request) {
 const ctx = await access(request, true);
 if (ctx instanceof Response) return ctx;
 return withAttachmentWrite(ctx.db,ctx.prefix,async()=>{
  if(!await getTravelPlan(ctx.db,ctx.plan.id))return planError('记录已删除。',404);
 const { bucket, plan, file, params, prefix } = ctx;
 if (!file) return planError('请选择 PDF、JPG、PNG 或 WebP 文件。', 400);
 const stop = params.get('stop') ?? '';
 const failure = await putPrivateFile(request, bucket, prefix + file, {
  filenameHeader: 'X-Travel-Filename', stop, fail: planError,
  beforeStore: () => stop && !plan.days.some(day => day.stops.some(item => item.id === stop)) ?
   planError('这项安排尚未保存或已移除，请选择其他安排。', 409) : undefined,
 });
 return failure ?? planJson({ ok: true });
 });
}

export async function DELETE(request: Request) {
 const ctx = await access(request, true);
 if (ctx instanceof Response) return ctx;
 return withAttachmentWrite(ctx.db,ctx.prefix,async()=>{
  if(!await getTravelPlan(ctx.db,ctx.plan.id))return planError('记录已删除。',404);
 if (!ctx.file) return planError('请选择要删除的附件。', 400);
 if(!(await ctx.bucket.head(ctx.prefix+ctx.file))&&(await linkedTickets(ctx)).some(row=>row.file.id===ctx.file)){
  return planError('引用的票券请在原行程管理。',409);
 }
 await ctx.bucket.delete(ctx.prefix + ctx.file);
 return planJson({ ok: true });
 });
}
