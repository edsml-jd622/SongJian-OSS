export type TimelineSource = 'journal' | 'travel' | 'schedule';
export const timelineLabels: Record<TimelineSource, string> = { journal: '日记', travel: '旅行足迹', schedule: '日程' };

export type TimelineEntry = {
 source: TimelineSource;
 id: string;
 date: string;
 title: string;
 detail: string;
 time: string;
};
export type TimelineResult = { entries: TimelineEntry[] };

export function timelineLink(entry: TimelineEntry) {
 const key = { journal: 'entry', travel: 'visit', schedule: 'event' }[entry.source];
 const params = new URLSearchParams({ section: entry.source, [key]: entry.id });
 if (entry.source === 'schedule') params.set('date', entry.date);
 return '/space?' + params;
}
