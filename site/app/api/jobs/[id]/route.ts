import { getDb } from '@/db';
import { analysisJobs } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { authorize } from '@/lib/owner';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const denied = await authorize(request, true); if (denied) return denied;
 const { id } = await params;
 const changed = await getDb().update(analysisJobs).set({ state: 'queued', attempts: 0, error: null, leaseToken: null, leaseUntil: null, updatedAt: new Date().toISOString() }).where(and(eq(analysisJobs.id, id), eq(analysisJobs.state, 'failed'))).returning({ id: analysisJobs.id });
 return changed.length ? Response.json({ ok: true }) : Response.json({ error: '只有失败任务可以重试。' }, { status: 409 });
}
