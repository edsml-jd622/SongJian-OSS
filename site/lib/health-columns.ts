import { z } from 'zod';
import { HealthError, healthBatchSchema, readHealthBody, sha256 } from './health-contract';
import { authorizeHealthUpload, persistAuthorizedHealthBatch, healthResponse } from './health-server';
import { inspectColumns, parseAlignmentProof, validateColumns, digestBytes } from './health-columns-core.mjs';
import { handleColumnConfirmation } from './health-columns-confirm';
import { handleColumnAdmission } from './health-columns-admission';

export const COLUMNS_RECEIPT = 'songjian.health.columns.receipt/1';
const MAX_FILE = 8 * 1024 * 1024, MAX_MAPPING = 12 * 1024 * 1024;
const encoder = new TextEncoder();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const memberSchema = z.object({ snapshot_id: z.string().uuid(), sha256: hash, proof_sha256: hash.optional() }).strict();
export const columnRunSchema = z.object({ format: z.literal('songjian.health.columns.run/1'), run_id: z.string().uuid(), snapshots: z.array(memberSchema).min(1).max(9) }).strict();
const advanceSchema = z.object({ run_id: z.string().uuid(), manifest_sha256: hash }).strict();
type Member = z.infer<typeof memberSchema>;
type Run = { id: string; device_id: string; manifest_sha: string | null; manifest_key: string | null; admission_manifest_sha: string | null; state: string };
type FileRow = { snapshot_id: string; run_id: string; kind: string; sha: string; object_key: string; bytes: number; metadata: string; metric: string };
type BatchIndex = { id: string; sha: string; count: number };
type Part = { snapshot_id: string; mapping_key: string; mapping_sha: string; batch_index: string; batch_count: number; sample_count: number; skipped_count: number; next_batch: number; accepted_count: number; duplicate_count: number };
function problem(status: number, code: string): never { throw new HealthError(status, code, '请保留原文件，核对接收状态后重试。'); }
const reply = (body: Record<string, unknown>) => healthResponse({ receipt_protocol: COLUMNS_RECEIPT, environment: 'production', ...body });

