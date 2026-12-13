import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { trainingValueSchema, elapsedSeconds } from '@/lib/training';
import { readHealthBody } from '@/lib/health-contract';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
const input = z.object({ id: z.string().min(1).max(100).regex(/^[\w-]+$/), revision: z.number().int().nonnegative(), mutation: z.string().uuid(), document: trainingValueSchema }).strict();
type Row = { id: string; kind: string; value: string; revision: number; mutation: string };
const project = (r: Row) => ({ id: r.id, kind: r.kind, value: JSON.parse(r.value), revision: r.revision, mutation: r.mutation });
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 const rows = await env.DB!.prepare('SELECT id,kind,value,revision,mutation FROM training_documents ORDER BY updated_at,id').all<Row>();
 return Response.json(rows.results.map(project), { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function PUT(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 const parsed = input.safeParse(await readHealthBody(request, 128 * 1024).then(r => r.json).catch(() => null));
 if (!parsed.success) return Response.json({ error: '请检查训练字段、日期、次数和重量。' }, { status: 400 });
 const { id, revision, mutation, document } = parsed.data, db = env.DB!, value = JSON.stringify(document.value);
 const old = await db.prepare('SELECT id,kind,value,revision,mutation FROM training_documents WHERE id=?').bind(id).first<Row>();
 if (!old && document.kind === 'session' && await db.prepare('SELECT id FROM records WHERE id=?').bind(id).first()) return Response.json({ error: '记录标识已存在，请重新新建训练。' }, { status: 409 });
 if (old?.mutation === mutation) return old.kind === document.kind && old.value === value ? Response.json(project(old)) : Response.json({ error: '同一保存标识不能用于不同内容。' }, { status: 409 });
 if ((old?.revision ?? 0) !== revision || (old && old.kind !== document.kind)) return Response.json({ error: '另一设备已修改此内容。请保留本机版本后处理冲突。' }, { status: 409 });
 if (document.kind === 'session' && old && JSON.parse(old.value).state !== 'active' && document.value.state === 'active') return Response.json({ error: '已结束训练不能重新变为进行中。' }, { status: 400 });
 const stamp = new Date().toISOString();
 const write = old
  ? db.prepare('UPDATE training_documents SET value=?,revision=revision+1,mutation=?,updated_at=? WHERE id=? AND revision=?').bind(value, mutation, stamp, id, revision)
  : db.prepare('INSERT INTO training_documents(id,kind,value,revision,mutation,updated_at) VALUES(?,?,?,1,?,?) ON CONFLICT(id) DO NOTHING').bind(id, document.kind, value, mutation, stamp);
 try {
  const statements = [write];
  if (document.kind === 'session' && document.value.state === 'discarded') statements.push(db.prepare('DELETE FROM records WHERE id=? AND EXISTS(SELECT 1 FROM training_documents WHERE id=? AND mutation=?)').bind(id,id,mutation));
  else if (document.kind === 'session') {
   const s = document.value;
   statements.push(db.prepare(`INSERT INTO records(id,kind,title,date,status,detail,image_id,published,created_at)
    SELECT ?, 'fitness', ?, ?, ?, ?, NULL, 0, ? WHERE EXISTS(SELECT 1 FROM training_documents WHERE id=? AND mutation=?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,date=excluded.date,status=excluded.status,detail=json_set(records.detail,'$.notes',json_extract(excluded.detail,'$.notes'),'$.minutes',json_extract(excluded.detail,'$.minutes'),'$.training',json_extract(excluded.detail,'$.training'))`).bind(id, s.name, s.date, s.state === 'completed' ? '已完成' : '进行中', JSON.stringify({ notes: s.notes, minutes: s.state === 'completed' ? Math.round(elapsedSeconds(s) / 60) : 0, training: s }), stamp, id, mutation));
  }
  const results = await db.batch(statements);
  if (!results[0].meta.changes) return Response.json({ error: '保存冲突，本机内容已保留。' }, { status: 409 });
 } catch (e) {
  if (String(e).includes('openGym legacy archived')) return Response.json({ error: '原训练已导入openGym，此旧页面的草稿已保留，请导出后在新训练中处理。' }, { status: 409 });
  if (String(e).includes('UNIQUE')) return Response.json({ error: '已有一场训练正在进行，请先继续或结束它。' }, { status: 409 });
  throw e;
 }
 return Response.json({ id, ...document, revision: revision + 1, mutation });
}
