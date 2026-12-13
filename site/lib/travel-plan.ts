import { z } from 'zod';
import { financeDate } from './finance';
import { flightReference } from './travel-flight';
import { isPublicSourceUrl } from './meal-research';
import { countryCode } from './travel';
import { norwayDate, transitLegs, verifiedTransit } from './travel-transit';

export const planId = z.string().uuid();
const text = (max: number) => z.string().trim().max(max);
const time = z.union([z.literal(''), z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)]);
const website = z.union([z.literal(''), z.string().max(1200).refine(value => {
 try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; }
 catch { return false; }
})]);
export const planKinds = { place: '地点', transport: '交通', stay: '住宿', meal: '餐饮', note: '其他' } as const;
const kind = z.enum(['place', 'transport', 'stay', 'meal', 'note']);
export const planPoint = z.object({ latitude: z.number().min(-85).max(85), longitude: z.number().min(-180).max(180) });
export const planStop = z.object({
 id: planId, kind, title: text(120).min(1), start: time, end: time, arriveBy: time,
 address: text(240), mapUrl: website, extraLinks: z.array(website).max(8).default([]), point: planPoint.nullable(), note: text(1500), locked: z.boolean(),
 flight: flightReference.optional(),
 transit: z.object({
  source: z.literal('Entur'), checkedAt: z.string().datetime(), date: financeDate,
  from: text(120).min(1), to: text(120).min(1), start: time, end: time, route: text(240), legs: transitLegs.optional(),
 }).optional(),
 country: countryCode.optional(), city: text(100).optional(),
 ticketSource: planId.optional(), timeNeedsReview: z.literal(true).optional(),
});
export const travelSources = z.array(z.object({ title: text(200).min(1), url: z.string().max(2048).refine(isPublicSourceUrl) })).max(8);
const planDay = z.object({
 id: planId, date: financeDate.nullable(), title: text(120), stay: text(500), note: text(1500),
 stops: z.array(planStop).max(30), publicSources: travelSources.optional(),
});
export const travelPlan = z.object({
 title: text(120).min(1), days: z.array(planDay).min(1).max(31),
 budget: text(2000), reminders: text(2000),
 publicSources:travelSources.optional(),
 calendarReviewed:z.object({moved:z.number().int().nonnegative(),pending:z.number().int().nonnegative(),locked:z.number().int().nonnegative(),
  reference:z.object({tripId:planId,revision:z.number().int().nonnegative()}).optional(),
 }).optional(),
}).superRefine((value, ctx) => {
 const ids = [...value.days.map(day => day.id), ...value.days.flatMap(day => day.stops.map(stop => stop.id))];
 if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: '行程条目有重复编号。' });
 const dates = value.days.flatMap(day => day.date ? [day.date] : []);
 if (new Set(dates).size !== dates.length) ctx.addIssue({ code: 'custom', message: '每天的日期需要不同。' });
});
export type Plan = z.infer<typeof travelPlan>;
export type PlanDay = z.infer<typeof planDay>;
export type PlanStop = z.infer<typeof planStop>;
export type PlanPoint = z.infer<typeof planPoint>;
export type SavedPlan = Plan & { id: string; revision: number };
export type PlanSummary = { id: string; title: string; updatedAt: string; dayCount: number; firstDate: string | null; lastDate: string | null };
export const newPlanDay = (): PlanDay => ({ id: crypto.randomUUID(), date: null, title: '', stay: '', note: '', stops: [] });
export const newPlanStop = (): PlanStop => ({
 id: crypto.randomUUID(), kind: 'place', title: '', start: '', end: '', arriveBy: '',
 address: '', mapUrl: '', extraLinks: [], point: null, note: '', locked: false,
});

