import { healthBatchSchema, HealthError, readHealthBody, sha256, stableJson, normalizeHealthSample } from './health-contract';

export function healthResponse(body: unknown, status = 200, extra: Record<string, string> = {}) {
 return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...extra } });
}
export function healthFailure(error: unknown) {
 if (error instanceof HealthError) return healthResponse({ status: 'rejected', code: error.code, error: error.message }, error.status, error.status === 429 ? { 'Retry-After': '60' } : {});
 // Never log a raw request, sample, token, or database exception.
 return healthResponse({ status: 'unconfirmed', code: 'storage_unavailable', error: '暂未确认写入，请保留原批次并稍后重试。' }, 503);
}
type BatchRow = { id: string; device_id: string; payload_hash: string; raw_payload: string; write_nonce: string; state: string; sample_count: number; accepted_count: number; duplicate_count: number };
function receipt(row: BatchRow, replayed: boolean) {
 return healthResponse({ status: 'committed', batch_id: row.id, sample_count: row.sample_count, accepted_count: row.accepted_count, duplicate_count: row.duplicate_count, replayed, deduplication: 'uuid_or_approximate_fingerprint' });
}
export async function handleHealthSync(request: Request, db: D1Database | undefined) {
 try {
  const { row, replayed } = await persistHealthBatch(request, db);
  return receipt(row, replayed);
 } catch (error) { return healthFailure(error); }
}

// Both transports use the same authentication, rate counter and transaction.
// Native mode additionally requires byte-for-byte replay of the saved UTF-8 file.
export async function persistHealthBatch(request: Request, db: D1Database | undefined, exactFile = false) {
  const device = await authorizeHealthUpload(request, db);
  const { text, json } = await readHealthBody(request, undefined, exactFile);
  return persistAuthorizedHealthBatch(db!, device, text, json, exactFile);
}

export async function authorizeHealthUpload(request: Request, db: D1Database | undefined) {
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new HealthError(400, 'https_required', '健康上传必须使用 HTTPS。');
  const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) throw new HealthError(401, 'invalid_token', '需要有效的健康上传令牌。');
  if (!db) throw new HealthError(503, 'storage_unavailable', '数据库暂不可用。');
  const device = await db.prepare('SELECT id FROM health_devices WHERE token_hash=? AND revoked=0').bind(await sha256(token)).first<{ id: string }>();
  if (!device) throw new HealthError(401, 'invalid_token', '健康令牌无效或已撤销。');
  const window = Math.floor(Date.now() / 60000);
  const limited = await db.prepare('UPDATE health_devices SET rate_count=CASE WHEN rate_window=? THEN rate_count+1 ELSE 1 END,rate_window=? WHERE id=? AND revoked=0 AND (rate_window<>? OR rate_count<30) RETURNING id').bind(window, window, device.id, window).first();
  if (!limited) throw new HealthError(429, 'rate_limited', '上传过于频繁，请稍后重试。');
  return device;
}

