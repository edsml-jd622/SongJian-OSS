import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { mealPresetSchema, portionSchema, type MealPreset } from '@/lib/food-editing';
import { foodDefinitionSchema, foodRevision, fromLegacy, type FoodDefinition } from '@/lib/meal-composition';
import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { maxSharedCoverBytes, type SharedFoodCatalog, type SharedFoodGroup, type SharedFoodMember } from '@/lib/shared-food';

import { assistantWriteId } from '@/lib/assistant-write-context';
export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
const statusChange = z.enum(['approved', 'rejected', 'removed']);
const coverText = z.string().min(8).max(Math.ceil(maxSharedCoverBytes / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const commandSchema = z.discriminatedUnion('action', [
 z.object({ action: z.literal('create'), id: uuid, name: z.string().trim().min(1).max(60) }).strict(),
 z.object({ action: z.literal('apply'), code: uuid }).strict(),
 z.object({ action: z.literal('review'), id: uuid, requestId: uuid, status: statusChange }).strict(),
 z.object({ action: z.literal('rotate'), id: uuid, expected: uuid }).strict(),
 z.object({ action: z.literal('copy'), id: uuid, personalId: uuid, kind: z.enum(['food', 'preset']), cover: coverText.optional(), expected:revision.optional() }).strict(),
 z.object({ action: z.literal('add-food'), id: uuid, itemId: uuid, food: foodDefinitionSchema.refine((food): food is FoodDefinition & {coverImageId:null} => food.coverImageId===null), cover: coverText.optional() }).strict(),
 z.object({ action: z.literal('add-preset'), id: uuid, itemId: uuid, preset: mealPresetSchema, cover: coverText.optional() }).strict(),
 z.object({ action: z.literal('edit-food'), id: uuid, itemId: uuid, expected: revision, food: foodDefinitionSchema.refine((food): food is FoodDefinition & {coverImageId:null} => food.coverImageId===null), cover: coverText.nullable().optional() }).strict(),
 z.object({ action: z.literal('edit-preset'), id: uuid, itemId: uuid, expected: revision, preset: mealPresetSchema, cover: coverText.nullable().optional() }).strict(),
 z.object({ action: z.literal('set-cover'), id: uuid, itemId: uuid, expected: revision, cover: coverText.nullable() }).strict(),
 z.object({ action: z.literal('remove-item'), id: uuid, itemId: uuid, expected: revision }).strict(),
]);

const headers = { 'Cache-Control': 'private, no-store' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const error = (message: string, status: number) => reply({ error: message }, status);
const missing = () => error('没有找到可访问的共享食物库。', 404);
const changed = () => error('共享库内容已更新，请刷新后再试。', 409);
const access = `(l.owner_email = ? OR EXISTS (
 SELECT 1 FROM shared_food_members m WHERE m.library_id = l.id AND m.email = ? AND m.status = 'approved'
))`;
const checkIngredients = (library: 'l.id' | 'target.library_id') => `NOT EXISTS (
 SELECT 1 FROM json_each(?) r WHERE NOT EXISTS (
  SELECT 1 FROM shared_food_items i WHERE i.library_id = ${library} AND i.kind = 'food'
   AND i.id = json_extract(r.value, '$.id') AND i.value = json_extract(r.value, '$.snapshot')
 )
)`;
type Preset = Pick<MealPreset, 'name' | 'entries'>;

function sharedValue(value:unknown) {
 return JSON.stringify(value,(key,field)=>key==='preparations'?undefined:field);
}
function sharedPreset(preset: Preset, existing?: Preset) {
 const references = [];
 for (const entry of preset.entries) {
  if (entry.food.coverImageId !== null) return null;
  const snapshot = JSON.stringify(entry.food);
  if (entry.foodId) references.push({ id: entry.foodId, snapshot });
  else if (!existing?.entries.some(prior => prior.id === entry.id && JSON.stringify(prior.food) === snapshot)) return null;
 }
 return {
  references: JSON.stringify(references),
  value: sharedValue({ name: preset.name, entries: preset.entries.map(entry => ({ ...entry, foodId: null })) }),
 };
}
type GroupRow = { id: string; name: string; role: SharedFoodGroup['role']; pending: number; inviteCode: string | null };
type ItemRow = { id: string; kind: 'food' | 'preset'; value: string; revision: string; removable: number; hasCover: number };
const groupSelect = `SELECT l.id, l.name,
 CASE WHEN l.owner_email = ?1 THEN 'owner' WHEN m.status = 'approved' THEN 'member' ELSE m.status END AS role,
 CASE WHEN l.owner_email = ?1 THEN (SELECT count(*) FROM shared_food_members p WHERE p.library_id = l.id AND p.status = 'pending') ELSE 0 END AS pending,
 CASE WHEN l.owner_email = ?1 THEN l.invite_code ELSE NULL END AS inviteCode
 FROM shared_food_libraries l LEFT JOIN shared_food_members m ON m.library_id = l.id AND m.email = ?1
 WHERE (l.owner_email = ?1 OR m.email IS NOT NULL)`;

function summary({ id, name, role, pending }: GroupRow): SharedFoodGroup {
 return { id, name, role, pending };
}

function decodeCover(source: string) {
 try {
  const binary = atob(source);
  if (binary.length < 5 || binary.length > maxSharedCoverBytes || btoa(binary) !== source ||
      !binary.startsWith('\xff\xd8\xff') || !binary.endsWith('\xff\xd9')) return null;
  return Uint8Array.from(binary, byte => byte.charCodeAt(0)).buffer;
 } catch { return null; }
}

async function recentPortions(db: D1Database, ids: string[]) {
 if (!ids.length) return [];
 const chunks = Array.from({ length: Math.ceil(ids.length / 1000) }, (_, index) => JSON.stringify(ids.slice(index * 1000, (index + 1) * 1000)));
 const identifiers = chunks.map(() => 'SELECT value FROM json_each(?)').join(' UNION ALL ');
 // Read just this account's saved meals. Catalog reads never return meal text or records.
 const rows = await db.prepare(`
  WITH recent AS (
   SELECT id, date, created_at, detail FROM records WHERE kind = 'meal' AND json_valid(detail)
   ORDER BY date DESC, created_at DESC, id DESC LIMIT 180
  ), portions AS (
   SELECT json_extract(r.detail, '$.sharedFoodRefs."' || json_extract(e.value, '$.id') || '"') AS foodId,
    json_extract(e.value, '$.food.basis.unit') AS unit, json_extract(e.value, '$.quantity') AS quantity,
    r.date, r.created_at, r.id AS record_id, e.key AS position
   FROM recent r, json_each(r.detail, '$.composition.entries') e
   WHERE json_type(r.detail, '$.sharedFoodRefs') = 'object'
     AND coalesce(json_extract(e.value, '$.id'), '') GLOB '????????-????-????-????-????????????'
  ), ranked AS (
   SELECT foodId, unit, quantity, row_number() OVER (
    PARTITION BY foodId, unit ORDER BY date DESC, created_at DESC, record_id DESC, position DESC
   ) AS rank FROM portions WHERE foodId IN (${identifiers})
  ) SELECT foodId, unit, quantity FROM ranked WHERE rank = 1
 `).bind(...chunks).all();
 return rows.results.flatMap(row => {
  const value = portionSchema.safeParse(row);
  return value.success ? [value.data] : [];
 });
}

export async function GET(request: Request) {
 const denied = await authorize(request);
 if (denied) return denied;
 const account = currentSpace()?.email, db = env.SHARED_FOOD_DB, personal = env.DB;
 if (!account) return error('此账号没有私人空间访问权限。', 403);
 if (!db || !personal) return error('共享食物库暂不可用。', 503);
 const params = new URL(request.url).searchParams;
 const id = params.get('library'), coverId = params.get('cover');
 if (coverId !== null) {
  if (!uuid.safeParse(id).success || !uuid.safeParse(coverId).success) return missing();
  const image = await db.prepare(`SELECT i.cover_jpeg AS bytes FROM shared_food_items i
   JOIN shared_food_libraries l ON l.id = i.library_id WHERE l.id = ? AND i.id = ? AND ${access}`)
   .bind(id, coverId, account, account).first<{ bytes: number[] | null }>();
  return image?.bytes ? new Response(new Uint8Array(image.bytes), {
   headers: { ...headers, 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' },
  }) : missing();
 }
 if (id === null) {
  const rows = await db.prepare(groupSelect + ' ORDER BY l.created_at DESC, l.id').bind(account).all<GroupRow>();
  return reply(rows.results.map(summary));
 }
 if (!uuid.safeParse(id).success) return missing();
 const group = await db.prepare(groupSelect + ' AND l.id = ?2').bind(account, id).first<GroupRow>();
 if (!group || !['owner', 'member'].includes(group.role)) return missing();
 const [items, membership] = await db.batch<ItemRow | SharedFoodMember>([
  db.prepare(`SELECT i.id, i.kind, i.value, i.revision, i.cover_jpeg IS NOT NULL AS hasCover,
   (i.contributor_email = ? OR l.owner_email = ?) AS removable
   FROM shared_food_items i JOIN shared_food_libraries l ON l.id = i.library_id
   WHERE l.id = ? AND ${access} ORDER BY i.updated_at DESC, i.id`).bind(account, account, id, account, account),
  db.prepare(`SELECT m.email, m.request_id AS requestId, m.status FROM shared_food_members m
   JOIN shared_food_libraries l ON l.id = m.library_id
   WHERE l.id = ? AND l.owner_email = ? AND m.status IN ('pending', 'approved')
   ORDER BY m.requested_at, m.email`).bind(id, account),
 ]);
 const catalog: SharedFoodCatalog = { group: summary(group), members: membership.results as SharedFoodMember[], foods: [], presets: [], portions: [] };
 if (group.inviteCode) catalog.inviteCode = group.inviteCode;
 const ids: string[] = [];
 for (const item of items.results as ItemRow[]) {
  const common = { id: item.id, revision: item.revision, removable: Boolean(item.removable), hasCover: Boolean(item.hasCover) };
  if (item.kind === 'food') {
   catalog.foods.push({ ...common, food: JSON.parse(item.value) as FoodDefinition });
   ids.push(item.id);
  } else {
   const preset = JSON.parse(item.value) as Pick<MealPreset, 'name' | 'entries'>;
   catalog.presets.push({ ...common, ...preset });
   ids.push(...preset.entries.map(entry => entry.id));
  }
 }
 if (params.get('portions') === '1') catalog.portions = await recentPortions(personal, ids);
 return reply(catalog);
}

async function catalogId(parts: string[]) {
 const hash = await foodRevision(JSON.stringify(parts));
 return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function copyValue(personal: D1Database, kind: 'food' | 'preset', sourceId: string, id: string) {
 if (kind === 'food') {
  const row = await personal.prepare('SELECT food FROM favorite_foods WHERE id = ?').bind(sourceId).first<{ food: string }>();
  if (!row) return null;
  const raw = JSON.parse(row.food), stored = foodDefinitionSchema.safeParse(raw);
  return {source:row.food,value:sharedValue(foodDefinitionSchema.parse({ ...(stored.success ? stored.data : fromLegacy(raw)), coverImageId: null }))};
 }
 const row = await personal.prepare('SELECT value FROM meal_presets WHERE id = ?').bind(sourceId).first<{ value: string }>();
 const preset = row && mealPresetSchema.safeParse(JSON.parse(row.value));
 if (!preset?.success) return null;
 // Share definitions and the combination. Personal covers, identities and amounts stay in the source account.
 const entries = await Promise.all(preset.data.entries.map(async entry => ({
  id: await catalogId([id, entry.id]), foodId: null,
  food: { ...entry.food, coverImageId: null },
  quantity: entry.food.basis.amount,
 })));
 // Quantity is present only to retain the existing preset format. An invalid serving basis cannot be published.
 const value = mealPresetSchema.safeParse({ name: preset.data.name, entries });
 return value.success && row ? {source:row.value,value:sharedValue(value.data)} : null;
}

export async function POST(request: Request) {
 const denied = await authorize(request, true);
 if (denied) return denied;
 const account = currentSpace()?.email, db = env.SHARED_FOOD_DB, personal = env.DB;
 if (!account) return error('此账号没有私人空间访问权限。', 403);
 if (!db || !personal) return error('共享食物库暂不可用。', 503);
 const result = commandSchema.safeParse(await smallBody(request, 220_000).catch(() => null));
 if (!result.success) return error('请检查名称、编号或邀请码。', 400);
 const job=assistantWriteId(request);
 const data = result.data, now = new Date().toISOString();
 const cover = 'cover' in data && data.cover ? decodeCover(data.cover) : null;
 if ('cover' in data && data.cover && !cover) return error('共享封面图片无效或过大。', 400);
 switch (data.action) {
  case 'create': {
   const write = await db.prepare(`INSERT INTO shared_food_libraries (id, name, owner_email, invite_code, created_at)
    SELECT ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM shared_food_libraries WHERE owner_email = ?) < 20
    ON CONFLICT(id) DO NOTHING`).bind(data.id, data.name, account, crypto.randomUUID(), now, account).run();
   const existing = await db.prepare('SELECT name FROM shared_food_libraries WHERE id = ? AND owner_email = ?').bind(data.id, account).first<{ name: string }>();
   if (!existing) return error('无法创建共享库，每个账号最多创建 20 个。', 409);
   return existing.name === data.name ? reply({ id: data.id }, write.meta.changes ? 201 : 200) : changed();
  }
  case 'apply': {
   const code = data.code.toLowerCase();
   const found = await db.prepare('SELECT id, owner_email FROM shared_food_libraries WHERE invite_code = ?').bind(code).first<{ id: string; owner_email: string }>();
   if (!found) return error('邀请码无效或已更新。', 404);
   if (found.owner_email === account) return reply({ id: found.id, status: 'owner' });
   await db.prepare(`INSERT INTO shared_food_members (library_id, email, request_id, status, requested_at)
    SELECT id, ?, ?, 'pending', ? FROM shared_food_libraries WHERE id = ? AND invite_code = ?
    ON CONFLICT(library_id, email) DO UPDATE SET status = 'pending', request_id = excluded.request_id, requested_at = excluded.requested_at
    WHERE shared_food_members.status IN ('rejected', 'removed')`).bind(account, crypto.randomUUID(), now, found.id, code).run();
   const membership = await db.prepare('SELECT status FROM shared_food_members WHERE library_id = ? AND email = ?').bind(found.id, account).first<{ status: string }>();
   return membership && ['pending', 'approved'].includes(membership.status) ? reply({ id: found.id, status: membership.status }) : error('邀请码无效或已更新。', 404);
  }
  case 'review': {
   if (!await db.prepare('SELECT id FROM shared_food_libraries WHERE id = ? AND owner_email = ?').bind(data.id, account).first()) return missing();
   const update = db.prepare(`UPDATE shared_food_members SET status = ?
    WHERE library_id = ? AND request_id = ? AND status = ?
      AND EXISTS (SELECT 1 FROM shared_food_libraries WHERE id = ? AND owner_email = ?)`)
    .bind(data.status, data.id, data.requestId, data.status === 'removed' ? 'approved' : 'pending', data.id, account);
   const [written]=await db.batch([update,...(job?[db.prepare(`INSERT INTO assistant_shared_receipts(job,account,library,target,kind,prior,after_stamp)
    SELECT ?,?,?,request_id,'review',?,CAST(change_seq AS TEXT) FROM shared_food_members WHERE library_id=? AND request_id=? AND changes()=1`)
    .bind(job,account,data.id,data.status==='removed'?'approved':'pending',data.id,data.requestId)]:[])]);
   return written.meta.changes ? reply({ ok: true }) : changed();
  }
  case 'rotate': {
   const rotated = await db.prepare('UPDATE shared_food_libraries SET invite_code = ? WHERE id = ? AND owner_email = ? AND invite_code = ?')
    .bind(crypto.randomUUID(), data.id, account, data.expected).run();
   return rotated.meta.changes ? reply({ ok: true }) : changed();
  }
  case 'add-food':
  case 'add-preset': {
   if (!await db.prepare(`SELECT id FROM shared_food_libraries l WHERE l.id = ? AND ${access}`).bind(data.id, account, account).first()) return missing();
   const kind = data.action === 'add-food' ? 'food' : 'preset';
   const normalized = data.action === 'add-food' ? { value: sharedValue(data.food), references: '[]' } : sharedPreset(data.preset);
   if (!normalized) return error('请从当前共享库选择套餐食物。', 400);
   const { references, value } = normalized;
   // The insert checks membership and recipe ingredients against the same database snapshot.
   const version = await foodRevision(data.cover ? value + '\n' + data.cover : value);
   const write = await db.prepare(`INSERT INTO shared_food_items (id, library_id, contributor_email, kind, value, revision, updated_at, cover_jpeg)
    SELECT ?, l.id, ?, ?, ?, ?, ?, coalesce(?, (
     SELECT i.cover_jpeg FROM json_each(?) r JOIN shared_food_items i ON i.id = json_extract(r.value, '$.id')
     WHERE i.library_id = l.id AND i.kind = 'food' AND i.cover_jpeg IS NOT NULL ORDER BY r.key LIMIT 1
    )) FROM shared_food_libraries l WHERE l.id = ? AND ${access}
      AND (SELECT count(*) FROM shared_food_items WHERE library_id = l.id) < 300
      AND ${checkIngredients('l.id')}
    ON CONFLICT(id) DO NOTHING`).bind(data.itemId, account, kind, value, version, now, cover, references, data.id, account, account, references).run();
   if (write.meta.changes) return reply({ id: data.itemId }, 201);
   const prior = await db.prepare(`SELECT i.revision FROM shared_food_items i JOIN shared_food_libraries l ON l.id = i.library_id
    WHERE l.id = ? AND i.id = ? AND i.contributor_email = ? AND i.kind = ? AND ${access}`)
    .bind(data.id, data.itemId, account, kind, account, account).first<{ revision: string }>();
   if (prior?.revision === version) return reply({ id: data.itemId });
   return error('无法保存：食物、访问权限或共享库容量已变化，请刷新后重试。', 409);
  }
  case 'edit-food':
  case 'edit-preset': {
   const kind = data.action === 'edit-food' ? 'food' : 'preset';
   const original = await db.prepare(`SELECT i.value, i.revision FROM shared_food_items i
    JOIN shared_food_libraries l ON l.id = i.library_id WHERE l.id = ? AND i.id = ? AND i.kind = ?
     AND (l.owner_email = ? OR i.contributor_email = ?) AND ${access}`)
    .bind(data.id, data.itemId, kind, account, account, account, account).first<{ value: string; revision: string }>();
   if (!original) return missing();
   if (original.revision !== data.expected) return changed();
   const normalized = data.action === 'edit-food' ? { value: sharedValue(data.food), references: '[]' }
    : sharedPreset(data.preset, JSON.parse(original.value) as Preset);
   if (!normalized) return error('请保留原有食物，或从当前共享库重新添加。', 400);
   const updated = await db.prepare(`UPDATE shared_food_items AS target
    SET value = ?, cover_jpeg = CASE WHEN ? = 1 THEN target.cover_jpeg ELSE ? END, revision = lower(hex(randomblob(32))), updated_at = ?
    WHERE target.library_id = ? AND target.id = ? AND target.revision = ?
     AND EXISTS (SELECT 1 FROM shared_food_libraries l WHERE l.id = target.library_id
      AND (l.owner_email = ? OR target.contributor_email = ?) AND ${access})
     AND ${checkIngredients('target.library_id')}`)
    .bind(normalized.value, data.cover === undefined ? 1 : 0, cover, now,
     data.id, data.itemId, data.expected, account, account, account, account, normalized.references).run();
   return updated.meta.changes ? reply({ id: data.itemId }) : changed();
  }
  case 'copy': {
   if (!await db.prepare(`SELECT id FROM shared_food_libraries l WHERE l.id = ? AND ${access}`).bind(data.id, account, account).first()) return missing();
   const id = await catalogId([data.id, account, data.kind, data.personalId]);
   const material = await copyValue(personal, data.kind, data.personalId, id);
   if (material === null) return error('个人食物或套餐不存在，或无法生成有效的共享条目。', 400);
   if (data.expected && await foodRevision(material.source)!==data.expected) return changed();
   const {value}=material;
   const version = await foodRevision(job?job+'\n'+value:data.cover ? value + '\n' + data.cover : value);
   const mutation = db.prepare(`INSERT INTO shared_food_items (id, library_id, contributor_email, kind, value, revision, updated_at, cover_jpeg)
    SELECT ?, l.id, ?, ?, ?, ?, ?, ? FROM shared_food_libraries l WHERE l.id = ? AND ${access}${job?" AND NOT EXISTS(SELECT 1 FROM assistant_shared_receipts WHERE job=? AND after_stamp IS NOT NULL)":""}
      AND ((SELECT count(*) FROM shared_food_items WHERE library_id = l.id) < 300
       OR EXISTS (SELECT 1 FROM shared_food_items WHERE id = ? AND library_id = l.id AND contributor_email = ?))
    ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
      cover_jpeg = coalesce(excluded.cover_jpeg, shared_food_items.cover_jpeg),
      revision = CASE WHEN excluded.cover_jpeg IS NULL AND shared_food_items.cover_jpeg IS NOT NULL
       THEN lower(hex(randomblob(32))) ELSE excluded.revision END
      WHERE shared_food_items.library_id = excluded.library_id AND shared_food_items.contributor_email = excluded.contributor_email
        AND shared_food_items.kind = excluded.kind`).bind(id, account, data.kind, value, version, now, cover, data.id, account, account,...(job?[job]:[]), id, account);
   if(job){
    // Capture the previous catalog value inside the same transaction as the upsert.
    const results=await db.batch([
     db.prepare("INSERT OR IGNORE INTO assistant_shared_receipts(job,account,library,target,kind,prior) SELECT ?,?,?,?,'copy',(SELECT value FROM shared_food_items WHERE id=?)").bind(job,account,data.id,id,id),
     mutation,
     db.prepare("UPDATE assistant_shared_receipts SET after_stamp=(SELECT revision||':'||updated_at FROM shared_food_items WHERE id=?) WHERE job=? AND changes()=1").bind(id,job),
     db.prepare('DELETE FROM assistant_shared_receipts WHERE job=? AND after_stamp IS NULL').bind(job),
    ]);
    return results[1].meta.changes?reply({id}):changed();
   }
   const write=await mutation.run();
   return write.meta.changes ? reply({ id }) : error('无法复制，访问权限已更新或共享库已达 300 项。', 409);
  }
  case 'set-cover': {
   const updated = await db.prepare(`UPDATE shared_food_items SET cover_jpeg = ?, revision = lower(hex(randomblob(32)))
    WHERE library_id = ? AND id = ? AND revision = ?
    AND EXISTS (SELECT 1 FROM shared_food_libraries l WHERE l.id = shared_food_items.library_id
     AND (l.owner_email = ? OR shared_food_items.contributor_email = ?) AND ${access})`)
    .bind(cover, data.id, data.itemId, data.expected, account, account, account, account).run();
   return updated.meta.changes ? reply({ ok: true }) : changed();
  }
  case 'remove-item': {
   const removed = await db.prepare(`DELETE FROM shared_food_items WHERE library_id = ? AND id = ? AND revision = ?
    AND EXISTS (SELECT 1 FROM shared_food_libraries l WHERE l.id = shared_food_items.library_id
      AND (l.owner_email = ? OR shared_food_items.contributor_email = ?) AND ${access})`)
    .bind(data.id, data.itemId, data.expected, account, account, account, account).run();
   return removed.meta.changes ? reply({ ok: true }) : changed();
  }
 }
}
