import { daysFrom, occursOn, readPetEvents, type ScheduleEntry, type ScheduleInput } from './life-organizer';
import { deviceToday } from './meal-diary';
import { organizerPromptQuestions } from './organizer-assistant-prompts';
import type { AssistantQuestion } from './private-assistant';

const normalize = (text: string) => text.normalize('NFKC').replace(/[\s\p{P}]+/gu, '');
const isPrompt = (question: string, key: keyof typeof organizerPromptQuestions) => normalize(question) === normalize(organizerPromptQuestions[key]);

export async function organizerAssistantAnswer(db: D1Database, input: AssistantQuestion) {
 const today = deviceToday(new Date(), input.timeZone);
 if (isPrompt(input.question, 'travel')) {
  const { results } = await db.prepare(`SELECT p.name,p.city,p.country,v.visited_on AS date FROM travel_visits v
   JOIN travel_places p ON p.id=v.place_id WHERE v.visited_on<=? ORDER BY v.visited_on DESC,v.id LIMIT 8`)
   .bind(today).all<{ name: string; city: string; country: string; date: string }>();
  return {
   answer: results.length ? results.map(row => row.date + ' · ' + [row.name, row.city].filter(Boolean).join('，')).join('\n') : '暂时没有带到访日期的旅行足迹。',
   sources: [{ name: '旅行足迹', href: '/space?section=travel', detail: '最近的已记录到访' }],
  };
 }
 if (isPrompt(input.question, 'pets')) {
  const { results } = await db.prepare('SELECT payload FROM pet_profiles ORDER BY created_at,id LIMIT 20').all<{ payload: string }>();
  const lines = results.map(({payload})=>{
   const profile=JSON.parse(payload);
   const events=readPetEvents(profile).filter(event=>event.kind==='deworming').sort((a,b)=>a.date.localeCompare(b.date));
   const last=events.findLast(event=>event.status==='done'&&event.date<=today)?.date;
   const due=events.find(event=>event.status==='planned')?.date;
   return profile.name+' · 上次 '+(last||'未记录')+'，下次 '+(due||'未设置');
  });
  return {
   answer: lines.length ? lines.join('\n') : '暂时没有宠物档案。',
   sources: [{ name: '宠物档案', href: '/space?section=pets', detail: '最近一次驱虫及下次日期' }],
  };
 }
 if (!isPrompt(input.question, 'schedule')) return null;
 return scheduleAssistantAnswer(db, daysFrom(today, 7));
}

export async function scheduleAssistantAnswer(db: D1Database, dates: string[], limit = 12) {
 const today = dates[0];
 const last = dates.at(-1)!;
 const { results } = await db.prepare(`SELECT id,payload,revision FROM schedule_entries
  WHERE local_date BETWEEN ? AND ? OR (kind='event' AND repeats!='none' AND local_date<?)
  ORDER BY local_date,id`).bind(today, last, today).all<{ id: string; payload: string; revision: number }>();
 const entries: ScheduleEntry[] = results.map(({ id, payload, revision }) => ({ ...JSON.parse(payload) as ScheduleInput, id, revision }));
 const lines = dates.flatMap(date => entries.filter(entry => !entry.done && occursOn(entry, date))
  .sort((a, b) => a.start.localeCompare(b.start)).map(entry => date + (entry.start ? ' ' + entry.start : '') + ' · ' + entry.title));
 return {
  answer: lines.length ? lines.slice(0, limit).join('\n') + (lines.length > limit ? '\n其余 ' + (lines.length - limit) + ' 项可在日程页查看。' : '') : '这段时间没有未完成的日程或待办。',
  sources: [{ name: '日程', href: '/space?section=schedule', detail: today + ' 至 ' + last }],
 };
}
