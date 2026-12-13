import { z } from 'zod';
import { HealthError, readHealthBody, sha256, stableJson } from './health-contract';

// Public transport fixtures ONLY: no DB/R2, health-server, logs or transport.
const protocol = 'songjian.health.columns.receipt/1';
const runId = '11111111-1111-4111-8111-111111111111';
const snapshotId = '22222222-2222-4222-8222-222222222222';
export const columnProbeScenarios = ['snapshot','proof','finalize','pending','stored','replay','wrong-id','wrong-hash','wrong-count','wrong-environment','rate-limited','http-rate-limited','unavailable','bad-json','html','false-success','confirm-pending','confirm-confirmed','confirm-wrong-challenge','confirm-false-success'] as const;
const envelope = { receipt_protocol: protocol, environment: 'synthetic', probe: true, persisted: false };
const marker = 'Bearer synthetic-health-probe';
const hash = z.string().regex(/^[a-f0-9]{64}$/);
function headers(extra: Record<string,string> = {}) { return { 'Cache-Control': 'private, no-store', 'X-Health-Probe': 'columns-synthetic-v1', 'X-Health-Probe-Persistence': 'none', 'X-Content-Type-Options': 'nosniff', ...extra }; }
function reply(body: Record<string,unknown>, status = 200, extra: Record<string,string> = {}) { return Response.json({ ...envelope, ...body }, { status, headers: headers(extra) }); }
function fixture() {
 return { format:'songjian.health.columns/1',snapshot_id:snapshotId,run_id:runId,metric:'step_count',sample_count:'2',query_start:'2026-10-13T00:00:00+01:00',query_end:'2026-10-14T00:00:00+01:00',exported_at:'2026-10-14T01:00:00+01:00',starts:['2026-10-13T08:30:00+01:00','2026-10-13T08:31:00+01:00'],ends:['2026-10-13T08:30:00+01:00','2026-10-13T08:31:00+01:00'],values:['0','0.5'],units:['count','count'],sources:['Synthetic Columns A','Synthetic Columns B'],types:['Steps','Steps'] };
}
const proofSchema = z.object({ format:z.literal('songjian.health.columns.alignment/1'),snapshot_id:z.literal(snapshotId),run_id:z.literal(runId),snapshot_sha256:hash,metric:z.literal('step_count'),checked_count:z.literal('2'),checks:z.literal('all_rows_start_end_value_source') }).strict();
const manifestSchema = z.object({ format:z.literal('songjian.health.columns.run/1'),run_id:z.literal(runId),snapshots:z.tuple([z.object({ snapshot_id:z.literal(snapshotId),sha256:hash,proof_sha256:hash }).strict()]) }).strict();
const advanceSchema = z.object({ run_id:z.literal(runId),manifest_sha256:hash }).strict();
const confirmSchema = z.object({ format:z.literal('songjian.health.columns.confirm/1'),run_id:z.literal(runId),manifest_sha256:hash,challenge:z.string().uuid() }).strict();
export async function columnProbeManifest() {
 const snapshot = fixture(), snapshotText = JSON.stringify(snapshot);
 const proof = { format:'songjian.health.columns.alignment/1',snapshot_id:snapshotId,run_id:runId,snapshot_sha256:await sha256(snapshotText),metric:'step_count',checked_count:'2',checks:'all_rows_start_end_value_source' };
 const manifest = { format:'songjian.health.columns.run/1',run_id:runId,snapshots:[{snapshot_id:snapshotId,sha256:await sha256(snapshotText),proof_sha256:await sha256(JSON.stringify(proof))}] };
 return reply({ scope:'transport_only', instructions:'仅用此固定虚构内容和公开标记。各步骤不保存状态、不验证跨请求的文件关联；模拟 stored 不能用于健康同步或归档。保存后的实际 SHA 应由手机计算并绑定。',limit_bytes:4096,headers:{'Content-Type':'application/json',Authorization:marker},examples:{snapshot,proof,manifest,advance:{run_id:runId,manifest_sha256:await sha256(JSON.stringify(manifest))}},scenarios:columnProbeScenarios.map(name=>({name,path:'/api/health/columns/probe/'+name})) });
}
export async function handleColumnProbe(request: Request, scenario: string) {
 try {
  if (request.method !== 'POST') return reply({result:'rejected',code:'post_required'},405,{Allow:'POST'});
  if (!(columnProbeScenarios as readonly string[]).includes(scenario)) return reply({result:'rejected',code:'unknown_scenario'},404);
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && !['127.0.0.1','localhost','[::1]'].includes(url.hostname)) return reply({result:'rejected',code:'https_required'},400);
  if (request.headers.get('authorization') !== marker) return reply({result:'rejected',code:'synthetic_marker_required'},401);
  const {text,json} = await readHealthBody(request,4096,true), digest = await sha256(text);
  const extra = {'X-Health-Probe-Body-Sha256':digest};
  if (scenario === 'snapshot') {
   if (stableJson(json) !== stableJson(fixture())) return reply({result:'rejected',code:'synthetic_fixture_required'},400);
   return reply({result:'received',object_kind:'snapshot',run_id:runId,snapshot_id:snapshotId,request_sha256:digest,bytes:new TextEncoder().encode(text).length,replayed:false},200,extra);
  }
  if (scenario === 'proof') {
   if (!proofSchema.safeParse(json).success) return reply({result:'rejected',code:'synthetic_fixture_required'},400);
   return reply({result:'received',object_kind:'proof',run_id:runId,snapshot_id:snapshotId,request_sha256:digest,bytes:new TextEncoder().encode(text).length,replayed:false},200,extra);
  }
  if (scenario === 'finalize') {
   if (!manifestSchema.safeParse(json).success) return reply({result:'rejected',code:'synthetic_fixture_required'},400);
   return reply({result:'received',phase:'frozen',run_id:runId,request_sha256:digest,manifest_sha256:digest,snapshot_count:1},200,extra);
  }
  if (scenario.startsWith('confirm-')) {
   const parsed = confirmSchema.safeParse(json); if (!parsed.success) return reply({result:'rejected',code:'synthetic_fixture_required'},400);
   const mock = {receipt_protocol:'songjian.health.columns.confirmation/1',result:scenario==='confirm-pending'?'pending':'confirmed',run_id:runId,manifest_sha256:parsed.data.manifest_sha256,challenge:parsed.data.challenge,request_sha256:digest,snapshot_count:1,source_sample_count:2,sample_count:2,skipped_end_boundary:0,accepted_count:2,duplicate_count:0,batch_count:1,committed_batches:1,collection_complete:false};
   return reply({...mock,...(scenario==='confirm-wrong-challenge'?{challenge:parsed.data.challenge===runId?snapshotId:runId}:{})},scenario==='confirm-false-success'?503:200,extra);
  }
  const parsed = advanceSchema.safeParse(json);
  if (!parsed.success) return reply({result:'rejected',code:'synthetic_fixture_required'},400);
  const mock = {result:'stored',phase:'complete',run_id:runId,manifest_sha256:parsed.data.manifest_sha256,snapshot_count:1,prepared_snapshots:1,batch_count:1,committed_batches:1,sample_count:2,accepted_count:2,duplicate_count:0,skipped_end_boundary:0,collection_complete:false};
  switch (scenario) {
   case 'pending': return reply({...mock,result:'pending',phase:'processing',committed_batches:0,accepted_count:0},200,extra);
   case 'replay': return reply({...mock,accepted_count:0,duplicate_count:2},200,extra);
   case 'wrong-id': return reply({...mock,run_id:snapshotId},200,extra);
   case 'wrong-hash': return reply({...mock,manifest_sha256:parsed.data.manifest_sha256==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64)},200,extra);
   case 'wrong-count': return reply({...mock,sample_count:3},200,extra);
   case 'wrong-environment': return reply({...mock,environment:'production'},200,extra);
   case 'rate-limited': case 'http-rate-limited': return reply({result:'retry_later',code:'synthetic_rate_limited',retry_after_seconds:7},scenario==='http-rate-limited'?429:200,{...extra,'Retry-After':'7'});
   case 'unavailable': return reply({result:'retry_later',code:'synthetic_unavailable',retry_after_seconds:60},200,extra);
   case 'bad-json': return new Response('{synthetic-invalid',{headers:headers({...extra,'Content-Type':'application/json'})});
   case 'html': return new Response('<!doctype html><title>Synthetic column probe</title>',{headers:headers({...extra,'Content-Type':'text/html'})});
   case 'false-success': return reply(mock,503,extra);
   default: return reply(mock,200,extra);
  }
 } catch (e) { return reply({result:'rejected',code:e instanceof HealthError?e.code:'invalid_fixture'},e instanceof HealthError?e.status:400); }
}
