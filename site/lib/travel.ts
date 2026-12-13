import { z } from 'zod';
import { financeDate } from './finance';

export const travelPlaceId = z.union([z.string().uuid(), z.string().regex(/^geo-\d{1,12}$/)]);
export const countryCode = z.union([z.literal(''), z.string().regex(/^[A-Z]{2}$/)]);
export const travelPlace = z.object({
 id: travelPlaceId,
 name: z.string().trim().min(1).max(120),
 latitude: z.number().min(-85).max(85),
 longitude: z.number().min(-180).max(180),
 country: countryCode,
 city: z.string().trim().max(100),
});
const visit = z.object({
 date: financeDate.nullable(),
 trip: z.string().trim().max(100),
 note: z.string().trim().max(1000),
 planId: z.string().uuid().nullable().optional(),
});
const revision = z.number().int().nonnegative();
const write = z.object({ id: z.string().uuid(), writeId: z.string().uuid() });
export const travelCommand = z.discriminatedUnion('action', [
 write.extend({ action: z.literal('add'), place: travelPlace, visit }),
 write.extend({ action: z.literal('edit'), revision, visit,
  location: z.object({ country: countryCode, city: z.string().trim().max(100),name:travelPlace.shape.name.optional() }).optional(),
  expectedLocation:travelPlace.pick({name:true,city:true,country:true}).optional(),
 }),
 write.extend({ action: z.literal('remove'), revision }),
]);
export type TravelPlace = z.infer<typeof travelPlace>;
export type VisitInput = z.infer<typeof visit>;
export type TravelVisit = VisitInput & { id: string; revision: number; placeId: string; planStopId?: string | null; planTitle?: string | null };
export type FootprintTrip = { id: string; title: string };
export type TravelData = { places: TravelPlace[]; visits: TravelVisit[]; plans: FootprintTrip[] };

export const normalizePlaceName = (value: string) => value.trim().normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase();

export function travelViewLink(params: Record<string, string>) {
 return '/space?' + new URLSearchParams({ section: 'travel', ...params });
}

export function countryName(code: string, language = 'zh') {
 return code ? new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code : '';
}
