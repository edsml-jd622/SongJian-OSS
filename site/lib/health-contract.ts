import { z } from 'zod';

export const MAX_HEALTH_BYTES = 256 * 1024;
export const MAX_HEALTH_SAMPLES = 1000;
export const healthMetrics = ['step_count', 'active_energy', 'exercise_time', 'heart_rate', 'resting_heart_rate', 'heart_rate_variability', 'body_mass', 'sleep_analysis', 'body_mass_index'] as const;
export const metricLabels: Record<typeof healthMetrics[number], string> = {
 step_count: '步数', active_energy: '活动能量', exercise_time: '锻炼时间', heart_rate: '心率',
 resting_heart_rate: '静息心率', heart_rate_variability: 'HRV', body_mass: '体重', sleep_analysis: '睡眠阶段', body_mass_index: 'BMI',
};

// Check calendar validity as well as an explicit offset. Date.parse alone accepts
// invalid dates (e.g. February 30). Preserve the original offset in raw payloads.
export function validOffsetTime(value: string) {
 const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
 if (!m) return false;
 const [, y, mo, d, h, mi, s, zone, , zh, zm] = m;
 const year = Number(y), month = Number(mo), day = Number(d);
 if (year < 1900 || month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return false;
 if (Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return false;
 if (zone !== 'Z' && (Number(zh) > 14 || Number(zm) > 59 || (Number(zh) === 14 && Number(zm) !== 0) || zone === '-00:00')) return false;
 return Number.isFinite(Date.parse(value));
}
const offsetTime = z.string().max(40).refine(validOffsetTime, '需要有效日期及明确的 ISO 8601 时区偏移。');
const optionalText = z.string().trim().min(1).max(200).nullable().optional();
const baseSample = {
 metric: z.enum(healthMetrics), value: z.number().finite().nonnegative().max(1e12).optional(),
 stage: z.string().trim().min(1).max(100).optional(), unit: optionalText, source: optionalText,
 healthkit_uuid: z.string().uuid().optional(),
};
const rawSample = z.object({ ...baseSample, start_time: offsetTime, end_time: offsetTime.nullable().optional() }).strict();
const legacySample = z.object({ ...baseSample, timestamp_unverified: z.string().min(1).max(100) }).strict();
const envelope = {
 schema_version: z.literal('1.0'), batch_id: z.string().uuid(), exported_at: offsetTime,
 query: z.object({ start: offsetTime, end: offsetTime }).strict(),
 // Declare truncation explicitly. It never authorizes deleting earlier samples.
 truncated: z.boolean(),
};
export const healthBatchSchema = z.discriminatedUnion('kind', [
 z.object({ ...envelope, kind: z.literal('raw_samples'), samples: z.array(rawSample).max(MAX_HEALTH_SAMPLES) }).strict(),
 z.object({ ...envelope, kind: z.literal('legacy_samples'), samples: z.array(legacySample).max(MAX_HEALTH_SAMPLES) }).strict(),
]).superRefine((batch, ctx) => {
 if (Date.parse(batch.query.end) <= Date.parse(batch.query.start)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['query'], message: '查询结束时间必须晚于开始时间。' });
 batch.samples.forEach((s, i) => {
  if (s.metric === 'sleep_analysis' ? s.stage === undefined || s.value !== undefined || s.unit != null : s.value === undefined || s.stage !== undefined) {
   ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['samples', i], message: '睡眠须为类别且不带数值单位；其他指标须为数值。' });
  }
  if ('end_time' in s && s.end_time) {
   const start = Date.parse(s.start_time), end = Date.parse(s.end_time);
   // Quantity measurements may be instantaneous; retain their real end time.
   const invalid = s.metric === 'sleep_analysis' ? end <= start : end < start;
   if (invalid) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['samples', i, 'end_time'], message: s.metric === 'sleep_analysis' ? '睡眠结束时间必须晚于开始时间。' : '数量样本结束时间不得早于开始时间。' });
  }
 });
});
export type HealthBatch = z.infer<typeof healthBatchSchema>;
export type HealthSample = HealthBatch['samples'][number];

export class HealthError extends Error {
 status: number; code: string;
 constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export async function readHealthBody(request: Request, limit = MAX_HEALTH_BYTES, exactUtf8 = false) {
 if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new HealthError(415, 'json_required', '请发送 application/json。');
 if (Number(request.headers.get('content-length')) > limit) throw new HealthError(413, 'body_too_large', '请求太大，请按天和指标拆批。');
 const reader = request.body?.getReader();
 if (!reader) throw new HealthError(400, 'invalid_json', '请求正文为空。');
 // Native receipts bind the original UTF-8 bytes. Preserve BOM for rejection
 // by JSON.parse instead of silently removing bytes before hashing/storage.
 const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: exactUtf8 }); let bytes = 0, text = '';
 try {
  while (true) {
   const { done, value } = await reader.read(); if (done) break;
   bytes += value.byteLength; if (bytes > limit) throw new HealthError(413, 'body_too_large', '请求太大，请按天和指标拆批。');
   text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  let json: unknown; try { json = JSON.parse(text); } catch { throw new HealthError(400, 'invalid_json', 'JSON 格式错误。'); }
  return { text, json };
 } catch (error) {
  if (error instanceof HealthError) throw error;
  throw new HealthError(400, 'invalid_encoding', '正文编码或读取错误。');
 } finally { await reader.cancel().catch(() => {}); }
}

export async function sha256(value: string) {
 const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
export function stableJson(value: unknown): string {
 if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
 if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => JSON.stringify(k) + ':' + stableJson(v)).join(',') + '}';
 return JSON.stringify(value);
}
export async function normalizeHealthSample(sample: HealthSample) {
 const startUtc = 'start_time' in sample ? new Date(sample.start_time).toISOString() : null;
 const endUtc = 'end_time' in sample && sample.end_time ? new Date(sample.end_time).toISOString() : null;
 const flags = [
  ...(!startUtc ? ['timestamp_unverified'] : []), ...(!endUtc ? ['end_time_unknown'] : []),
  ...(sample.metric !== 'sleep_analysis' && !sample.unit ? ['unit_unknown'] : []),
  ...(!sample.source ? ['source_unknown'] : []), ...(!sample.healthkit_uuid ? ['approximate_identity'] : []),
 ];
 const identity = sample.healthkit_uuid ? { metric: sample.metric, uuid: sample.healthkit_uuid.toLowerCase() } : {
  metric: sample.metric, start: startUtc ?? ('timestamp_unverified' in sample ? sample.timestamp_unverified : null),
  time_quality: startUtc ? 'verified_offset' : 'legacy_unverified', end: endUtc,
  value: sample.value ?? null, stage: sample.stage ?? null, unit: sample.unit ?? null, source: sample.source ?? null,
 };
 return {
  id: await sha256(stableJson(identity)), metric: sample.metric, raw_sample: JSON.stringify(sample),
  start_utc: startUtc, end_utc: endUtc, unit: sample.unit ?? null, source: sample.source ?? null,
  identity_quality: sample.healthkit_uuid ? 'healthkit_uuid' : 'approximate', quality_flags: JSON.stringify(flags),
 };
}
