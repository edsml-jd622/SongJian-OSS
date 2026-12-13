import type { LifeRecord } from './record';
import { mediaKind } from './media-library.ts';

export type RecordFilters = { section: string; status: string; query: string; from: string; to: string; kind: string; order: string };
export function filterRecords(records: LifeRecord[], filters: RecordFilters) {
 const words = filters.query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return records.filter(record => {
  if (filters.section !== 'overview' && (filters.section === 'library' ? !mediaKind(record.kind) : record.kind !== filters.section)) return false;
  if (filters.kind && record.kind !== filters.kind) return false;
  if (filters.status !== '全部' && record.status !== filters.status) return false;
  if ((filters.from && record.date < filters.from) || (filters.to && record.date > filters.to)) return false;
  if (!words.length) return true;
  let detail;
  try { detail = JSON.parse(record.detail); } catch { detail = {}; }
  const text = [record.title, detail.notes, detail.category, detail.media?.item?.credit, ...(detail.tags || []), detail.analysis?.meal_name, ...(detail.composition?.entries || []).map((entry: { food: { name: string } }) => entry.food.name), ...(detail.analysis?.foods || []).map((food: { name: string }) => food.name)].filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase();
  return words.every(word => text.includes(word));
 }).sort((a, b) => filters.order === 'oldest' ? a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id) : b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}
