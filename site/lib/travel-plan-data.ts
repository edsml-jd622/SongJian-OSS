import { authorize } from './owner';
import { currentSpace } from './space-context.mjs';
import { env } from './space-env';
import type { Plan, SavedPlan } from './travel-plan';

export const planJson = (body: unknown, status = 200) => Response.json(body, {
 status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});
export const planError = (message: string, status: number) => planJson({ error: message }, status);

export async function planDatabase(request: Request, write = false, fileNavigation = false) {
 if (await authorize(request, write)) return planError('无法访问此私人空间。', 403);
 if ((!fileNavigation || request.headers.has('X-Private-Space')) && request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) return planError('私人空间已改变，请刷新页面。', 409);
 return env.DB ?? planError('旅行计划暂不可用。', 503);
}

export async function getTravelPlan(db: D1Database, id: string): Promise<SavedPlan | null> {
 const row = await db.prepare('SELECT payload,revision FROM travel_plans WHERE id=?').bind(id).first<{ payload: string; revision: number }>();
 return row ? { ...JSON.parse(row.payload) as Plan, id, revision: row.revision } : null;
}
