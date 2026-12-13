import { z } from 'zod';

export function isPublicSourceUrl(value: string) {
 try {
  const url = new URL(value), host = url.hostname.toLowerCase();
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.hash &&
   host.includes('.') && !host.includes(':') && !/^[\d.]+$/.test(host) &&
   !/(^|\.)(localhost|local|internal|home|lan)$/.test(host) &&
   host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
 } catch { return false; }
}
export const mealResearchSchema = z.object({
 version: z.literal(1),
 status: z.enum(['searched', 'not_used', 'unavailable']),
 sources: z.array(z.object({ title: z.string().trim().min(1).max(200), url: z.string().max(2048).refine(isPublicSourceUrl) }).strict()).max(8),
 reason: z.literal('unsupported_tool').optional(),
}).strict().superRefine((value, context) => {
 if (value.status !== 'searched' && value.sources.length) context.addIssue({ code: 'custom', message: '未检索时不能附带来源。' });
 if ((value.status === 'unavailable') !== (value.reason === 'unsupported_tool')) context.addIssue({ code: 'custom', message: '联网状态与原因不匹配。' });
 const urls = value.sources.map(source => { try { return new URL(source.url).href; } catch { return source.url; } });
 if (new Set(urls).size !== value.sources.length) context.addIssue({ code: 'custom', message: '来源须去重。' });
});
export type MealResearch = z.infer<typeof mealResearchSchema>;
