import { z } from 'zod';
import { deviceToday } from './meal-diary';
import { financeDate } from './finance';
import { newPlanDay, newPlanStop, planStop, travelPlan, type Plan } from './travel-plan';

export const travelDraftLimit = 18000;
export type TravelDraft = { id: string; plan: Plan; summary: string; revision: number };
const generatedStop = planStop.pick({
 kind: true, title: true, start: true, end: true, arriveBy: true, address: true, note: true,
}).partial({ start: true, end: true, arriveBy: true, address: true, note: true }).strict();
const generated = z.object({
 title: z.string().trim().min(1).max(120),
 budget: z.string().trim().max(2000).default(''),
 reminders: z.string().trim().max(2000).default(''),
 summary: z.string().trim().min(1).max(600),
 days: z.array(z.object({
  date: financeDate.nullable().default(null), title: z.string().trim().min(1).max(120),
  stay: z.string().trim().max(500).default(''), note: z.string().trim().max(1000).default(''),
  stops: z.array(generatedStop).min(1).max(12),
 }).strict()).min(1).max(14),
}).strict();

export function parseTravelDraft(id: string, answer: string): TravelDraft {
 const { summary, days, ...rest } = generated.parse(JSON.parse(answer.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '')));
 const plan = travelPlan.parse({ ...rest, days: days.map(day => ({
  ...newPlanDay(), ...day, stops: day.stops.map(stop => ({
   ...newPlanStop(), ...stop,
   ...(stop.address && ['place','meal','stay'].includes(stop.kind) ? {
    mapUrl: 'https://www.google.com/maps/search/?' + new URLSearchParams({ api: '1', query: stop.address }),
   } : {}),
  })),
 })) });
 return { id, summary, plan, revision: 0 };
}

export function savePreviousTrip(question:string){
 const text=question.replace(/\s/g,'');
 return !/不要|不用|别|取消|如何|怎么|如果|是否|吗|[?？]|票券|附件|日程|足迹|已有|修改|删除/.test(text)
  && /(?:这(?:个|份|趟|段|次|套)?|刚才|上面|上述|前面|刚刚|上一条)(?:的|规划的|生成的|推荐的)?(?:旅程|行程|旅行|旅游|方案|路线|计划|安排)/.test(text)
  && /旅程|行程|旅行计划|旅游计划|旅行方案/.test(text)
  && /(?:添加|加入|加到|保存|存入|存到|放进|放到|导入|收录)/.test(text);
}

export function isTravelCreation(question: string) {
 if(savePreviousTrip(question))return true;
 return /(?:旅行|旅游|行程|自驾|之旅|itinerary|trip)/i.test(question)
  && /生成|规划|做[一份个套]|制定|设计|排[一份个套]|安排(?:一个|一份|.*(?:\d+|[一二三四五六七八九十]+)\s*天)|draft|plan|build|create/i.test(question)
  && !/已保存|修改这|调整|改成|查[看询]|导出|删除/.test(question);
}

export function travelDraftEvidence(question: string, timeZone: string, itinerary?:string) {
 return {
  input: { format: 'travel-draft-v1', question, history: [], today: deviceToday(new Date(), timeZone), evidence: itinerary?{itinerary}:{} },
  sources: [],
 };
}

