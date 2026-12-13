import { env } from '@/lib/space-env';
import { z } from 'zod';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { mealPresetSchema } from '@/lib/food-editing';
import { compositionSchema, mealEntrySchema, foodRevision, legacyEntries } from '@/lib/meal-composition';
import { mealSchema } from '@/lib/meal';
import { recordRevision, type LifeRecord } from '@/lib/record';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 if (!env.DB) return Response.json({ error: '数据库不可用。' }, { status: 503 });
 const rows = await env.DB.prepare('SELECT id,value FROM meal_presets ORDER BY created_at DESC,id').all<{id:string;value:string}>();
 return Response.json(await Promise.all(rows.results.map(async row => ({id:row.id,...JSON.parse(row.value),revision:await foodRevision(row.value)}))), {headers:{'Cache-Control':'private, no-store'}});
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 if (!env.DB) return Response.json({ error: '数据库不可用。' }, { status: 503 });
 const parsed = z.union([
  z.object({ id:z.string().uuid(), recordId:z.string().uuid(), expected:z.string().regex(/^[a-f0-9]{64}$/), name:z.string().trim().min(1).max(100) }).strict(),
  z.object({ id:z.string().uuid(), name:z.string().trim().min(1).max(100), entries:z.array(mealEntrySchema).min(1).max(30) }).strict(),
 ]).safeParse(await smallBody(request).catch(()=>null));
 if (!parsed.success) return Response.json({error:'请填写套餐名称并选择餐食。'},{status:400});
 if('entries' in parsed.data && !mealPresetSchema.safeParse({name:parsed.data.name,entries:parsed.data.entries}).success)return Response.json({error:'套餐数量或营养超过上限。'},{status:400});
 const current=await env.DB.prepare('SELECT value FROM meal_presets WHERE id=?').bind(parsed.data.id).first<{value:string}>();
 // A repeated create ID is a replay, not an overwrite, even after its source changes.
 if(current){
  if('entries' in parsed.data && JSON.stringify(mealPresetSchema.parse({name:parsed.data.name,entries:parsed.data.entries}))!==current.value)return Response.json({error:'套餐已保存且内容不同，请刷新后编辑。'},{status:409});
  return Response.json({id:parsed.data.id,...JSON.parse(current.value),revision:await foodRevision(current.value)});
 }
 let sourceEntries;
 if('entries' in parsed.data) sourceEntries=parsed.data.entries;
 else {
 const row = await env.DB.prepare("SELECT title,date,status,detail,published FROM records WHERE id=? AND kind='meal'").bind(parsed.data.recordId).first<Pick<LifeRecord,'title'|'date'|'status'|'detail'|'published'>>();
 if (!row) return Response.json({error:'餐食不存在。'},{status:404});
 if(await recordRevision(row)!==parsed.data.expected)return Response.json({error:'餐食已更新，请重新打开后收藏。'},{status:409});
 const detail=JSON.parse(row.detail), legacy=mealSchema.safeParse(detail.analysis);
 const composition=compositionSchema.safeParse(detail.composition?{version:1,entries:detail.composition.entries,analysisImageIds:[]}:legacy.success?{version:1,entries:legacyEntries(legacy.data),analysisImageIds:[]}:null);
 sourceEntries=composition.success?composition.data.entries:[];
 }
 const preset=mealPresetSchema.safeParse({name:parsed.data.name,entries:sourceEntries});
 if(!preset.success)return Response.json({error:'这餐还没有可收藏的食物。'},{status:400});
 const value=JSON.stringify(preset.data);
 const result=await env.DB.prepare('INSERT INTO meal_presets(id,value,created_at) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING').bind(parsed.data.id,value,new Date().toISOString()).run();
 if(!result.meta.changes)return Response.json({error:'套餐已保存，请刷新食物库。'},{status:409});
 return Response.json({id:parsed.data.id,...preset.data,revision:await foodRevision(value)},{status:201});
}
export async function PATCH(request: Request) {
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB)return Response.json({error:'数据库不可用。'},{status:503});
 const parsed=z.object({id:z.string().uuid(),expected:z.string().regex(/^[a-f0-9]{64}$/),name:z.string().trim().min(1).max(100),entries:z.array(mealEntrySchema).min(1).max(30).optional()}).strict().safeParse(await smallBody(request).catch(()=>null));
 if(!parsed.success)return Response.json({error:'套餐名称无效。'},{status:400});
 const row=await env.DB.prepare('SELECT value FROM meal_presets WHERE id=?').bind(parsed.data.id).first<{value:string}>();
 if(!row)return Response.json({error:'套餐不存在。'},{status:404});
 if(await foodRevision(row.value)!==parsed.data.expected)return Response.json({error:'套餐已更新，请重新打开。'},{status:409});
 const preset=mealPresetSchema.safeParse({name:parsed.data.name,entries:parsed.data.entries??JSON.parse(row.value).entries});
 if(!preset.success)return Response.json({error:'请保留 1–30 项食物，并检查数量及营养上限。'},{status:400});
 const value=JSON.stringify(preset.data);
 const result=await env.DB.prepare('UPDATE meal_presets SET value=? WHERE id=? AND value=?').bind(value,parsed.data.id,row.value).run();
 if(!result.meta.changes)return Response.json({error:'套餐已更新，请重新打开。'},{status:409});
 return Response.json({id:parsed.data.id,...JSON.parse(value),revision:await foodRevision(value)});
}
export async function DELETE(request: Request) {
 const denied=await authorize(request,true);if(denied)return denied;
 if(!env.DB)return Response.json({error:'数据库不可用。'},{status:503});
 const parsed=z.object({id:z.string().uuid()}).strict().safeParse(await smallBody(request).catch(()=>null));
 if(!parsed.success)return Response.json({error:'套餐编号无效。'},{status:400});
 await env.DB.prepare('DELETE FROM meal_presets WHERE id=?').bind(parsed.data.id).run();return Response.json({ok:true});
}
