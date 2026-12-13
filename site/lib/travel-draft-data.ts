import type { TravelDraft } from './travel-ai';
import type { Plan } from './travel-plan';
import { planError, planJson } from './travel-plan-data';

export type StoredTravelDraft = { raw: string; value: TravelDraft & { writeId?: string } };

export async function activeTravelDraft(db: D1Database, id: string): Promise<StoredTravelDraft | null> {
 const row = await db.prepare(`SELECT result FROM private_assistant_jobs j WHERE j.id=? AND j.state='done' AND j.expires_at>?
  AND json_extract(j.sources,'$.format')='travel' AND NOT EXISTS(SELECT 1 FROM travel_plans p WHERE p.id=j.id)`)
  .bind(id,Date.now()).first<{ result: string }>();
 if (!row) return null;
 const value = JSON.parse(row.result) as StoredTravelDraft['value'];
 return { raw: row.result, value: { ...value, revision: value.revision ?? 0 } };
}

export async function reviseTravelDraft(db: D1Database, stored: StoredTravelDraft, plan: Plan, writeId: string) {
 const value = { ...stored.value, plan, writeId, revision: stored.value.revision + 1 };
 const payload = JSON.stringify(value);
 if (new TextEncoder().encode(payload).length > 210000) return planError('行程草稿过长，请缩短备注。', 400);
 const result = await db.prepare(`UPDATE private_assistant_jobs SET result=? WHERE id=? AND state='done' AND expires_at>? AND result=?
  AND NOT EXISTS(SELECT 1 FROM travel_plans WHERE id=?)`).bind(payload,value.id,Date.now(),stored.raw,value.id).run();
 if (result.meta.changes) return planJson({ revision: value.revision });
 const latest = await activeTravelDraft(db, value.id);
 return latest?.value.writeId === writeId ? planJson({ revision: latest.value.revision })
  : planError('这份草稿已在别处更新，请重新打开后再修改。', 409);
}
