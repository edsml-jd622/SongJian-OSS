import { HealthError, sha256 } from './health-contract';
import { healthResponse, persistHealthBatch } from './health-server';
import { NATIVE_RECEIPT_PROTOCOL } from './health-native-contract';

export async function handleHealthNativeSync(request: Request, db: D1Database | undefined) {
 const envelope = { receipt_protocol: NATIVE_RECEIPT_PROTOCOL, environment: 'production' };
 try {
  const { row, replayed } = await persistHealthBatch(request, db, true);
  // Issue success only from the verified committed row; hash its saved file.
  return healthResponse({ ...envelope, result: 'stored', batch_id: row.id,
   request_sha256: await sha256(row.raw_payload), sample_count: row.sample_count,
   accepted_count: row.accepted_count, duplicate_count: row.duplicate_count, replayed });
 } catch (error) {
  const retry = !(error instanceof HealthError) || error.status === 429 || error.status >= 500;
  const code = error instanceof HealthError ? error.code : 'storage_unavailable';
  // A reply/read can fail after commit. Never claim persisted:false here.
  return healthResponse({ ...envelope, result: retry ? 'retry_later' : 'rejected', code,
   ...(retry ? { retry_after_seconds: 60 } : {}) }, 200,
   code === 'rate_limited' ? { 'Retry-After': '60' } : {});
 }
}
