import { z } from 'zod';

export const mediaKinds = ['book','movie','music','game'] as const;
export type MediaKind = typeof mediaKinds[number];
export const catalogCategories = ['book','movie','tv','music','game'] as const;
export type CatalogCategory = typeof catalogCategories[number];
export const catalogOrigin = 'https://neodb.social';
export const catalogCoverPath = /^\/m\/(?:book|movie|tv|tvshow|tvseason|album|music|game|item)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:jpe?g|png|webp|avif|gif)$/i;
const sourcePathPattern = /^\/(?:book|movie|tv(?:\/(?:season|episode))?|album|game)\/[a-zA-Z0-9]{8,40}$/;
export const mediaRating = z.number().int().min(1).max(5);
export const catalogItem = z.object({
 id: z.string().regex(/^[a-zA-Z0-9]{8,40}$/),
 category: z.enum(catalogCategories),
 coverPath: z.string().max(250).regex(catalogCoverPath).optional(),
 sourcePath: z.string().regex(sourcePathPattern).optional(),
 credit: z.string().max(160).optional(),
 year: z.string().regex(/^\d{4}$/).optional(),
}).strict().refine(item=>!item.sourcePath||item.sourcePath.endsWith('/'+item.id));
export const mediaDetail = z.object({rating:mediaRating.nullable().optional(), item:catalogItem.optional()}).strict();
export type MediaDetail = z.infer<typeof mediaDetail>;
export type CatalogItem = z.infer<typeof catalogItem> & {title:string};
export const mediaLabels = {
 book:{section:'图书', planned:'想读', active:'在读', complete:'已读'},
 movie:{section:'影视', planned:'想看', active:'在看', complete:'已看'},
 game:{section:'游戏', planned:'想玩', active:'在玩', complete:'玩过'},
 music:{section:'音乐', planned:'想听', active:'在听', complete:'已听'},
} as const;

export function mediaKind(value: string): value is MediaKind {
 return mediaKinds.some(kind=>kind===value);
}

export function mediaStatus(kind: MediaKind,status: string) {
 const label = mediaLabels[kind];
 return status==='计划中' ? label.planned : status==='进行中' ? label.active : label.complete;
}

export function coverUrl(path: string) {
 return '/api/media-catalog/cover?'+new URLSearchParams({path});
}

export function readMediaDetail(serialized: string) {
 try {
  const data = JSON.parse(serialized);
  return {notes:typeof data.notes==='string'?data.notes:'',media:mediaDetail.safeParse(data.media).data};
 } catch {return {notes:'',media:undefined};}
}

function object(input: unknown): Record<string,unknown> {
 return input && typeof input==='object' && !Array.isArray(input) ? input as Record<string,unknown> : {};
}

export function normalizeCatalogItem(input: unknown, category: CatalogCategory): CatalogItem | null {
 const data = object(input);
 if (data.category !== category) return null;
 const localized = (Array.isArray(data.localized_title)?data.localized_title:[]).map(object);
 const simplified = localized.find(title=>typeof title.text==='string' && /^(zh-cn|zh-hans)$/i.test(String(title.lang)));
 const chinese = simplified ?? localized.find(title=>typeof title.text==='string' && /^zh(?:-|$)/i.test(String(title.lang)));
 const title = [chinese?.text,data.display_title,data.title].find(value=>typeof value==='string' && value.trim());
 if (typeof title!=='string') return null;
 const field = category==='book'?'author':category==='music'?'artist':category==='game'?'developer':'director';
 const credit = (Array.isArray(data.credits)?data.credits:[]).map(object)
  .filter(person=>person.role===field).map(person=>person.name).filter((name):name is string=>typeof name==='string' && !!name.trim());
 const year = [data.release_date,data.pub_year,data.year,data.first_air_date].map(value=>typeof value==='number'||typeof value==='string'?String(value):'').find(value=>/^\d{4}(?:$|-)/.test(value))?.slice(0,4);
 let coverPath;
 try {
  const cover = new URL(String(data.cover_image_url),catalogOrigin);
  if (cover.origin===catalogOrigin && !cover.search && !cover.hash && catalogCoverPath.test(cover.pathname)) coverPath=cover.pathname;
 } catch { /* The catalog entry still works without cover art. */ }
 const sourcePath = typeof data.url==='string' && sourcePathPattern.test(data.url) && data.url.endsWith('/'+data.uuid) ? data.url : undefined;
 const result = catalogItem.safeParse({id:data.uuid,category,coverPath,sourcePath,credit:credit.slice(0,3).join('、').slice(0,160)||undefined,year});
 return result.success ? {...result.data,title:title.trim().slice(0,200)} : null;
}
