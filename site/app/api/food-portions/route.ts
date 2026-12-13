import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { portionSchema } from '@/lib/food-editing';
import { foodDefinitionSchema, fromLegacy } from '@/lib/meal-composition';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 if (!env.DB) return Response.json({ error: '数据库不可用。' }, { status: 503 });
 const rows = await env.DB.prepare('SELECT p.value FROM food_portions p INNER JOIN favorite_foods f ON f.id=p.food_id').all<{value: string}>();
 return Response.json(rows.results.map(row => JSON.parse(row.value)), { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 if (!env.DB) return Response.json({ error: '数据库不可用。' }, { status: 503 });
 const parsed = portionSchema.safeParse(await smallBody(request).catch(() => null));
 if (!parsed.success) return Response.json({ error: '食用数量须大于零且不超过 100000。' }, { status: 400 });
 const row = await env.DB.prepare('SELECT food FROM favorite_foods WHERE id=?').bind(parsed.data.foodId).first<{food:string}>();
 if (!row) return Response.json({ error: '食物已移出食物库，请重新选择。' }, { status: 404 });
 const raw = JSON.parse(row.food), definition = foodDefinitionSchema.safeParse(raw), food = definition.success ? definition.data : fromLegacy(raw);
 if (food.basis.unit !== parsed.data.unit) return Response.json({ error: '食物单位已更新，请重新打开。' }, { status: 409 });
 const result = await env.DB.prepare('INSERT INTO food_portions(food_id,value) SELECT id,? FROM favorite_foods WHERE id=? AND food=? ON CONFLICT(food_id) DO UPDATE SET value=excluded.value').bind(JSON.stringify(parsed.data), parsed.data.foodId, row.food).run();
 if (!result.meta.changes) return Response.json({ error: '食物已更新，请重新打开。' }, { status: 409 });
 return Response.json(parsed.data);
}
