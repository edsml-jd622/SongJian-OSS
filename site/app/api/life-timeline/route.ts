import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { financeMonth } from '@/lib/finance';
import { daysFrom, occursOn, type ScheduleEntry, type ScheduleInput } from '@/lib/life-organizer';
import type { TimelineEntry, TimelineResult, TimelineSource } from '@/lib/life-timeline';

export const dynamic = 'force-dynamic';
const json = (body: TimelineResult | { error: string }, status = 200) =>
 Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const sources = ['journal', 'travel', 'schedule'] as const;

export async function GET(request: Request) {
 if (await authorize(request)) return json({ error: '无法访问此私人空间。' }, 403);
 if (request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) return json({ error: '私人空间已改变，请刷新页面。' }, 409);
 const params = new URL(request.url).searchParams;
 const month = params.get('month') ?? '';
 const filter = params.get('source') ?? '';
 const selected = filter ? sources.filter(source => source === filter) : sources;
 if (!financeMonth.safeParse(month).success || !selected.length) return json({ error: '月份或记录类型无效。' }, 400);
 const from = month + '-01';
 const end = new Date(from + 'T00:00:00Z');
 end.setUTCMonth(end.getUTCMonth() + 1, 0);
 const to = end.toISOString().slice(0, 10);
 const db = env.DB;
 if (!db) return json({ error: '生活时间线暂不可用。' }, 503);

 const entries = (await Promise.all(selected.map(async (source: TimelineSource): Promise<TimelineEntry[]> => {
  if (source === 'journal') {
   const rows = await db.prepare('SELECT id,date,title FROM journal_entries WHERE date BETWEEN ? AND ?').bind(from, to).all<Pick<TimelineEntry, 'id' | 'date' | 'title'>>();
   return rows.results.map(row => ({ ...row, title: row.title || '无标题日记', source, detail: '', time: '' }));
  }
  if (source === 'travel') {
   const rows = await db.prepare(`SELECT v.id,v.visited_on AS date,p.name AS title,COALESCE(t.title,v.trip) AS detail
    FROM travel_visits v JOIN travel_places p ON p.id=v.place_id LEFT JOIN travel_plans t ON t.id=v.plan_id WHERE v.visited_on BETWEEN ? AND ?`)
    .bind(from, to).all<Omit<TimelineEntry, 'source' | 'time'>>();
   return rows.results.map(row => ({ ...row, source, time: '' }));
  }
  const rows = await db.prepare(`SELECT id,payload,revision FROM schedule_entries
   WHERE local_date BETWEEN ? AND ? OR (repeats!='none' AND local_date < ?)`)
   .bind(from, to, from).all<{ id: string; payload: string; revision: number }>();
  const days = daysFrom(from, end.getUTCDate());
  return rows.results.flatMap(({ id, payload, revision }) => {
   const row: ScheduleEntry = { ...(JSON.parse(payload) as ScheduleInput), id, revision };
   return days.filter(date => occursOn(row, date)).map(date => ({
    id, date, source, title: row.title, detail: row.kind === 'task' ? ((row.done||row.completedDates?.includes(date)) ? '已完成待办' : '待办') : row.place, time: row.start,
   }));
  });
 }))).flat();
 entries.sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) ||
  a.source.localeCompare(b.source) || a.title.localeCompare(b.title, 'zh') || a.id.localeCompare(b.id));
 return json({ entries });
}