export function planTimeNotes(day: PlanDay) {
 const notes: string[] = [];
 let previous: PlanStop | undefined;
 for (const stop of day.stops) {
  const detail = verifiedTransit(stop, day.date)?.legs;
  if (stop.start && stop.end && stop.end < stop.start && !(detail?.length && norwayDate.format(new Date(detail.at(-1)!.arrival)) !== day.date)) notes.push(stop.title + '的结束时间早于开始时间，请核对是否跨夜。');
  if (stop.arriveBy && stop.start && stop.arriveBy > stop.start) notes.push(stop.title + '的最晚到达时间比开始时间晚。');
  const previousLegs = previous && verifiedTransit(previous, day.date)?.legs;
  if (previous && previous.end) {
   if (previousLegs?.length && norwayDate.format(new Date(previousLegs.at(-1)!.arrival)) !== day.date) {
    notes.push(previous.title + '于次日抵达，请核对后续安排日期。');
    previous = stop;
    continue;
   }
   const next = stop.arriveBy || stop.start;
   if (next && previous.end > next) notes.push(previous.title + '与' + stop.title + '的时间重叠。');
   else if (next && previous.kind === 'transport' && stop.kind === 'transport') {
    const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
    notes.push(previous.title + ' → ' + stop.title + '留有 ' + (minutes(next) - minutes(previous.end)) + ' 分钟，按已录时间计算。');
   }
  }
  previous = stop;
 }
 return notes;
}

const change = z.object({
 action: z.enum(['add', 'edit', 'remove']), id: planId.optional(),
 kind: kind.optional(), title: text(120).min(1).optional(), start: time.optional(), end: time.optional(),
 arriveBy: time.optional(), address: text(240).optional(), note: text(500).optional(),
}).strict();
const proposal = z.object({ summary: text(500).min(1), changes: z.array(change).max(8) }).strict();
export type PlanProposal = z.infer<typeof proposal>;
export type PlanChange = PlanProposal['changes'][number];

export function readPlanProposal(answer: string, day: PlanDay): PlanProposal {
 const raw = JSON.parse(answer.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, ''));
 const checked = proposal.parse(raw);
 const seen = new Set<string>();
 for (const entry of checked.changes) {
  const { action, id, ...fields } = entry;
  if (action === 'add') {
   if (id || !fields.title) throw Error('新增安排缺少标题。');
  } else {
   const stop = day.stops.find(item => item.id === id);
   if (!stop || stop.locked || seen.has(stop.id)) throw Error('草稿涉及不存在、重复或已锁定的安排。');
   if (action === 'edit' && !Object.keys(fields).length) throw Error('草稿没有实际变更。');
   if (action === 'edit' && fields.title !== undefined && fields.title !== stop.title && stop.address && fields.address === undefined) {
    throw Error('修改标题时请核对地点，草稿缺少地点字段。');
   }
   seen.add(stop.id);
  }
 }
 return checked;
}

export function applyPlanChanges(day: PlanDay, changes: PlanChange[], newIds: string[] = []): PlanDay {
 let add=0;
 const result = [...day.stops];
 for (const { action, id, ...fields } of changes) {
  if (action === 'add') {
   const stop=newPlanStop();
   result.push(planStop.parse({...stop,...fields,id:newIds[add++]??stop.id}));
  }
  else {
   const index = result.findIndex(stop => !stop.locked && stop.id === id);
   if (index < 0) throw Error('行程已变化，请重新生成建议。');
   if (action === 'remove') result.splice(index, 1);
   else {
    const current = result[index];
    const changedAddress = fields.address !== undefined && fields.address !== current.address;
    result[index] = planStop.parse({ ...current, ...fields,
     ...(fields.start ? {timeNeedsReview:undefined} : {}),
     ...(['address','kind','start','end'].some(key => key in fields) ? { transit: undefined } : {}),
     ...(changedAddress ? { point: null, mapUrl: '', extraLinks: [], country: '', city: '' } : {}) });
   }
  }
 }
 if (result.length > 30) throw Error('一天最多可保存 30 项安排。');
 return { ...day, stops: result };
}
