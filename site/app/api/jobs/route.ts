import { serviceState } from '@/lib/task-notify';
import { env } from '@/lib/space-env';
import { getDb } from '@/db';
import { files, records, analysisJobs, bridgeStatus } from '@/db/schema';
import { authorize } from '@/lib/owner';
import { eq, desc } from 'drizzle-orm';
import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 const jobs = await getDb().select({ id: analysisJobs.id, state: analysisJobs.state, attempts: analysisJobs.attempts, error: analysisJobs.error, createdAt: analysisJobs.createdAt }).from(analysisJobs).orderBy(desc(analysisJobs.createdAt)).limit(100);
 const status = (await getDb().select().from(bridgeStatus).where(eq(bridgeStatus.id, 'local')))[0];
 const state = await serviceState('ai', !!status && Date.now() - status.lastSeen < 90000 && !!status.ready, JSON.parse(status?.capabilities || '{}'));
 const available = state.ready, capabilities = state.capabilities;
 const compositionReady = available && capabilities.mealCompositionVersion === 1;
 return Response.json({ jobs, configured: !!env.BRIDGE_TOKEN_SHA256, online: state.online, ready: state.ready, compositionReady, nutritionEstimatesReady: compositionReady && capabilities.mealNutritionEstimatesVersion === 1 });
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 if (!env.BRIDGE_TOKEN_SHA256) return Response.json({ error: '中转电脑尚未配置，请先连接电脑。' }, { status: 503 });
 const parsed = z.object({ id: z.string().uuid(), imageId: z.string().uuid(), title: z.string().trim().min(1).max(200), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), notes: z.string().max(10000).default('') }).safeParse(await smallBody(request).catch(() => null));
 if (!parsed.success) return Response.json({ error: '请检查照片、标题和日期。' }, { status: 400 });
 const data = parsed.data, db = getDb();
 const existing = (await db.select().from(analysisJobs).where(eq(analysisJobs.id, data.id)))[0]; if (existing) return Response.json({ id: existing.id, state: existing.state });
 const file = (await db.select().from(files).where(eq(files.id, data.imageId)))[0];
 if (!file || !env.BUCKET) return Response.json({ error: '照片不存在。' }, { status: 400 });
 const stored = await env.BUCKET.head(file.displayKey ?? file.key);
 if (!stored || stored.size > 4 * 1024 * 1024) return Response.json({ error: '自动分析照片须小于 4 MB。' }, { status: 400 });
 const now = new Date().toISOString();
 await db.batch([
  db.insert(records).values({ id: data.id, imageId: data.imageId, kind: 'meal', title: data.title, date: data.date, status: '进行中', detail: JSON.stringify({ notes: data.notes, minutes: 0, category: '日常', foodNutritionVersion: 2 }), published: 0, createdAt: now }).onConflictDoNothing(),
  db.insert(analysisJobs).values({ id: data.id, imageId: data.imageId, state: 'queued', createdAt: now, updatedAt: now }).onConflictDoNothing(),
 ]);
 return Response.json({ id: data.id, state: 'queued' }, { status: 201 });
}
