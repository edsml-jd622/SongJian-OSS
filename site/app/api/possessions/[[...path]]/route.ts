import { z } from 'zod';
import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { smallBody } from '@/lib/bridge';
import { parsePossessionRates } from '@/lib/possession-rates';
import { attachmentByteLimit,attachmentFilename,attachmentMimeTypes,possessionId,possessionInput,summarizePossession,validateTimeline,type PossessionAttachment,type PossessionInput } from '@/lib/possessions';
import { matchesAttachment, readFileBody } from '@/lib/file-body';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
const fail=(message:string,status:number)=>json({error:message},status);
const parts=(request:Request)=>new URL(request.url).pathname.split('/').slice(3).filter(Boolean);
const imageKey=(item:string,kind:string,id:string)=>'possessions/'+(kind==='cover'?'covers':'proofs')+'/'+item+'/'+id;
const attachmentKey=(item:string,file:string)=>'possessions/attachments/'+item+'/'+file;
const conflict=()=>fail('另一台设备已修改这件物品。请重新打开这件物品，再保存修改。',409);
const command=z.object({
 revision:z.number().int().nonnegative(),writeId:possessionId,item:possessionInput,importing:z.literal(true).optional(),editProfile:z.literal(true).optional(),
});
type Row={id:string;data:string;revision:number;write_id:string};

async function access(request:Request,write=false,browserFile=false) {
 const denied=await authorize(request,write);
 if(denied)return fail('无法访问此私人空间。',403);
 if(!browserFile&&request.headers.get('X-Private-Space')!==(currentSpace()?.id??'owner'))return fail('登录账号已改变，请刷新后继续。',409);
 const {DB:db,BUCKET:bucket}=env;
 return db&&bucket?{db,bucket}:fail('物品存储暂不可用。',503);
}

