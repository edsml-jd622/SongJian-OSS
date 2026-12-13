import { z } from 'zod';
import { HealthError, readHealthBody, sha256 } from './health-contract';
import { authorizeHealthUpload, healthResponse } from './health-server';

export const COLUMN_CONFIRMATION = 'songjian.health.columns.confirmation/1';
const requestSchema = z.object({
 format: z.literal('songjian.health.columns.confirm/1'),
 run_id: z.string().uuid(), manifest_sha256: z.string().regex(/^[a-f0-9]{64}$/), challenge: z.string().uuid(),
}).strict();
const uint = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
function unavailable(): never { throw new HealthError(503, 'confirmation_unavailable', '请保留原文件，稍后重新确认。'); }
const reply = (body: Record<string, unknown>) => healthResponse({ receipt_protocol: COLUMN_CONFIRMATION, environment: 'production', ...body });
type RunRow = { id: string; state: string; manifest_sha: string | null };
type FileRow = { snapshot_id: string; metadata: string };
type PartRow = { snapshot_id: string; batch_index: string; batch_count: number; sample_count: number; skipped_count: number; next_batch: number; accepted_count: number; duplicate_count: number };
type BatchRow = { snapshot_id: string; position: number; id: string | null; state: string | null; sample_count: number | null; accepted_count: number | null; duplicate_count: number | null };

// No R2 binding, sample payload reads, run updates, batch writes or queue work.
// A single read transaction observes run, files, cursors and commit metadata.
// Authentication retains its existing shared per-device rate counter.
export async function handleColumnConfirmation(request: Request, db: D1Database | undefined) {
 try {
  const device = await authorizeHealthUpload(request, db);
  const { text, json } = await readHealthBody(request, 1024, true), parsed = requestSchema.safeParse(json);
  if (!parsed.success) throw new HealthError(400, 'invalid_confirmation_request', '确认请求格式无效。');
  const input = parsed.data, binding = { run_id: input.run_id, manifest_sha256: input.manifest_sha256, challenge: input.challenge, request_sha256: await sha256(text) };
  const [runs, files, parts, batches] = await db!.batch([
   db!.prepare('SELECT r.id,r.state,r.manifest_sha FROM health_column_runs r JOIN health_devices d ON d.id=r.device_id AND d.revoked=0 WHERE r.id=? AND r.device_id=?').bind(input.run_id, device.id),
   db!.prepare("SELECT snapshot_id,metadata FROM health_column_files WHERE run_id=? AND device_id=? AND kind='snapshot'").bind(input.run_id, device.id),
   db!.prepare('SELECT snapshot_id,batch_index,batch_count,sample_count,skipped_count,next_batch,accepted_count,duplicate_count FROM health_column_parts WHERE run_id=? AND device_id=?').bind(input.run_id, device.id),
   db!.prepare("SELECT p.snapshot_id,CAST(j.key AS INTEGER) AS position,b.id,b.state,b.sample_count,b.accepted_count,b.duplicate_count FROM health_column_parts p,json_each(p.batch_index) j LEFT JOIN health_batches b ON b.id=json_extract(j.value,'$.id') AND b.device_id=p.device_id WHERE p.run_id=? AND p.device_id=? ORDER BY p.snapshot_id,position").bind(input.run_id, device.id),
  ]) as [D1Result<RunRow>, D1Result<FileRow>, D1Result<PartRow>, D1Result<BatchRow>];
  const run = runs.results[0];
  if (!run || run.manifest_sha !== input.manifest_sha256 || run.state === 'cancelled') return reply({ ...binding, result: 'unconfirmed', code: 'run_not_confirmable' });
  // A read-only confirmation cannot repair the final cursor/state crash window.
  // Resume the fixed advance request before asking again.
  if (run.state !== 'stored') return reply({ ...binding, result: 'pending' });
  if (files.results.length < 1 || files.results.length > 9 || parts.results.length !== files.results.length) unavailable();
  let source = 0, samples = 0, skipped = 0, accepted = 0, duplicates = 0, batchCount = 0;
  const seen = new Set<string>();
  for (const p of parts.results) {
   const file = files.results.find(f => f.snapshot_id === p.snapshot_id); if (!file) unavailable();
   const count = JSON.parse(String(file.metadata)).sample_count;
   if (!/^[1-9][0-9]*$/.test(String(count)) || !uint(Number(count)) || Number(count) > 10000) unavailable();
   if (![p.batch_count,p.sample_count,p.skipped_count,p.next_batch,p.accepted_count,p.duplicate_count].every(uint)) unavailable();
   const bc = Number(p.batch_count), sc = Number(p.sample_count), sk = Number(p.skipped_count);
   if (bc > 64 || bc > sc || bc < Math.ceil(sc / 1000) || p.next_batch !== bc || sc + sk !== Number(count)) unavailable();
   const index = JSON.parse(String(p.batch_index));
   if (!Array.isArray(index) || index.length !== bc) unavailable();
   const committed = batches.results.filter(b => b.snapshot_id === p.snapshot_id);
   if (committed.length !== bc) unavailable();
   let pa = 0, pd = 0, ps = 0;
   for (let i = 0; i < bc; i++) {
    const entry = index[i], b = committed[i];
    if (!entry || !z.string().uuid().safeParse(entry.id).success || seen.has(entry.id) || !/^[a-f0-9]{64}$/.test(entry.sha) || !uint(entry.count) || entry.count < 1 || entry.count > 1000) unavailable();
    seen.add(entry.id);
    if (b.position !== i || b.id !== entry.id || b.state !== 'committed' || b.sample_count !== entry.count || !uint(b.accepted_count) || !uint(b.duplicate_count) || b.accepted_count + b.duplicate_count !== entry.count) unavailable();
    pa += b.accepted_count; pd += b.duplicate_count; ps += entry.count;
   }
   if (ps !== sc || pa !== p.accepted_count || pd !== p.duplicate_count) unavailable();
   source += Number(count); samples += sc; skipped += sk; accepted += pa; duplicates += pd; batchCount += bc;
  }
  return reply({ ...binding, result: 'confirmed', snapshot_count: files.results.length, source_sample_count: source, sample_count: samples, skipped_end_boundary: skipped, accepted_count: accepted, duplicate_count: duplicates, batch_count: batchCount, committed_batches: batchCount, collection_complete: false });
 } catch (error) {
  const retry = !(error instanceof HealthError) || error.status >= 500 || error.status === 429;
  return reply({ result: retry ? 'retry_later' : 'rejected', code: error instanceof HealthError ? error.code : 'confirmation_unavailable', ...(retry ? { retry_after_seconds: 60 } : {}) });
 }
}
