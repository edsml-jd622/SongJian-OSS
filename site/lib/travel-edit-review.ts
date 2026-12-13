import { occursOn } from './life-organizer';
import { readScheduleEvents } from './life-organizer-data';
import { scheduleTimesOverlap } from './schedule-conflicts';
import type { TravelCalendarOption } from './assistant-activity';
import type { AssistantTravelEdit } from './private-assistant';
import { planTimeNotes, readPlanProposal, travelSources, type PlanChange, type PlanDay } from './travel-plan';

export type TravelEditReview = {
 signature: string;
 dayTitle: string;
 date: string | null;
 warnings: string[];
 calendar?: TravelCalendarOption[];
};

export async function reviewTravelEdit(db: D1Database, before: PlanDay, after: PlanDay, changes: PlanChange[]): Promise<TravelEditReview> {
 const oldNotes = new Set(planTimeNotes(before));
 const notes = planTimeNotes(after).filter(note => !oldNotes.has(note));
 const existing = new Map(before.stops.map(stop => [stop.id, stop]));
 const changedTimes = after.stops.filter(stop => {
  const prior = existing.get(stop.id);
  return stop.kind !== 'note' && stop.start && (!prior || stop.start !== prior.start || stop.end !== prior.end);
 });
 const date = before.date;
 const calendar = date && changedTimes.length
  ? (await readScheduleEvents(db, date)).filter(entry => occursOn(entry, date))
  : [];
 const collisions = changedTimes.map(stop => {
  const events = calendar.filter(event => scheduleTimesOverlap(stop, event)).sort((a, b) => a.id.localeCompare(b.id));
  const stops = after.stops.filter(other => other.id !== stop.id && other.kind !== 'note' && other.start && scheduleTimesOverlap(stop, other));
  if (events.length) notes.push(stop.title + '与日程重叠 · ' + events.slice(0, 5).map(event => event.title).join('、'));
  if (stops.length) notes.push(stop.title + '与行程安排重叠 · ' + stops.slice(0, 5).map(other => other.title).join('、'));
  return events.map(event => [event.id, event.revision]);
 });
 if (!before.date && changedTimes.length) notes.push('这一天还没有日期，无法核对日程冲突。');
 const input = new TextEncoder().encode(JSON.stringify([before.id, before.date, changes, collisions]));
 const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
 const signature = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
 return { signature, date, dayTitle: before.title, warnings: [...new Set(notes)].slice(0, 16) };
}

export async function savedTravelEditSources(
 db: D1Database, target: AssistantTravelEdit, writeId: string, day: PlanDay, changes: PlanChange[],
) {
 const row = await db.prepare(`SELECT result,sources FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>?
  AND json_extract(sources,'$.format')='travel-edit'
  AND json_extract(sources,'$.context.tripId')=? AND json_extract(sources,'$.context.dayId')=?
  AND json_extract(sources,'$.context.revision')=? AND COALESCE(json_extract(sources,'$.context.draft'),0)=?`)
  .bind(writeId, Date.now(), target.tripId, target.dayId, target.revision, Number(!!target.draft))
  .first<{ result: string; sources: string }>();
 if (!row) return undefined;
 const sources = (JSON.parse(row.sources).links as { name: string; href: string; detail: string }[])
  .filter(source => source.detail === '公开网页').map(source => ({ title: source.name, url: source.href }));
 const verified = travelSources.safeParse(sources);
 if (!verified.success || !verified.data.length) return undefined;
 const allowed = new Set(readPlanProposal(row.result, day).changes.map(change => JSON.stringify(change)));
 if (!changes.every(change => allowed.has(JSON.stringify(change)))) return undefined;
 const newest = new Map(verified.data.map(source => [source.url, source]));
 for (const source of day.publicSources ?? []) if (!newest.has(source.url)) newest.set(source.url, source);
 return [...newest.values()].slice(0, 8);
}
