import { z } from 'zod';
import { financeDate } from './finance';
import type { PlanStop } from './travel-plan';
import type { transitConnections } from './travel-transit';

const selectedDay = z.union([z.object({ id: z.string().uuid() }).strict(), z.object({ date: financeDate }).strict()]);
const base = z.object({ tripId: z.string().uuid(), revision: z.number().int().nonnegative(), draft: z.literal(true).optional() });
export const assistantTravelRead = z.discriminatedUnion('view', [
 base.extend({ view: z.literal('day'), day: selectedDay }).strict(),
 base.extend({ view: z.literal('day-transit'), day: selectedDay }).strict(),
 base.extend({ view: z.literal('trip-transit') }).strict(),
]);
export type AssistantTravelRead = z.infer<typeof assistantTravelRead>;
type Connection = ReturnType<typeof transitConnections>[number];

export type TravelReadingStop = Pick<PlanStop,'id'|'kind'|'title'|'start'|'end'|'arriveBy'> & {
 href: string; address?: string; locked: boolean;
 transport?: { status: 'verified'|'summary'|'pending'|'flight'|'local'; route?: string; checkedAt?: string; connections?: Connection[] };
};
export type TravelReadingDay = {
 id: string; date: string | null; label: string; href: string; stay?: string;
 stops: TravelReadingStop[];
};
export type TravelReading = { title: string; view: AssistantTravelRead['view']; days: TravelReadingDay[] };

export type TransitAdoption = { dayId: string; stopId: string; transit: NonNullable<PlanStop['transit']> };
export type TransitBatchRow = {
 dayId: string; stopId: string; date: string; title: string;
 options: TransitAdoption['transit'][]; message?: string;
};
