import { env } from '@/lib/space-env';
import { z } from 'zod';
import { authorizeOwner as authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { photographySettingsSchema } from '@/lib/photography';
import { readPhotographySettings, validatePhotographyLinks } from '@/lib/photography-server';
import { foodRevision } from '@/lib/meal-composition';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const denied=await authorize(request);if(denied)return denied;
 if(!env.DB)return Response.json({error:'数据库不可用。'},{status:503});
 const {settings,revision}=await readPhotographySettings();
 const photos=await env.DB.prepare("SELECT id,title,date,published,image_id FROM records WHERE kind='photo' AND image_id IS NOT NULL ORDER BY date DESC,created_at DESC").all();
 return Response.json({settings,revision,photos:photos.results},{headers:{'Cache-Control':'private, no-store'}});
}
export async function PUT(request:Request){
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB)return Response.json({error:'数据库不可用。'},{status:503});
 const parsed=z.object({settings:photographySettingsSchema,expected:z.string().regex(/^[a-f0-9]{64}$/).nullable()}).strict().safeParse(await smallBody(request).catch(()=>null));
 if(!parsed.success)return Response.json({error:'请检查标题、系列和照片数量；最多30个系列，每系列600张。'},{status:400});
 const {revision,raw}=await readPhotographySettings();if(parsed.data.expected!==revision)return Response.json({error:'设置已在其他页面更新，请重新加载后编辑。'},{status:409});
 const s=parsed.data.settings;
 const invalid=await validatePhotographyLinks(env.DB,s);
 if(invalid)return invalid;
 const value=JSON.stringify(s);
 const result=raw===null?await env.DB.prepare("INSERT INTO photography_settings(id,value) VALUES('main',?) ON CONFLICT(id) DO NOTHING").bind(value).run():await env.DB.prepare("UPDATE photography_settings SET value=? WHERE id='main' AND value=?").bind(value,raw).run();
 if(!result.meta.changes)return Response.json({error:'保存冲突，请重新加载。'},{status:409});
 return Response.json({revision:await foodRevision(value)});
}
