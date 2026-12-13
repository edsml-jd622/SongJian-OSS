import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { activeTravelDraft, reviseTravelDraft } from '@/lib/travel-draft-data';
import { planDatabase, planError, planJson } from '@/lib/travel-plan-data';
import { retainsLinkedStops } from '@/lib/travel-calendar-planning';
import { planId, travelPlan } from '@/lib/travel-plan';

export const dynamic = 'force-dynamic';
const command = z.object({ id: planId, writeId: planId, revision: z.number().int().nonnegative(), plan: travelPlan }).strict();

export async function POST(request: Request) {
 const db = await planDatabase(request, true);
 if (db instanceof Response) return db;
 const parsed = command.safeParse(await smallBody(request,220000).catch(() => null));
 if (!parsed.success) return planError('请核对草稿内的名称、日期和时间。', 400);
 const { id, writeId, revision, plan } = parsed.data;
 const stored = await activeTravelDraft(db,id);
 if (stored?.value.writeId === writeId) return planJson({ revision: stored.value.revision });
 if (!stored || stored.value.revision !== revision) return planError('这份草稿已更新、过期或正式保存，请重新打开。', 409);
 if(!retainsLinkedStops(stored.value.plan,plan)) return planError('请保留从原行程带入的已锁定安排。',409);
 return reviseTravelDraft(db,stored,plan,writeId);
}
