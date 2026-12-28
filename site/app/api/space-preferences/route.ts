import {z} from 'zod';
import {env} from '@/lib/space-env';
import {authorize} from '@/lib/owner';
import {currentSpace} from '@/lib/space-context.mjs';
import {smallBody} from '@/lib/bridge';
export const dynamic='force-dynamic';

const moduleName=z.enum(['overview','meal','fitness','journal','library','possessions','finance','subscriptions','travel','pets','schedule','photo']);
const list=z.array(moduleName).max(12).refine(a=>new Set(a).size===a.length);
const expected=z.string().uuid().nullable();
const edit=z.discriminatedUnion('name',[
 z.object({name:z.literal('theme'),value:z.enum(['songjian','animal-island','hyrule','shinobi','grand-line']),expected}).strict(),
 z.object({name:z.literal('language'),value:z.enum(['zh-CN','en']),expected}).strict(),
 z.object({name:z.literal('motion'),value:z.boolean(),expected}).strict(),
 z.object({name:z.literal('navigation'),value:z.object({
  mode:z.enum(['scroll','compact']),order:list,hidden:list.refine(a=>!a.includes('overview')),
  pinned:list.refine(a=>a[0]==='overview'&&a.length<=5)
 }).strict(),expected}).strict()
]);
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function access(request:Request,write=false){
 const denied=await authorize(request,write);
 if(denied)return denied;
 const space=currentSpace();
 if(!space||space.id!==request.headers.get('x-private-space'))return reply({error:'账号已更改，请刷新页面。'},403);
 if(!env.DB)return reply({error:'暂时无法同步。'},503);
}
export async function GET(request:Request){
 const denied=await access(request);if(denied)return denied;
 const rows=await env.DB!.prepare('SELECT name,value,revision FROM space_preferences').all<{name:string;value:string;revision:string}>();
 return reply(Object.fromEntries(rows.results.map(row=>[row.name,{value:JSON.parse(row.value),revision:row.revision}])));
}
export async function POST(request:Request){
 const denied=await access(request,true);if(denied)return denied;
 const data=edit.safeParse(await smallBody(request,4096).catch(()=>null));
 if(!data.success)return reply({error:'偏好格式无效。'},400);
 const {name,value,expected}=data.data;
 const revision=crypto.randomUUID();
 const stmt=expected===null
  ?env.DB!.prepare('INSERT INTO space_preferences(name,value,revision) VALUES(?,?,?) ON CONFLICT(name) DO NOTHING').bind(name,JSON.stringify(value),revision)
  :env.DB!.prepare('UPDATE space_preferences SET value=?,revision=? WHERE name=? AND revision=?').bind(JSON.stringify(value),revision,name,expected);
 const result=await stmt.run();
 return result.meta.changes===1?reply({revision}):reply({error:'其他设备已修改此偏好。'},409);
}