async function readBytes(request: Request, limit: number) {
 if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') problem(415, 'json_required');
 if (Number(request.headers.get('content-length')) > limit) problem(413, 'body_too_large');
 const reader = request.body?.getReader(); if (!reader) problem(400, 'invalid_json');
 const chunks: Uint8Array[] = []; let size = 0;
 try {
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > limit) problem(413, 'body_too_large'); chunks.push(value); }
 } finally { await reader.cancel().catch(() => {}); }
 if (!size) problem(400, 'invalid_json');
 const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; } return bytes;
}
async function readObject(bucket: R2Bucket, key: string, expected: string, limit: number) {
 const object = await bucket.get(key); if (!object || object.size > limit) problem(503, 'object_unconfirmed');
 const bytes = new Uint8Array(await object.arrayBuffer()); if (await digestBytes(bytes) !== expected) problem(503, 'object_unconfirmed'); return bytes;
}
// Owner-only route calls this after authorize(); upload handlers never expose
// raw contents or accept an arbitrary R2 key supplied by the caller.
export async function readSavedColumnFile(db: D1Database, bucket: R2Bucket, device: string, snapshot: string, kind: string) {
 const file = await getFile(db, device, snapshot, kind); if (!file) problem(404, 'file_not_found');
 return readObject(bucket, file.object_key, file.sha, kind === 'snapshot' ? MAX_FILE : 4096);
}
function decode(bytes: Uint8Array) { return JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)); }
async function saveObject(bucket: R2Bucket, key: string, bytes: Uint8Array, expected: string, limit: number) {
 if (bytes.length > limit) problem(413, 'body_too_large');
 await bucket.put(key, bytes, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' } });
 await readObject(bucket, key, expected, limit);
}
async function active(db: D1Database, device: string) {
 if (!await db.prepare('SELECT id FROM health_devices WHERE id=? AND revoked=0').bind(device).first()) problem(401, 'device_revoked');
}
async function getRun(db: D1Database, id: string, device: string) {
 const run = await db.prepare('SELECT * FROM health_column_runs WHERE id=? AND device_id=?').bind(id, device).first<Run>();
 if (!run) problem(409, 'run_not_found'); return run;
}
async function getFile(db: D1Database, device: string, snapshot: string, kind: string) {
 return db.prepare('SELECT * FROM health_column_files WHERE device_id=? AND snapshot_id=? AND kind=?').bind(device, snapshot, kind).first<FileRow>();
}
async function ensureRun(db: D1Database, id: string, device: string) {
 await db.prepare("INSERT INTO health_column_runs(id,device_id,created_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0) AND (SELECT COUNT(*) FROM health_column_runs WHERE device_id=? AND state NOT IN ('stored','cancelled'))<3 ON CONFLICT(id) DO NOTHING").bind(id, device, new Date().toISOString(), device, device).run();
 const run = await getRun(db, id, device); if (run.state === 'cancelled') problem(409, 'run_cancelled'); return run;
}

async function receiveFile(request: Request, db: D1Database, bucket: R2Bucket, device: string, kind: 'snapshot' | 'proof') {
 const bytes = await readBytes(request, kind === 'snapshot' ? MAX_FILE : 4096), sha = await digestBytes(bytes);
 let snapshot: string, runId: string, metric: string, metadata: unknown;
 try {
  if (kind === 'snapshot') {
   const { snapshot: data, report } = await inspectColumns(bytes); snapshot = data.snapshot_id; runId = data.run_id; metric = data.metric;
   metadata = { ...report, query_start: data.query_start, query_end: data.query_end, exported_at: data.exported_at, needs_proof: new Set(data.sources).size > 1 };
  } else {
   const proof = parseAlignmentProof(bytes); snapshot = proof.snapshot_id; runId = proof.run_id; metric = proof.metric;
   const original = await getFile(db, device, snapshot, 'snapshot');
   if (!original || original.run_id !== runId || original.sha !== proof.snapshot_sha256.toLowerCase() || String(JSON.parse(original.metadata).sample_count) !== proof.checked_count) problem(400, 'alignment_proof_mismatch');
   metadata = proof;
  }
 } catch (e) { if (e instanceof HealthError) throw e; problem(400, 'invalid_column_file'); }
 const run = await ensureRun(db, runId, device), previous = await getFile(db, device, snapshot, kind);
 if (previous) {
  if (previous.sha !== sha || previous.run_id !== runId) problem(409, 'snapshot_conflict');
  await readObject(bucket, previous.object_key, sha, kind === 'snapshot' ? MAX_FILE : 4096); await active(db, device);
  return reply({ result: 'received', object_kind: kind, run_id: runId, snapshot_id: snapshot, request_sha256: sha, bytes: bytes.length, replayed: true });
 }
 if (run.manifest_sha) problem(409, 'run_frozen');
 const key = `health-columns/production/${device}/files/${snapshot}/${kind}/${sha}`;
 await saveObject(bucket, key, bytes, sha, kind === 'snapshot' ? MAX_FILE : 4096);
 // The UNIQUE run/metric/kind constraint also bounds each run to nine files.
 await db.prepare("INSERT INTO health_column_files(device_id,snapshot_id,run_id,kind,sha,object_key,bytes,metadata,metric) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM health_column_runs WHERE id=? AND device_id=? AND manifest_sha IS NULL AND state='receiving') AND EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0) ON CONFLICT DO NOTHING").bind(device, snapshot, runId, kind, sha, key, bytes.length, JSON.stringify(metadata), metric, runId, device, device).run();
 const saved = await getFile(db, device, snapshot, kind);
 if (!saved || saved.sha !== sha || saved.run_id !== runId) problem(409, 'snapshot_conflict');
 await active(db, device);
 return reply({ result: 'received', object_kind: kind, run_id: runId, snapshot_id: snapshot, request_sha256: sha, bytes: bytes.length, replayed: false });
}

async function manifestFor(db: D1Database, bucket: R2Bucket, device: string, run: Run) {
 if (!run.manifest_key || !run.manifest_sha) problem(409, 'run_not_frozen');
 const parsed = columnRunSchema.safeParse(decode(await readObject(bucket, run.manifest_key, run.manifest_sha, 8192)));
 if (!parsed.success || parsed.data.run_id !== run.id) problem(503, 'manifest_unconfirmed');
 return parsed.data;
}
async function finalize(request: Request, db: D1Database, bucket: R2Bucket, device: string) {
 const { text, json } = await readHealthBody(request, 8192, true), parsed = columnRunSchema.safeParse(json);
 if (!parsed.success) problem(400, 'invalid_manifest');
 const input = parsed.data, sha = await sha256(text), run = await getRun(db, input.run_id, device);
 if (run.state === 'cancelled') problem(409, 'run_cancelled');
 if (run.admission_manifest_sha && run.admission_manifest_sha !== sha) problem(409, 'admission_manifest_conflict');
 if (run.manifest_sha && run.manifest_sha !== sha) problem(409, 'manifest_conflict');
 const ids = new Set(), metrics = new Set(), contexts = new Set();
 for (const item of input.snapshots) {
  if (ids.has(item.snapshot_id)) problem(400, 'duplicate_snapshot'); ids.add(item.snapshot_id);
  const file = await getFile(db, device, item.snapshot_id, 'snapshot');
  if (!file || file.run_id !== input.run_id || file.sha !== item.sha256) problem(400, 'snapshot_mismatch');
  if (metrics.has(file.metric)) problem(400, 'duplicate_metric'); metrics.add(file.metric);
  const meta = JSON.parse(file.metadata); contexts.add(JSON.stringify([meta.query_start, meta.query_end, meta.exported_at]));
  if (meta.needs_proof && !item.proof_sha256) problem(400, 'source_alignment_required');
  if (item.proof_sha256) { const proof = await getFile(db, device, item.snapshot_id, 'proof'); if (!proof || proof.run_id !== run.id || proof.sha !== item.proof_sha256) problem(400, 'proof_mismatch'); }
 }
 if (contexts.size !== 1) problem(400, 'mixed_query_context');
 // Freeze the complete submitted snapshot set, never silently discard a file.
 const count = await db.prepare("SELECT COUNT(*) AS n FROM health_column_files WHERE device_id=? AND run_id=? AND kind='snapshot'").bind(device, run.id).first<number>('n');
 if (count !== ids.size) problem(400, 'incomplete_manifest');
 const key = `health-columns/production/${device}/runs/${run.id}/manifest/${sha}`;
 await saveObject(bucket, key, encoder.encode(text), sha, 8192);
 await db.prepare("UPDATE health_column_runs SET manifest_sha=?,manifest_key=?,state='preparing' WHERE id=? AND device_id=? AND manifest_sha IS NULL AND state='receiving' AND (SELECT COUNT(*) FROM health_column_files WHERE device_id=? AND run_id=? AND kind='snapshot')=? AND EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0)").bind(sha, key, run.id, device, device, run.id, ids.size, device).run();
 const saved = await getRun(db, run.id, device); if (saved.manifest_sha !== sha) problem(409, 'manifest_conflict'); await active(db, device);
 return reply({ result: 'received', phase: 'frozen', run_id: run.id, manifest_sha256: sha, request_sha256: sha, snapshot_count: ids.size });
}

// Linear UTF-8 byte accounting. All IDs and body bytes are saved before sample
// persistence. Unknown completeness stays truncated=true.
export function packColumnSamples(result: Awaited<ReturnType<typeof validateColumns>>) {
 const bodies: string[] = []; let items: string[] = [], size = 0, prefix = '';
 const fresh = () => { prefix = JSON.stringify({ schema_version: '1.0', batch_id: crypto.randomUUID(), exported_at: result.exported_at, query: result.query, kind: 'raw_samples', truncated: true }).slice(0, -1) + ',"samples":['; size = encoder.encode(prefix + ']}').length; };
 const flush = () => { if (!items.length) return; const body = prefix + items.join(',') + ']}'; healthBatchSchema.parse(JSON.parse(body)); bodies.push(body); items = []; fresh(); };
 fresh();
 for (const sample of result.samples) {
  const item = JSON.stringify(sample), bytes = encoder.encode(item).length;
  if (items.length && (items.length === 1000 || size + bytes + 1 > 256 * 1024)) flush();
  if (size + bytes > 256 * 1024) problem(400, 'sample_too_large'); size += bytes + (items.length ? 1 : 0); items.push(item);
 }
 flush(); if (bodies.length > 64) problem(400, 'too_many_batches'); return bodies;
}
async function preparePart(db: D1Database, bucket: R2Bucket, device: string, run: Run, member: Member) {
 const file = await getFile(db, device, member.snapshot_id, 'snapshot'); if (!file || file.sha !== member.sha256) problem(503, 'snapshot_unconfirmed');
 const bytes = await readObject(bucket, file.object_key, member.sha256, MAX_FILE), proofs: Uint8Array[] = [];
 if (member.proof_sha256) { const proof = await getFile(db, device, member.snapshot_id, 'proof'); if (!proof || proof.sha !== member.proof_sha256) problem(503, 'proof_unconfirmed'); proofs.push(await readObject(bucket, proof.object_key, proof.sha, 4096)); }
 let result;
 try { result = await validateColumns(bytes, proofs); } catch { problem(400, 'invalid_column_samples'); }
 const bodies = packColumnSamples(result), index: BatchIndex[] = await Promise.all(bodies.map(async body => ({ id: JSON.parse(body).batch_id, sha: await sha256(body), count: JSON.parse(body).samples.length })));
 const mapping = encoder.encode(JSON.stringify({ format: 'songjian.health.columns.mapping/1', run_id: run.id, snapshot_id: member.snapshot_id, snapshot_sha256: member.sha256, bodies })), sha = await digestBytes(mapping);
 const key = `health-columns/production/${device}/runs/${run.id}/mapping/${member.snapshot_id}/${sha}`;
 await saveObject(bucket, key, mapping, sha, MAX_MAPPING);
 // First mapping wins. Losers can leave an unpublished object; they never
// commit samples using their candidate. R2 and D1 are not one transaction.
 await db.prepare("INSERT INTO health_column_parts(device_id,snapshot_id,run_id,mapping_key,mapping_sha,batch_index,batch_count,sample_count,skipped_count) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM health_column_runs WHERE id=? AND device_id=? AND manifest_sha=? AND state='preparing') AND EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0) ON CONFLICT DO NOTHING").bind(device, member.snapshot_id, run.id, key, sha, JSON.stringify(index), bodies.length, result.samples.length, result.report.skipped_end_boundary, run.id, device, run.manifest_sha, device).run();
}
async function partsFor(db: D1Database, device: string, run: Run) { return (await db.prepare('SELECT * FROM health_column_parts WHERE device_id=? AND run_id=? ORDER BY snapshot_id').bind(device, run.id).all<Part>()).results; }
async function progress(db: D1Database, device: string, run: Run, members: Member[]) {
 const parts = await partsFor(db, device, run);
 const prepared = parts.length === members.length && parts.every(p => members.some(m => m.snapshot_id === p.snapshot_id));
 for (const p of parts) if (![p.next_batch, p.batch_count, p.sample_count, p.skipped_count, p.accepted_count, p.duplicate_count].every(n => Number.isSafeInteger(n) && n >= 0) || p.next_batch > p.batch_count) problem(503, 'progress_unconfirmed');
 let stored = prepared && parts.every(p => p.next_batch === p.batch_count);
 if (stored) {
  // Read committed counts again, independently of the progress counters. No
  // original sample content is returned to the upload-only token.
  for (const p of parts) {
   const index: BatchIndex[] = JSON.parse(p.batch_index); if (index.length !== p.batch_count) problem(503, 'progress_unconfirmed');
   const rows = (await db.prepare("SELECT b.id,b.state,b.sample_count,b.accepted_count,b.duplicate_count FROM json_each(?) j LEFT JOIN health_batches b ON b.id=json_extract(j.value,'$.id') AND b.device_id=? ORDER BY CAST(j.key AS INTEGER)").bind(p.batch_index, device).all<{ id: string; state: string; sample_count: number; accepted_count: number; duplicate_count: number }>()).results;
   let accepted = 0, duplicates = 0;
   for (let i = 0; i < index.length; i++) { const b = rows[i]; if (!b || b.id !== index[i].id || b.state !== 'committed' || b.sample_count !== index[i].count || ![b.accepted_count, b.duplicate_count].every(n => Number.isSafeInteger(n) && n >= 0) || b.accepted_count + b.duplicate_count !== b.sample_count) problem(503, 'progress_unconfirmed'); accepted += b.accepted_count; duplicates += b.duplicate_count; }
   if (accepted !== p.accepted_count || duplicates !== p.duplicate_count || accepted + duplicates !== p.sample_count) problem(503, 'progress_unconfirmed');
  }
  await db.prepare("UPDATE health_column_runs SET state='stored' WHERE id=? AND device_id=? AND state<>'cancelled' AND EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0)").bind(run.id, device, device).run();
 }
 const current = await getRun(db, run.id, device); if (current.state === 'cancelled') problem(409, 'run_cancelled'); await active(db, device);
 stored = stored && current.state === 'stored';
 return reply({ result: stored ? 'stored' : 'pending', phase: !prepared ? 'preparing' : stored ? 'complete' : 'processing', run_id: run.id, manifest_sha256: run.manifest_sha, snapshot_count: members.length, prepared_snapshots: parts.length, batch_count: parts.reduce((n,p)=>n+p.batch_count,0), committed_batches: parts.reduce((n,p)=>n+p.next_batch,0), sample_count: parts.reduce((n,p)=>n+p.sample_count,0), accepted_count: parts.reduce((n,p)=>n+p.accepted_count,0), duplicate_count: parts.reduce((n,p)=>n+p.duplicate_count,0), skipped_end_boundary: parts.reduce((n,p)=>n+p.skipped_count,0), collection_complete: false });
}
async function advance(request: Request, db: D1Database, bucket: R2Bucket, device: string) {
 const { json } = await readHealthBody(request, 1024, true), input = advanceSchema.safeParse(json); if (!input.success) problem(400, 'invalid_progress_request');
 const run = await getRun(db, input.data.run_id, device); if (run.state === 'cancelled') problem(409, 'run_cancelled'); if (run.manifest_sha !== input.data.manifest_sha256) problem(409, 'manifest_conflict');
 const manifest = await manifestFor(db, bucket, device, run), parts = await partsFor(db, device, run);
 const missing = manifest.snapshots.find(m => !parts.some(p => p.snapshot_id === m.snapshot_id));
 if (missing) { await preparePart(db, bucket, device, run, missing); return progress(db, device, run, manifest.snapshots); }
 const part = parts.find(p => p.next_batch < p.batch_count);
 if (part) {
  const mapping = decode(await readObject(bucket, part.mapping_key, part.mapping_sha, MAX_MAPPING));
  const index: BatchIndex[] = JSON.parse(part.batch_index), i = part.next_batch;
  if (mapping.format !== 'songjian.health.columns.mapping/1' || mapping.run_id !== run.id || mapping.snapshot_id !== part.snapshot_id || !Array.isArray(mapping.bodies) || mapping.bodies.length !== part.batch_count || index.length !== part.batch_count) problem(503, 'mapping_unconfirmed');
  const body = mapping.bodies[i]; if (typeof body !== 'string' || await sha256(body) !== index[i].sha) problem(503, 'mapping_unconfirmed');
  const batch = JSON.parse(body); if (batch.batch_id !== index[i].id || batch.samples.length !== index[i].count) problem(503, 'mapping_unconfirmed');
  const { row } = await persistAuthorizedHealthBatch(db, { id: device }, body, batch, true, { runId: run.id, manifestSha: run.manifest_sha! });
  // CAS means concurrent replays advance exactly once; an old request cannot
  // overwrite later counters. A crash after commit retries this SAME body.
  await db.prepare("UPDATE health_column_parts SET next_batch=next_batch+1,accepted_count=accepted_count+?,duplicate_count=duplicate_count+? WHERE device_id=? AND snapshot_id=? AND next_batch=? AND EXISTS(SELECT 1 FROM health_column_runs WHERE id=? AND device_id=? AND state<>'cancelled') AND EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0)").bind(row.accepted_count, row.duplicate_count, device, part.snapshot_id, i, run.id, device, device).run();
 }
 return progress(db, device, run, manifest.snapshots);
}
export async function handleHealthColumns(request: Request, db: D1Database | undefined, bucket: R2Bucket | undefined, action: string) {
 if (action === 'confirm') return handleColumnConfirmation(request, db);
 if (action === 'admit') return handleColumnAdmission(request, db);
 try {
  const device = await authorizeHealthUpload(request, db); if (!bucket) problem(503, 'storage_unavailable');
  if (action === 'snapshots' || action === 'proofs') return await receiveFile(request, db!, bucket, device.id, action === 'snapshots' ? 'snapshot' : 'proof');
  if (action === 'finalize') return await finalize(request, db!, bucket, device.id);
  if (action === 'advance') return await advance(request, db!, bucket, device.id);
  if (action === 'cancel') {
   const { json } = await readHealthBody(request, 1024, true), input = z.object({ run_id: z.string().uuid() }).strict().safeParse(json); if (!input.success) problem(400, 'invalid_run');
   await db!.prepare("UPDATE health_column_runs SET state='cancelled' WHERE id=? AND device_id=? AND state<>'stored' AND EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0)").bind(input.data.run_id, device.id, device.id).run();
   const run = await getRun(db!, input.data.run_id, device.id); if (run.state !== 'cancelled') problem(409, 'already_stored'); await active(db!, device.id);
   return reply({ result: 'cancelled', run_id: run.id, data_deleted: false });
  }
  problem(404, 'unknown_action');
 } catch (error) {
  const retry = !(error instanceof HealthError) || error.status >= 500 || error.status === 429;
  return reply({ result: retry ? 'retry_later' : 'rejected', code: error instanceof HealthError ? error.code : 'storage_unavailable', ...(retry ? { retry_after_seconds: 60 } : {}) });
 }
}
