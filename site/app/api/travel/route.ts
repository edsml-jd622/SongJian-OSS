import { authorize } from '@/lib/owner';
import { currentSpace } from '@/lib/space-context.mjs';
import { env } from '@/lib/space-env';
import { smallBody } from '@/lib/bridge';
import { travelCommand, type TravelPlace, type TravelVisit } from '@/lib/travel';
import { visitColumns } from '@/lib/travel-visit-data';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => Response.json(body, {
 status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});
const fail = (error: string, status: number) => json({ error }, status);
const conflict = () => fail('这条足迹已更新，请刷新后再试。', 409);

async function database(request: Request, write = false) {
 if (await authorize(request, write)) return fail('无法访问此私人空间。', 403);
 if (request.headers.get('X-Private-Space') !== (currentSpace()?.id ?? 'owner')) return fail('登录账号已改变，请刷新后继续。', 409);
 return env.DB ?? fail('旅行记录暂不可用。', 503);
}

export async function GET(request: Request) {
 const db = await database(request);
 if (db instanceof Response) return db;
 const [places, visits, plans] = await db.batch([
  db.prepare('SELECT id,name,latitude,longitude,country,city FROM travel_places WHERE EXISTS (SELECT 1 FROM travel_visits WHERE place_id=travel_places.id) ORDER BY name,id'),
  db.prepare(`SELECT ${visitColumns} FROM travel_visits v LEFT JOIN travel_plans p ON p.id=v.plan_id ORDER BY v.visited_on DESC,v.id`),
  db.prepare('SELECT id,title FROM travel_plans ORDER BY updated_at DESC,id'),
 ]);
 return json({ places: places.results as TravelPlace[], visits: visits.results as TravelVisit[], plans: plans.results });
}

export async function POST(request: Request) {
 const db = await database(request, true);
 if (db instanceof Response) return db;
 const parsed = travelCommand.safeParse(await smallBody(request, 8192).catch(() => null));
 if (!parsed.success) return fail('请检查地点、坐标和到访日期。', 400);
 const command = parsed.data;
 if (command.action === 'remove') {
  const [result] = await db.batch([
   db.prepare('DELETE FROM travel_visits WHERE id=? AND revision=?').bind(command.id, command.revision),
   db.prepare('DELETE FROM travel_places WHERE NOT EXISTS (SELECT 1 FROM travel_visits WHERE place_id=travel_places.id)'),
  ]);
  const existing = result.meta.changes ? null : await db.prepare('SELECT id FROM travel_visits WHERE id=?').bind(command.id).first();
  return existing ? conflict() : json({ ok: true });
 }
 const { id, writeId, visit: { date, trip, note, planId } } = command;
 if (planId && !await db.prepare('SELECT id FROM travel_plans WHERE id=?').bind(planId).first()) return fail('找不到这趟旅行。', 404);
 if (command.action === 'add') {
  const { place } = command;
  await db.batch([
   db.prepare(`INSERT INTO travel_places(id,name,latitude,longitude,country,city)
    SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM travel_visits WHERE id=?) ON CONFLICT(id) DO NOTHING`)
    .bind(place.id, place.name, place.latitude, place.longitude, place.country, place.city, id),
   db.prepare('INSERT INTO travel_visits(id,place_id,visited_on,trip,note,write_id,plan_id) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
    .bind(id, place.id, date, trip, note, writeId, planId ?? null),
  ]);
 } else {
  const location = command.location;
  const expected=command.expectedLocation;
  const placeGuard=expected?' AND EXISTS (SELECT 1 FROM travel_places WHERE id=travel_visits.place_id AND name=? AND city=? AND country=?)':'';
  const expectedValues=expected?[expected.name,expected.city,expected.country]:[];
  await db.batch([
   // The visit claims a new write stamp before changing its shared place.
   db.prepare(`UPDATE travel_visits SET visited_on=?,trip=?,note=?,write_id=?,revision=revision+1,
     plan_stop_id=CASE WHEN ?=0 OR plan_id IS ? THEN plan_stop_id ELSE NULL END,
     plan_id=CASE WHEN ?=0 THEN plan_id ELSE ? END WHERE id=? AND revision=? AND write_id<>?${placeGuard}`)
    .bind(date, trip, note, writeId, Number(planId !== undefined), planId ?? null, Number(planId !== undefined), planId ?? null, id, command.revision, writeId,...expectedValues),
   ...(location ? [db.prepare(`UPDATE travel_places SET country=?,city=?,name=COALESCE(?,name) WHERE id=(
      SELECT place_id FROM travel_visits WHERE id=? AND revision=? AND write_id=?)`)
    .bind(location.country,location.city,location.name??null,id,command.revision+1,writeId)] : []),
  ]);
 }
 const saved = await db.prepare('SELECT id FROM travel_visits WHERE id=? AND write_id=?').bind(id, writeId).first();
 return saved ? json({ ok: true }) : conflict();
}
