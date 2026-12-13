import { z } from 'zod';
import { mealSchema } from './meal';
import { photoMetadataSchema } from './photo';
import { mediaDetail, mediaRating } from './media-library';
export const recordSchema = z.object({ kind: z.enum(['meal', 'fitness', 'study', 'book', 'movie', 'music', 'game', 'photo']), title: z.string().trim().min(1).max(200), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(x => !Number.isNaN(Date.parse(x))), status: z.enum(['计划中', '进行中', '已完成']), detail: z.object({ notes: z.string().max(10000).default(''), minutes: z.number().int().min(0).max(100000).default(0), category: photoMetadataSchema.shape.category.default('日常'), tags: photoMetadataSchema.shape.tags.default([]), analysis: mealSchema.optional(), media: mediaDetail.optional(), energyKcal: z.number().finite().min(0).max(100000).optional() }), mediaRequestId: z.string().uuid().optional(), imageId: z.string().uuid().nullable().default(null), published: z.boolean().default(false) });
export type LifeRecord = { id: string; kind: string; title: string; date: string; status: string; detail: string; imageId: string | null; published: number; createdAt: string };

export const recordPatchSchema = z.object({
 title: recordSchema.shape.title.optional(),
 date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
 }, '日期无效').optional(),
 status: recordSchema.shape.status.optional(),
 notes: recordSchema.shape.detail.shape.notes.removeDefault().optional(),
 minutes: recordSchema.shape.detail.shape.minutes.removeDefault().optional(),
 published: z.boolean().optional(),
 photo: photoMetadataSchema.optional(),
 energyKcal: z.number().finite().min(0).max(100000).nullable().optional(),
 mediaRating: mediaRating.nullable().optional(),
 imageId: recordSchema.shape.imageId.removeDefault().optional(),
 expectedImageId: recordSchema.shape.imageId.removeDefault().optional(),
 expected: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();

export async function recordRevision(record: Pick<LifeRecord, 'title' | 'date' | 'status' | 'detail' | 'published'>) {
 const bytes = new TextEncoder().encode(JSON.stringify([record.title, record.date, record.status, record.detail, record.published]));
 const digest = await crypto.subtle.digest('SHA-256', bytes);
 return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
