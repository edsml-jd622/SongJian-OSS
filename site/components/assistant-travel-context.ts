import type { AssistantQuestion } from '@/lib/private-assistant';
import { deviceToday, shiftMealDate } from '@/lib/meal-diary';
import type { AssistantTravelRead } from '@/lib/travel-reading';

export function travelOrdinal(question: string) {
 const ordinal = question.match(/第\s*([\d一二三四五六七八九十]+)\s*天/)?.[1];
 if (!ordinal) return undefined;
 if (/^\d+$/.test(ordinal)) return Number(ordinal);
 const digits = '零一二三四五六七八九';
 if (!ordinal.includes('十')) return digits.indexOf(ordinal);
 const [before, after] = ordinal.split('十');
 return (before ? digits.indexOf(before) : 1) * 10 + (after ? digits.indexOf(after) : 0);
}

export function activeTravel(question: string): AssistantQuestion['travel'] {
 const planner = document.querySelector<HTMLElement>('.travel-planner[data-travel-id]');
 if (!planner || planner.dataset.travelDirty === 'true') return undefined;
 const { travelId, travelRevision, travelDay, travelWorking } = planner.dataset;
 const index = travelOrdinal(question);
 const date = travelEditDate(question);
 const options = [...planner.querySelectorAll<HTMLElement>('[data-travel-day-option]')];
 const requested = index !== undefined ? options[index - 1]?.dataset.travelDayOption
  : date ? options.find(option => option.dataset.travelDayDate === date)?.dataset.travelDayOption : travelDay;
 if (!travelId || travelRevision === undefined || !requested) return undefined;
 return { tripId: travelId, dayId: requested, revision: Number(travelRevision), ...(travelWorking === 'true' ? { draft: true } : {}) };
}

export const travelEditDate = (question: string) => question.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];

export const isTravelDayEdit = (question: string) =>
 /调整|修改|改成|改为|改早|改晚|推迟|提前|晚一点|早一点|换成|换个|加一|删掉|移到/.test(question) && /行程|安排|第.+天|上午|下午|出发|当天|这一天|车票|\b\d{4}-\d{2}-\d{2}\b/.test(question);

export function travelReadingRequest(question: string): { view: AssistantTravelRead['view']; date?: string; batch?: true } | undefined {
 if (/预算|票价|花费|多少钱|报销|费用|买票|实时|晚点|取消班次/.test(question)) return undefined;
 if (/批量/.test(question) && /Entur|班次|车次|交通|换乘/i.test(question)) return { view:'trip-transit', batch:true };
 const traffic = /换乘|接驳|转车|班次|车次|交通|几点(?:出发|到达|到站)/.test(question);
 const schedule = /怎么走|如何走|怎么安排|看第.+天|(?:有(?:什么|哪些)?|看|查询)安排|(?:今天|明天|后天|当天|这天|第.+天).{0,6}行程|行程是什么/.test(question);
 if (!traffic && !schedule) return undefined;
 const explicit = question.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1];
 const relative = question.match(/今天|今日|明天|后天|昨天|昨日/)?.[0];
 const days = { 今天:0, 今日:0, 明天:1, 后天:2, 昨天:-1, 昨日:-1 } as const;
 const date = explicit ?? (relative ? shiftMealDate(deviceToday(),days[relative as keyof typeof days]) : undefined);
 const namedDay = date || travelOrdinal(question) !== undefined || /这天|当天|这一天/.test(question);
 if (traffic && !namedDay && /哪(?:几)?天|全程|整个行程|这趟|所有|最(?:紧|短)/.test(question)) return { view:'trip-transit' };
 return { view: traffic ? 'day-transit' : 'day', date };
}

export const isTravelTool = (question: string) => /(?:导出|下载).*(?:行程|旅行|计划|html)|(?:日程|日历).*(?:旅行|行程)|(?:加入|放进|添加到).*(?:日程|日历)/i.test(question);
