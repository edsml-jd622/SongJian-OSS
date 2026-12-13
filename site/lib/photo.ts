import { z } from 'zod';
export const photoMetadataSchema = z.object({
 category: z.string().trim().min(1).max(100),
 tags: z.array(z.string().trim().min(1).max(30)).max(12).transform(tags => [...new Set(tags)]),
});
export function parseTags(value: string) { return [...new Set(value.split(/[,，、\n]/).map(tag => tag.trim()).filter(Boolean))]; }
export type PublicPhoto = { id: string; title: string; category: string; tags: string[]; url: string; date: string };
