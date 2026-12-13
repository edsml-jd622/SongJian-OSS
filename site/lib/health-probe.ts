import { healthBatchSchema, HealthError, readHealthBody, sha256, stableJson } from './health-contract';

// Public transport fixtures only. This module has no storage bindings, logs,
// outbound calls, timers or per-request global state. Never call health-server.
export const PROBE_MARKER = 'Bearer synthetic-health-probe';
export const probeScenarios = ['ok', 'replay', 'bad-json', 'html', 'wrong-id', 'wrong-count', 'unauthorized', 'invalid-batch', 'conflict', 'too-large', 'wrong-type', 'rate-limited', 'unavailable', 'false-success'] as const;
export function probeExample() {
 return {
  schema_version: '1.0', batch_id: '8aeb3cbf-394d-4cbd-b80b-4d481a2a2dc8',
  exported_at: '2026-10-14T12:00:00+01:00',
  query: { start: '2026-10-13T00:00:00+01:00', end: '2026-10-14T00:00:00+01:00' },
  kind: 'raw_samples', truncated: false,
  samples: [
   { metric: 'step_count', value: 125, unit: 'count', start_time: '2026-10-13T08:30:00+01:00', end_time: '2026-10-13T08:35:00+01:00', source: 'Synthetic Probe' },
   { metric: 'sleep_analysis', stage: 'Core', start_time: '2026-10-13T01:15:00+01:00', source: 'Synthetic Probe' },
  ],
 };
}
function probeHeaders(extra: Record<string, string> = {}) {
 return { 'Cache-Control': 'private, no-store', 'X-Health-Probe': 'synthetic-v1', 'X-Health-Probe-Persistence': 'none', 'X-Content-Type-Options': 'nosniff', ...extra };
}
function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
 return Response.json(body, { status, headers: probeHeaders(extra) });
}
function failure(code: string, status: number) {
 return json({ status: 'rejected', code, probe: true, persisted: false }, status);
}
export function probeManifest() {
 return json({
  probe: true, persisted: false, scope: 'transport_only',
  instructions: 'POST only the fixed synthetic example or an empty samples array. No real health data or real token. Mock committed/replayed do not represent storage.',
  headers: { 'Content-Type': 'application/json', Authorization: PROBE_MARKER },
  example: probeExample(),
  scenarios: probeScenarios.map(name => ({ name, path: '/api/health/probe/' + name })),
  limit_bytes: 4096, limit_samples: 2, retry_after_seconds: 7,
 });
}

export async function handleHealthProbe(request: Request, scenario: string, exactUtf8 = false) {
 try {
  if (request.method !== 'POST') return json({ code: 'post_required', probe: true, persisted: false }, 405, { Allow: 'POST' });
  if (!(probeScenarios as readonly string[]).includes(scenario)) return failure('unknown_scenario', 404);
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return failure('https_required', 400);
  // This public, non-secret marker checks header delivery. Real health tokens
  // are deliberately rejected; they must never be used on this test endpoint.
  if (request.headers.get('authorization') !== PROBE_MARKER) return failure('synthetic_marker_required', 401);
  const { text, json: input } = await readHealthBody(request, 4096, exactUtf8);
  const parsed = healthBatchSchema.safeParse(input);
  if (!parsed.success) return failure('synthetic_fixture_required', 400);
  const batch = parsed.data, fixture = probeExample();
  // Restrict content to known fictional values, not merely a claimed source.
  // Permit a fresh batch UUID, reordered JSON keys, and 0–2 fixture samples.
  const known = fixture.samples.map(s => stableJson(s));
  const { batch_id: ignoredId, samples: ignoredSamples, ...envelope } = input as Record<string, unknown>;
  const { batch_id: fixtureId, samples: fixtureSamples, ...expected } = fixture;
  if (stableJson(envelope) !== stableJson(expected) || batch.samples.length > 2 || batch.samples.some(s => !known.includes(stableJson(s)))) return failure('synthetic_fixture_required', 400);
  const hash = await sha256(text);
  const headers = { 'X-Health-Probe-Body-Sha256': hash };
  const mock = { status: 'committed', batch_id: batch.batch_id, sample_count: batch.samples.length, accepted_count: batch.samples.length, duplicate_count: 0, replayed: scenario === 'replay', deduplication: 'uuid_or_approximate_fingerprint', probe: true, persisted: false, request_sha256: hash };
  switch (scenario) {
   case 'bad-json': return new Response('{synthetic-invalid-json', { status: 200, headers: probeHeaders({ ...headers, 'Content-Type': 'application/json' }) });
   case 'html': return new Response('<!doctype html><title>Synthetic probe</title><p>Transport fixture only.</p>', { status: 200, headers: probeHeaders({ ...headers, 'Content-Type': 'text/html; charset=utf-8' }) });
   case 'wrong-id': return json({ ...mock, batch_id: batch.batch_id === '11111111-1111-4111-8111-111111111111' ? '22222222-2222-4222-8222-222222222222' : '11111111-1111-4111-8111-111111111111' }, 200, headers);
   case 'wrong-count': return json({ ...mock, sample_count: batch.samples.length + 1 }, 200, headers);
   case 'unauthorized': return json({ status: 'rejected', code: 'synthetic_unauthorized', probe: true, persisted: false }, 401, headers);
   case 'invalid-batch': return json({ status: 'rejected', code: 'synthetic_invalid_batch', probe: true, persisted: false }, 400, headers);
   case 'conflict': return json({ status: 'rejected', code: 'synthetic_conflict', probe: true, persisted: false }, 409, headers);
   case 'too-large': return json({ status: 'rejected', code: 'synthetic_too_large', probe: true, persisted: false }, 413, headers);
   case 'wrong-type': return json({ status: 'rejected', code: 'synthetic_wrong_type', probe: true, persisted: false }, 415, headers);
   case 'rate-limited': return json({ status: 'rejected', code: 'synthetic_rate_limited', probe: true, persisted: false }, 429, { ...headers, 'Retry-After': '7' });
   case 'unavailable': return json({ status: 'unconfirmed', code: 'synthetic_unavailable', probe: true, persisted: false }, 503, headers);
   // A committed-looking JSON on HTTP 503 exposes body-only confirmation bugs.
   case 'false-success': return json(mock, 503, headers);
   default: return json(mock, 200, headers);
  }
 } catch (error) {
  if (error instanceof HealthError) return failure(error.code, error.status);
  return failure('probe_unavailable', 503);
 }
}
