import { handleHealthProbe, PROBE_MARKER, probeExample } from './health-probe';
import { NATIVE_RECEIPT_PROTOCOL } from './health-native-contract';

// No persistence import, DB binding, logs or outbound calls. Synthetic only.
export const nativeProbeScenarios = ['ok', 'replay', 'wrong-id', 'wrong-hash', 'wrong-count', 'wrong-environment', 'rate-limited', 'unavailable', 'rejected', 'bad-json', 'html', 'old-false-success'] as const;
function reply(body: unknown, status = 200, extra: Record<string, string> = {}) {
 return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Health-Probe': 'native-synthetic-v1', 'X-Health-Probe-Persistence': 'none', ...extra } });
}
const envelope = { receipt_protocol: NATIVE_RECEIPT_PROTOCOL, environment: 'synthetic', probe: true, persisted: false };
export function nativeProbeManifest() {
 return reply({ ...envelope, scope: 'transport_only', example: probeExample(),
  headers: { 'Content-Type': 'application/json', Authorization: PROBE_MARKER },
  scenarios: nativeProbeScenarios.map(name => ({ name, path: '/api/health/native/v1/probe/' + name })) });
}
export async function handleHealthNativeProbe(request: Request, scenario: string) {
 if (!(nativeProbeScenarios as readonly string[]).includes(scenario)) return reply({ ...envelope, result: 'rejected', code: 'unknown_scenario' }, 404);
 // Reuse the bounded fictional fixture allowlist. No real token accepted.
 const validated = await handleHealthProbe(request, 'ok', true);
 const old = await validated.json() as Record<string, unknown>;
 if (validated.status !== 200) return reply({ ...envelope, result: 'rejected', code: old.code }, validated.status);
 const mock = { ...envelope, result: 'stored', batch_id: old.batch_id, request_sha256: old.request_sha256,
  sample_count: old.sample_count, accepted_count: old.accepted_count, duplicate_count: 0, replayed: scenario === 'replay' };
 switch (scenario) {
  case 'wrong-id': return reply({ ...mock, batch_id: old.batch_id === '11111111-1111-4111-8111-111111111111' ? '22222222-2222-4222-8222-222222222222' : '11111111-1111-4111-8111-111111111111' });
  case 'wrong-hash': return reply({ ...mock, request_sha256: '0'.repeat(64) });
  case 'wrong-count': return reply({ ...mock, sample_count: Number(old.sample_count) + 1 });
  case 'wrong-environment': return reply({ ...mock, environment: 'production' });
  case 'rate-limited': return reply({ ...envelope, result: 'retry_later', code: 'rate_limited', retry_after_seconds: 7 }, 200, { 'Retry-After': '7' });
  case 'unavailable': return reply({ ...envelope, result: 'retry_later', code: 'storage_unavailable', retry_after_seconds: 60 });
  case 'rejected': return reply({ ...envelope, result: 'rejected', code: 'batch_conflict' });
  case 'old-false-success': return reply(old, 503);
  case 'bad-json': return new Response('{invalid', { headers: { 'Cache-Control': 'private, no-store' } });
  case 'html': return new Response('<!doctype html><title>Synthetic fixture</title>', { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'private, no-store' } });
  default: return reply(mock);
 }
}
