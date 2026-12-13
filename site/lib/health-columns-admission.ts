import { z } from 'zod';
import { HealthError, readHealthBody, sha256 } from './health-contract';
import { authorizeHealthUpload, healthResponse } from './health-server';

export const COLUMN_ADMISSION = 'songjian.health.columns.admission/1';
const schema = z.object({
 format: z.literal('songjian.health.columns.admit/1'),
 run_id: z.string().uuid(), manifest_sha256: z.string().regex(/^[a-f0-9]{64}$/), challenge: z.string().uuid(),
}).strict();
type Run = { device_id: string; admission_manifest_sha: string | null; manifest_sha: string | null; state: string };
const reply = (body: Record<string, unknown>) => healthResponse({ receipt_protocol: COLUMN_ADMISSION, environment: 'production', ...body });
function reject(code: string): never { throw new HealthError(409, code, '请保留原文件和准入请求，核对运行状态。'); }

// No R2, snapshots, samples or implicit cancellation. The conditional INSERT
// and read-back share one D1 transaction. Legacy receivers use the SAME table
// and quota, so concurrent old/new clients cannot reserve separate allowances.
export async function handleColumnAdmission(request: Request, db: D1Database | undefined) {
 let binding: Record<string, string> = {};
 try {
  const device = await authorizeHealthUpload(request, db);
  const { text, json } = await readHealthBody(request, 1024, true), parsed = schema.safeParse(json);
  if (!parsed.success) throw new HealthError(400, 'invalid_admission_request', '准入请求格式无效。');
  const input = parsed.data;
  binding = { run_id: input.run_id, manifest_sha256: input.manifest_sha256, challenge: input.challenge, request_sha256: await sha256(text) };
  const [insert, runs, devices] = await db!.batch([
   db!.prepare("INSERT INTO health_column_runs(id,device_id,created_at,admission_manifest_sha) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM health_devices WHERE id=? AND revoked=0) AND (SELECT COUNT(*) FROM health_column_runs WHERE device_id=? AND state NOT IN ('stored','cancelled'))<3 ON CONFLICT(id) DO NOTHING").bind(input.run_id, device.id, new Date().toISOString(), input.manifest_sha256, device.id, device.id),
   db!.prepare('SELECT device_id,admission_manifest_sha,manifest_sha,state FROM health_column_runs WHERE id=?').bind(input.run_id),
   db!.prepare('SELECT id FROM health_devices WHERE id=? AND revoked=0').bind(device.id),
  ]) as [D1Result, D1Result<Run>, D1Result<{ id: string }>];
  if (!devices.results.length) reject('device_revoked');
  const run = runs.results[0];
  if (!run) reject('run_quota_exceeded');
  if (run.device_id !== device.id) reject('run_conflict');
  if (run.state === 'cancelled') reject('run_cancelled');
  if (run.state === 'stored') reject('already_stored');
  // Never adopt a legacy run: its uploader may already be finalizing a
  // different manifest. It must resume through its original immutable files.
  if (!run.admission_manifest_sha) reject('legacy_run_requires_resume');
  if (run.admission_manifest_sha !== input.manifest_sha256 || (run.manifest_sha && run.manifest_sha !== input.manifest_sha256)) reject('admission_manifest_conflict');
  if (!['receiving', 'preparing'].includes(run.state)) reject('run_state_unconfirmed');
  return reply({ ...binding, result: 'admitted', replayed: insert.meta.changes === 0, expires_at: null, collection_complete: false });
 } catch (error) {
  const retry = !(error instanceof HealthError) || error.status >= 500 || error.status === 429;
  return reply({ ...binding, result: retry ? 'retry_later' : 'rejected', code: error instanceof HealthError ? error.code : 'admission_unavailable', ...(retry ? { retry_after_seconds: 60 } : {}) });
 }
}