// Internal shared persistence core. Call only with the device returned by the
// upload authorizer in the SAME request; never accept a device ID from JSON.
export async function persistAuthorizedHealthBatch(db: D1Database, device: { id: string }, text: string, json: unknown, exactFile = true, scope?: { runId: string; manifestSha: string }) {
  const parsed = healthBatchSchema.safeParse(json);
  if (!parsed.success) throw new HealthError(400, 'invalid_batch', '批次格式未通过校验，请核对版本、时间偏移、样本类型和数量。');
  const batch = parsed.data, hash = await sha256(stableJson(json));
  const previous = await db.prepare('SELECT * FROM health_batches WHERE id=?').bind(batch.batch_id).first<BatchRow>();
  if (previous) {
   if (previous.device_id !== device.id || previous.payload_hash !== hash || (exactFile && previous.raw_payload !== text)) throw new HealthError(409, 'batch_conflict', '批次编号已用于不同内容或设备，不能覆盖。');
   if (previous.state === 'committed') { verifyCounts(previous, batch.samples.length); return { row: previous, replayed: true }; }
   throw new HealthError(503, 'batch_unconfirmed', '此批次尚未确认，请使用相同内容重试。');
  }
  const samples = await Promise.all(batch.samples.map(normalizeHealthSample));
  const nonce = crypto.randomUUID(), stamp = new Date().toISOString();
  // D1 batch is a transaction. A per-attempt nonce gates all writes: concurrent
  // requests with the same batch_id cannot insert into another request's batch.
  // Raw payload and normalized samples commit together; no post-response writes.
  await db.batch([
   db.prepare("INSERT INTO health_batches (id,device_id,payload_hash,raw_payload,kind,schema_version,query_start,query_end,received_at,exported_at,state,write_nonce,sample_count,accepted_count,duplicate_count) SELECT ?,?,?,?,?,?,?,?,?,?,'pending',?,?,0,0 WHERE EXISTS (SELECT 1 FROM health_devices WHERE id=? AND revoked=0)" + (scope ? " AND EXISTS (SELECT 1 FROM health_column_runs WHERE id=? AND device_id=? AND manifest_sha=? AND state='preparing')" : '') + ' ON CONFLICT(id) DO NOTHING').bind(batch.batch_id, device.id, hash, text, batch.kind, batch.schema_version, batch.query.start, batch.query.end, stamp, batch.exported_at, nonce, samples.length, device.id, ...(scope ? [scope.runId, device.id, scope.manifestSha] : [])),
   db.prepare("INSERT INTO health_samples (id,first_batch_id,metric,raw_sample,start_utc,end_utc,unit,source,identity_quality,quality_flags,received_at) SELECT json_extract(value,'$.id'),?,json_extract(value,'$.metric'),json_extract(value,'$.raw_sample'),json_extract(value,'$.start_utc'),json_extract(value,'$.end_utc'),json_extract(value,'$.unit'),json_extract(value,'$.source'),json_extract(value,'$.identity_quality'),json_extract(value,'$.quality_flags'),? FROM json_each(?) WHERE EXISTS (SELECT 1 FROM health_batches WHERE id=? AND write_nonce=? AND state='pending') ON CONFLICT(id) DO NOTHING").bind(batch.batch_id, stamp, JSON.stringify(samples), batch.batch_id, nonce),
   db.prepare("UPDATE health_batches SET accepted_count=(SELECT COUNT(*) FROM health_samples WHERE first_batch_id=?),duplicate_count=sample_count-(SELECT COUNT(*) FROM health_samples WHERE first_batch_id=?),state='committed' WHERE id=? AND write_nonce=? AND state='pending'").bind(batch.batch_id, batch.batch_id, batch.batch_id, nonce),
   db.prepare("UPDATE health_devices SET last_seen=? WHERE id=? AND revoked=0 AND EXISTS (SELECT 1 FROM health_batches WHERE id=? AND write_nonce=? AND state='committed')").bind(stamp, device.id, batch.batch_id, nonce),
  ]);
  const saved = await db.prepare('SELECT * FROM health_batches WHERE id=?').bind(batch.batch_id).first<BatchRow>();
  if (!saved) throw new HealthError(401, 'device_revoked', '设备已撤销，未写入。');
  if (saved.device_id !== device.id || saved.payload_hash !== hash || (exactFile && saved.raw_payload !== text)) throw new HealthError(409, 'batch_conflict', '批次编号冲突，未覆盖已有数据。');
  if (saved.state !== 'committed') throw new HealthError(503, 'batch_unconfirmed', '尚未确认写入，请保留批次并重试。');
  verifyCounts(saved, batch.samples.length);
  return { row: saved, replayed: exactFile && saved.write_nonce !== nonce };
}
function verifyCounts(row: BatchRow, expected: number) {
 if (row.sample_count !== expected || ![row.sample_count, row.accepted_count, row.duplicate_count].every(n => Number.isSafeInteger(n) && n >= 0) || row.accepted_count + row.duplicate_count !== expected) throw new HealthError(503, 'batch_unconfirmed', '保存计数未确认，请保留原文件。');
}
