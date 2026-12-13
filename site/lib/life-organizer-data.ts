import { authorize } from './owner';
import { currentSpace } from './space-context.mjs';
import { env } from './space-env';
import { scheduleFields, type ScheduleEntry } from './life-organizer';

export const organizerHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export const organizerJson = (body: unknown, status = 200) => Response.json(body, { status, headers: organizerHeaders });
export const organizerFail = (message: string, status: number) => organizerJson({ error: message }, status);

export async function organizerDatabase(request: Request, write = false, browserImage = false) {
 if (await authorize(request, write)) return organizerFail('无法访问此私人空间。', 403);
 if (!browserImage && request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) {
  return organizerFail('私人空间已改变，请刷新页面。', 409);
 }
 return env.DB ?? organizerFail('私人存储暂不可用。', 503);
}

export async function readScheduleEvents(db:D1Database,from:string,to=from):Promise<ScheduleEntry[]> {
 const rows=await db.prepare(`SELECT id,payload,revision FROM schedule_entries WHERE kind='event' AND
  (local_date BETWEEN ? AND ? OR (repeats!='none' AND local_date<?))`)
  .bind(from,to,from).all<{id:string;payload:string;revision:number}>();
 return rows.results.flatMap(({id,payload,revision})=>{
  try {
   const parsed=scheduleFields.safeParse(JSON.parse(payload));
   return parsed.success&&parsed.data.kind==='event' ? [{...parsed.data,id,revision}] : [];
  } catch { return []; }
 });
}

export const petFilePrefix = (id: string) => 'pets/files/' + id + '/';
export const petExists = (db: D1Database, id: string) =>
 db.prepare('SELECT id FROM pet_profiles WHERE id=?').bind(id).first<string>('id');