function payload(row:Row) {
 return {...JSON.parse(row.data),id:row.id,revision:row.revision};
}
function imageRoute(path:string[]) {
 return path.length===3&&(path[1]==='cover'||path[1]==='proof')&&possessionId.safeParse(path[0]).success&&possessionId.safeParse(path[2]).success;
}
function attachmentRoute(path:string[]) {
 return path.length===3&&path[1]==='attachment'&&possessionId.safeParse(path[0]).success&&possessionId.safeParse(path[2]).success;
}
export async function GET(request:Request) {
 const path=parts(request),image=imageRoute(path);
 const ctx=await access(request,false,image||attachmentRoute(path));if(ctx instanceof Response)return ctx;
 const {db,bucket}=ctx;
 if(!path.length){
  const rows=await db.prepare('SELECT summary FROM possessions ORDER BY id').all<{summary:string}>();
  return json(rows.results.map(row=>JSON.parse(row.summary)));
 }
 if(path.length===1&&path[0]==='rates'){
  try{
   const response=await fetch('https://api.frankfurter.dev/v2/rates?base=CNY&quotes=GBP,EUR,USD,HKD&providers=ECB',{
    signal:AbortSignal.timeout(5000),redirect:'manual',
    cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':21600,'400-599':0}},
   });
   if(!response.ok)throw Error('汇率服务异常。');
   return json(parsePossessionRates(await response.json()));
  }catch{return fail('暂时无法获取人民币汇率。',503);}
 }
 if(path.length===1&&path[0]==='export'){
  const rows=await db.prepare('SELECT id,data,revision FROM possessions ORDER BY id').all<Row>();
  return json(rows.results.map(payload));
 }
 if(attachmentRoute(path)){
  const [id,,fileId]=path;
  const saved=await db.prepare("SELECT json_extract(entry.value,'$.name') AS name,json_extract(entry.value,'$.mime') AS mime FROM possessions,json_each(data,'$.attachments') AS entry WHERE possessions.id=? AND json_extract(entry.value,'$.id')=?")
   .bind(id,fileId).first<Pick<PossessionAttachment,'name'|'mime'>>();
  const object=saved?await bucket.get(attachmentKey(id,fileId)):null;
  if(!saved||!object)return fail('未找到附件。',404);
  const filename=encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(attachmentFilename(saved.name,saved.mime)))).replace(/['()*]/g,character=>'%'+character.charCodeAt(0).toString(16));
  const preview=new URL(request.url).searchParams.get('preview')==='1';
  const disposition=preview?'inline':'attachment';
  // The native PDF viewer needs an unsandboxed document. The stored MIME and nosniff stay enforced.
  const policy=preview&&saved.mime==='application/pdf'?"default-src 'none'; frame-ancestors 'none'":"default-src 'none'; sandbox";
  return new Response(object.body,{headers:{
   ...headers,'Content-Type':saved.mime,'Content-Disposition':disposition+"; filename*=UTF-8''"+filename,
   'Content-Length':String(object.size),'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':policy,
  }});
 }
 if(image){
  const [id,kind,attachment]=path;
  const field=kind==='cover'?'$.cover':'$.care.proof';
  const row=await db.prepare('SELECT id FROM possessions WHERE id=? AND json_extract(data,?)=?').bind(id,field,attachment).first();
  const object=row?await bucket.get(imageKey(id,kind,attachment)):null;
  return object?new Response(object.body,{headers:{...headers,'Content-Type':'image/jpeg','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}}):fail('未找到物品照片。',404);
 }
 if(path.length!==1||!possessionId.safeParse(path[0]).success)return fail('未找到物品。',404);
 const row=await db.prepare('SELECT id,data,revision FROM possessions WHERE id=?').bind(path[0]).first<Row>();
 return row?json(payload(row)):fail('未找到物品。',404);
}

export async function PUT(request:Request) {
 const ctx=await access(request,true);if(ctx instanceof Response)return ctx;
 const {db,bucket}=ctx,path=parts(request),id=path[0];
 if(imageRoute(path))return upload(request,bucket,id,path[1],path[2]);
 if(attachmentRoute(path))return uploadAttachment(request,bucket,id,path[2]);
 if(path.length!==1||!possessionId.safeParse(id).success)return fail('物品编号无效。',400);
 let input;
 try{input=command.parse(await smallBody(request,1000000));}catch{return fail('请检查名称、日期、金额或使用记录。',400);}
 const {revision,writeId,importing,editProfile}=input;
 const old=await db.prepare('SELECT id,data,revision,write_id FROM possessions WHERE id=?').bind(id).first<Row>();
 const before=old?JSON.parse(old.data) as PossessionInput:null;
 // Older clients post a full record without the new profile fields. Only the item editor replaces them.
 const item=before&&!importing
  ? possessionInput.parse({
   ...input.item,
   ...(!editProfile?{pinned:before.pinned,trackingSince:before.trackingSince,care:before.care}:{}),
   attachments:editProfile?(input.item.attachments??before.attachments):before.attachments,
  })
  : input.item;
 if(item.attachments&&(!before||editProfile))item.attachments=item.attachments.map(file=>({...file,name:attachmentFilename(file.name,file.mime)}));
 const problem=validateTimeline(item);
 if(problem)return fail(problem,400);
 if(importing&&(revision!==0||item.cover||item.care?.proof||item.attachments?.length))return fail('导入只能新建条目。',400);
 const data=JSON.stringify(item);
 if(old?.write_id===writeId && old.data===data)return json({item:payload(old),duplicate:false});
 if(old&&importing)return json({duplicate:true});
 if((old?.revision??0)!==revision)return conflict();
 if(before&&before.currency!==item.currency)return fail('已保存的物品需沿用原币种。',400);
 if(item.cover&&item.cover!==before?.cover&&!await bucket.head(imageKey(id,'cover',item.cover)))return fail('照片未上传完成。',400);
 const proof=item.care?.proof;
 if(proof&&proof!==before?.care?.proof&&!await bucket.head(imageKey(id,'proof',proof)))return fail('购买凭证未上传完成。',400);
 const existing=new Map(before?.attachments?.map(file=>[file.id,file]));
 const staged=(item.attachments??[]).filter(file=>{
  const previous=existing.get(file.id);
  return !previous||file.size!==previous.size||file.mime!==previous.mime;
 });
 const objects=await Promise.all(staged.map(file=>bucket.head(attachmentKey(id,file.id))));
 if(staged.some((file,index)=>objects[index]?.size!==file.size||objects[index]?.httpMetadata?.contentType!==file.mime))
  return fail('附件未上传完成或文件信息有误。',400);
 const next=revision+1,summary=JSON.stringify(summarizePossession(item,id,next));
 const query=revision
  ? db.prepare('UPDATE possessions SET data=?,summary=?,revision=?,write_id=? WHERE id=? AND revision=?').bind(data,summary,next,writeId,id,revision)
  : db.prepare('INSERT INTO possessions(id,data,summary,revision,write_id) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,data,summary,next,writeId);
 if(!(await query.run()).meta.changes){
  const winner=await db.prepare('SELECT id,data,revision,write_id FROM possessions WHERE id=?').bind(id).first<Row>();
  if(winner?.write_id===writeId&&winner.data===data)return json({item:payload(winner),duplicate:false});
  if(winner&&importing)return json({duplicate:true});
  return conflict();
 }
 return json({item:{...item,id,revision:next},duplicate:false},revision?200:201);
}

const jpeg=(bytes:Uint8Array)=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255;

async function upload(request:Request,bucket:R2Bucket,id:string,kind:string,attachment:string) {
 if(request.headers.get('Content-Type')!=='image/jpeg')return fail('请选择有效的照片。',400);
 const data=await readFileBody(request,2*1024*1024,fail);
 if(data instanceof Response)return data;
 if(!jpeg(new Uint8Array(data)))return fail('照片格式无效。',400);
 // An upload ID is immutable. Retrying a failed response must not replace committed image bytes.
 await bucket.put(imageKey(id,kind,attachment),data,{httpMetadata:{contentType:'image/jpeg'},onlyIf:{etagDoesNotMatch:'*'}});
 return json({ok:true});
}

async function uploadAttachment(request:Request,bucket:R2Bucket,id:string,fileId:string) {
 const mime=attachmentMimeTypes.find(value=>value===request.headers.get('Content-Type'));
 if(!mime)return fail('附件支持 PDF、JPG、PNG 或 WebP。',400);
 const data=await readFileBody(request,attachmentByteLimit,fail);
 if(data instanceof Response)return data;
 if(!matchesAttachment(new Uint8Array(data),mime))return fail('文件内容与所选格式不符。',400);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),byte=>byte.toString(16).padStart(2,'0')).join('');
 const key=attachmentKey(id,fileId);
 const saved=await bucket.put(key,data,{httpMetadata:{contentType:mime},customMetadata:{digest},onlyIf:{etagDoesNotMatch:'*'}});
 if(!saved){
  const existing=await bucket.head(key);
  if(existing?.httpMetadata?.contentType!==mime||existing?.customMetadata?.digest!==digest)return fail('该附件编号已被使用，请重新选择文件。',409);
 }
 return json({ok:true});
}

export async function DELETE(request:Request) {
 const ctx=await access(request,true);if(ctx instanceof Response)return ctx;
 const path=parts(request),revision=Number(new URL(request.url).searchParams.get('revision'));
 if(path.length!==1||!possessionId.safeParse(path[0]).success||!Number.isSafeInteger(revision)||revision<1)return fail('物品版本无效。',400);
 const result=await ctx.db.prepare('DELETE FROM possessions WHERE id=? AND revision=?').bind(path[0],revision).run();
 return result.meta.changes?json({ok:true}):conflict();
}
