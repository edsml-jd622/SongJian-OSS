import { env } from '@/lib/space-env';
import { z } from 'zod';
import { authorizeOwner as authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { readPhotographySettings } from '@/lib/photography-server';
import { foodRevision } from '@/lib/meal-composition';
import { withoutPhotographyImage } from '@/lib/photography';
export const dynamic='force-dynamic';
const revision=z.string().regex(/^[a-f0-9]{64}$/);
const input=z.object({id:z.string().uuid(),albumId:z.string().uuid(),imageId:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v);return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;}),published:z.boolean(),expected:revision}).strict();
export async function POST(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB)return Response.json({error:'数据库不可用。'},{status:503});
 const parsed=input.safeParse(await smallBody(request).catch(()=>null));if(!parsed.success)return Response.json({error:'请选择专辑、照片和有效日期。'},{status:400});
 const d=parsed.data,{settings,raw,revision:current}=await readPhotographySettings();
 // Retry of a completed item must not add a second photograph after a lost response.
 const existing=await env.DB.prepare("SELECT image_id FROM records WHERE id=? AND kind='photo'").bind(d.id).first<{image_id:string}>();
 if(existing)return existing.image_id===d.imageId?Response.json({id:d.id,revision:current,replayed:true}):Response.json({error:'上传编号冲突。'},{status:409});
 if(raw===null||current!==d.expected)return Response.json({error:'专辑已更新，请重新加载后继续上传。'},{status:409});
 const album=settings.series.find(s=>s.id===d.albumId);if(!album)return Response.json({error:'专辑不存在。'},{status:400});
 if(album.photoIds.length>=600)return Response.json({error:'每个专辑最多600张照片。'},{status:400});
 const file=await env.DB.prepare('SELECT id FROM files WHERE id=? AND NOT EXISTS (SELECT 1 FROM records WHERE image_id=?)').bind(d.imageId,d.imageId).first();
 if(!file)return Response.json({error:'图片不存在或已用于其他记录，请重新上传。'},{status:400});
 album.photoIds.push(d.id);const value=JSON.stringify(settings);
 if(new TextEncoder().encode(value).byteLength>64000)return Response.json({error:'摄影设置已达容量上限。'},{status:400});
 const results=await env.DB.batch([
  env.DB.prepare("UPDATE photography_settings SET value=? WHERE id='main' AND value=? AND EXISTS(SELECT 1 FROM files WHERE id=?) AND NOT EXISTS(SELECT 1 FROM records WHERE image_id=?)").bind(value,raw,d.imageId,d.imageId),
  env.DB.prepare("INSERT INTO records(id,kind,title,date,status,detail,image_id,published,created_at) SELECT ?,'photo',printf('%06d',COALESCE((SELECT MAX(CAST(title AS INTEGER)) FROM records WHERE kind='photo'),0)+1),?,'已完成','{}',?,?,? WHERE EXISTS(SELECT 1 FROM photography_settings WHERE id='main' AND value=?)").bind(d.id,d.date,d.imageId,Number(d.published),new Date().toISOString(),value),
 ]);
 if(!results[0].meta.changes)return Response.json({error:'专辑已更新，请重新加载后继续上传。'},{status:409});
 return Response.json({id:d.id,revision:await foodRevision(value)},{status:201});
}
export async function DELETE(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB)return Response.json({error:'数据库不可用。'},{status:503});
 const parsed=z.object({id:z.string().uuid(),expected:revision}).strict().safeParse(await smallBody(request).catch(()=>null));if(!parsed.success)return Response.json({error:'删除参数无效。'},{status:400});
 const {settings,raw,revision:current}=await readPhotographySettings();if(raw===null||parsed.data.expected!==current)return Response.json({error:'专辑已更新，请重新加载。'},{status:409});
 const id=parsed.data.id;if(!settings.series.some(s=>s.photoIds.includes(id)))return Response.json({error:'照片不存在。'},{status:404});
 const value=JSON.stringify(withoutPhotographyImage(settings,id)),result=await env.DB.batch([
  env.DB.prepare("UPDATE photography_settings SET value=? WHERE id='main' AND value=?").bind(value,raw),
  env.DB.prepare("DELETE FROM records WHERE id=? AND kind='photo' AND EXISTS(SELECT 1 FROM photography_settings WHERE id='main' AND value=?)").bind(id,value),
 ]);
 if(!result[0].meta.changes)return Response.json({error:'专辑已更新，请重新加载。'},{status:409});
 return Response.json({revision:await foodRevision(value)});
}
