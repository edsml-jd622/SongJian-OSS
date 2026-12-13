import {preparation} from '@/lib/preparation';
import {recentPortions} from '@/lib/portion-suggestions';
import {env} from '@/lib/space-env';
import {barcodeValid,packaged} from '@/lib/basic-food';
import { getDb } from '@/db';
import { favoriteFoods, files } from '@/db/schema';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { foodSchema } from '@/lib/meal';
import { foodDefinitionSchema, fromLegacy, foodRevision } from '@/lib/meal-composition';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 const params=new URL(request.url).searchParams;
 if(params.has('barcode')){
  const code=params.get('barcode')!;
  if(!barcodeValid(code))return Response.json({error:'请核对条形码。'},{status:400});
  try{
   const res=await fetch('https://world.openfoodfacts.org/api/v2/product/'+code+'.json?fields=product_name,product_name_zh,brands,quantity,serving_size,nutriments',{redirect:'error',headers:{'User-Agent':'SongJian/1.0 ('+new URL(request.url).origin+')'},signal:AbortSignal.timeout(6500)});
   if(res.status!==404&&!res.ok)throw Error();
   const product=res.ok?(await res.json() as {product?:unknown}).product:null;
   const parsed=foodDefinitionSchema.safeParse(packaged(code,product));
   return parsed.success?Response.json(parsed.data):Response.json({error:'没有完整营养信息，可换个条码或手动添加。'},{status:404});
  }catch{return Response.json({error:'商品库暂时连不上，可重试或手动添加。'},{status:503})}
 }
 if(params.has('recent')&&env.DB){
  const {results}=await env.DB.prepare("SELECT detail FROM records WHERE kind='meal' ORDER BY date DESC,created_at DESC LIMIT 80").all<{detail:string}>();
  return Response.json(recentPortions(results),{headers:{'Cache-Control':'private, no-store'}});

 }
 const rows = await getDb().select().from(favoriteFoods).orderBy(desc(favoriteFoods.createdAt));
 const modern = new URL(request.url).searchParams.get('format') === 'units';
 const result = await Promise.all(rows.map(async row => {
  const raw = JSON.parse(row.food), parsed = foodDefinitionSchema.safeParse(raw);
  const definition = parsed.success ? parsed.data : fromLegacy(raw);
  if (!params.has("preparation")) delete definition.preparations;
  if (modern) return { id: row.id, food: definition, revision: await foodRevision(row.food) };
  if (!parsed.success) return { id: row.id, food: raw };
  if (definition.basis.unit !== 'g' || !definition.nutrition) return null;
  return { id: row.id, food: { name: definition.name, estimated_grams: definition.basis.amount, ...definition.nutrition } };
 }));
 return Response.json(result.filter(Boolean), { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 const body = await smallBody(request).catch(() => null), modern = foodDefinitionSchema.safeParse(body), legacy = foodSchema.safeParse(body);
 if (!modern.success && (!legacy.success || legacy.data.estimated_grams <= 0)) return Response.json({ error: '请检查食物名称、单位和营养数值。' }, { status: 400 });
 const value = modern.success ? modern.data : legacy.success ? legacy.data : null;
 if (modern.success && modern.data.coverImageId && !(await getDb().select({ id: files.id }).from(files).where(eq(files.id, modern.data.coverImageId)))[0]) return Response.json({ error: '封面不存在。' }, { status: 400 });
 const food = JSON.stringify(value), hex = await foodRevision(food);
 const id = `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
 await getDb().insert(favoriteFoods).values({ id, food, createdAt: new Date().toISOString() }).onConflictDoNothing();
 return Response.json({ id, food: value, revision: hex }, { status: 201 });
}
export async function PATCH(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 const recipeOnly = new URL(request.url).searchParams.has('preparation');
 const revision={id:z.string().uuid(),expected:z.string().regex(/^[a-f0-9]{64}$/)};
 const standard=z.object({...revision,food:foodDefinitionSchema}).strict();
 const recipe=z.object({...revision,preparations:z.array(preparation).min(1).max(3).nullable()}).strict();
 const parsed=(recipeOnly?z.union([recipe,standard]):standard).safeParse(await smallBody(request).catch(()=>null));
 if(!parsed.success)return Response.json({error:recipeOnly?'请检查配方用料。':'请检查食物、基准单位和完整营养。'},{status:400});
 const {id,expected}=parsed.data,db=getDb();
 const current = (await db.select().from(favoriteFoods).where(eq(favoriteFoods.id, id)))[0];
 if (!current) return Response.json({ error: '食物已移出食物库。' }, { status: 404 });
 if (await foodRevision(current.food) !== expected) return Response.json({ error: '食物已更新，请重新打开编辑。' }, { status: 409 });
 const stored=JSON.parse(current.food), prior=foodDefinitionSchema.safeParse(stored);
 let food;
 if(recipeOnly){
  // Older clients send the whole definition. Only accept the recipe field.
  food=prior.success?prior.data:fromLegacy(stored);
  const versions='preparations' in parsed.data?parsed.data.preparations:parsed.data.food.preparations;
  if(versions)food.preparations=versions;
  else delete food.preparations;
 }else{
  if(!('food' in parsed.data))return Response.json({error:'请检查食物。'},{status:400});
  food=parsed.data.food;
  if(food.coverImageId && !(await db.select({id:files.id}).from(files).where(eq(files.id,food.coverImageId)))[0])return Response.json({error:'封面不存在。'},{status:400});
  if(prior.success && prior.data.preparations)food.preparations=prior.data.preparations;
  else delete food.preparations;
 }
 const raw = JSON.stringify(food);
 const changed = await db.update(favoriteFoods).set({ food: raw }).where(and(eq(favoriteFoods.id, id), eq(favoriteFoods.food, current.food))).returning({ id: favoriteFoods.id });
 if (!changed.length) return Response.json({ error: '食物已更新，请重新打开编辑。' }, { status: 409 });
 return Response.json({ id, food, revision: await foodRevision(raw) });
}
export async function DELETE(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 const parsed = z.object({ id: z.string().uuid() }).strict().safeParse(await smallBody(request).catch(() => null));
 if (!parsed.success) return Response.json({ error: '食物编号无效。' }, { status: 400 });
 await getDb().delete(favoriteFoods).where(eq(favoriteFoods.id, parsed.data.id));
 return Response.json({ ok: true });
}
