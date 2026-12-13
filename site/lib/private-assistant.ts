import { z } from 'zod';
import { assistantAttachments } from './assistant-attachments';
import type { MealPortionDraft } from './assistant-meal-portion';
import type { ModuleDraft } from './assistant-module-actions';
import { assistantMealDraft, type AssistantMealDraft, type AssistantFitnessDraft } from './assistant-health-actions';
import type { WorkflowRecord } from './assistant-workflow';
import type { AssistantExpenseDraft } from './assistant-expense';
import type { AssistantScheduleDraft } from './assistant-schedule';
import type { TravelDraft } from './travel-ai';
import { assistantTravelRead, type TravelReading } from './travel-reading';
import { shiftMealDate, type NutritionGoals } from './meal-diary';
import { weightTrend, type WeightPoint } from './nutrition-coach';

export const assistantQuestion = z.object({
 id: z.string().uuid(),
 question: z.string().trim().min(1).max(1500),
 history: z.array(z.object({
  question: z.string().trim().min(1).max(1500),
  answer: z.string().trim().min(1).max(2500),
 }).strict()).max(3).default([]),
 timeZone: z.string().min(1).max(100),
 attachments: assistantAttachments.optional(),
 workflowFollowup: z.string().uuid().optional(),
 moduleFollowup: z.string().uuid().optional(),
 mealFollowup: assistantMealDraft.optional(),
 expenseEdit: z.object({id:z.string().uuid(),revision:z.number().int().nonnegative()}).strict().optional(),
 scheduleEdit: z.object({id:z.string().uuid(),revision:z.number().int().nonnegative()}).strict().optional(),
 travelCreate: z.literal(true).optional(),
 travelSource:z.object({tripId:z.string().uuid(),revision:z.number().int().nonnegative()}).strict().optional(),
 travelRead: assistantTravelRead.optional(),
 travelResearch: z.string().trim().min(1).max(160).optional(),
 travel: z.object({ tripId: z.string().uuid(), dayId: z.string().uuid(), revision: z.number().int().nonnegative(), draft: z.literal(true).optional() }).strict().optional(),
}).strict();
export const assistantAnswer = z.string().trim().min(1).max(2500);
export type AssistantQuestion = z.infer<typeof assistantQuestion>;
export type AssistantTravelEdit = NonNullable<AssistantQuestion['travel']>;
export type AssistantSource = { name: string; href: string; detail: string };
export type AssistantNutritionDraft = {
 before: NutritionGoals;
 after: NutritionGoals;
 hash: string;
 expected: string | null;
 timeZone: string;
};
export type AssistantResult =
 | { state: 'queued' }
 | { state: 'processing'; partial?: string }
 | { state: 'done'; answer: string; sources: AssistantSource[]; workflowNeedsDetails?:true; nutritionDraft?: AssistantNutritionDraft; mealDraft?: AssistantMealDraft; mealPortionDraft?: MealPortionDraft; moduleDraft?: ModuleDraft; moduleNeedsDetails?: true; fitnessDraft?: AssistantFitnessDraft; scheduleDraft?: AssistantScheduleDraft; expenseDraft?: AssistantExpenseDraft; travelDraft?: TravelDraft; travelReading?: TravelReading; travelNeedsDates?: true; travelEdit?: AssistantTravelEdit; workflow?: WorkflowRecord }
 | { state: 'failed'; error: string };

const domains = {
 diet: /饮食|摄入|早餐|午餐|晚餐|食物|餐食|套餐|热量|卡路里|蛋白质|碳水|营养|吃了|吃过|diet|meals?|calories|nutrition/i,
 gym: /体重|体脂|围度|称重|增重|减重|减脂|增肌|公斤|千克|训练|健身|卧推|硬拉|深蹲|跑步|练过|workout|training|weight|bench|squat|\bkg\b/i,
 health: /健康|步数|心率|睡眠|血氧|血压|静息|心肺|health|sleep|heart rate|steps/i,
 journal: /日记|写过|日誌|日志|journal|diary/i,
 media: /书影音|游戏|文娱|短评|评分|音乐|图书|书籍|电影|影视|专辑|读过|看过|看了|读了|听过|听了|books?|movies?|music|reviews?/i,
 items: /物品|账本|买过|购买|买的|花了|支出|消费|保修|保质|过期|退货|净成本|日均成本|花费|价格|purchased?|warranty|spending|possessions?/i,
 photo: /摄影|照片|相册|摄影作品|影集|photos?|photography/i,
 study: /学习|旧记录|读书笔记|study/i,
};
export type AssistantDomain = keyof typeof domains;

export function assistantDomains(question: string, priorQuestion = '') {
 const match = (text: string) => (Object.keys(domains) as AssistantDomain[]).filter(domain => domains[domain].test(text));
 const selected = match(question);
 if (selected.includes('gym') && /体重|称重|公斤|减重|减脂|增重|weight|\bkg\b/i.test(question)) selected.push('diet');
 return [...new Set(selected.length ? selected : match(priorQuestion))];
}

export function nutritionGoalQuestion(question: string, priorQuestion = '') {
 const nutrition = /饮食|营养|摄入|热量|蛋白质|碳水|脂肪|diet|nutrition|calorie|protein|carb|macro/i;
 const target = /目标|结构|配比|比例|每天.*(?:吃|摄入)|targets?|goals?|ratio|intake/i;
 const action = /调整|更改|修改|更新|应用|设置|设定|制定|设为|改为|建议|推荐|评估|优化|改成|怎么|如何|是否|多少|合适|apply|adjust|recommend|change|set|review|should/i;
 const followUp = /^(?:好[的呀]?[，, ]*)?(?:那就?|请)?(?:帮我|直接|就)?\s*(?:应用|采用|按|用|更新|修改|改成|改吧|改一下|设置|apply|use|set)\s*([\p{L}\s]{0,25})[。！.!？?]*$/iu;
 const suffix = question.trim().match(followUp)?.[1]?.replace(/这个|这组|这套|上面|刚才|新[的]?|当前|你|建议|推荐|照|它|为|的|值|目标|方案|数值|改|吧|一下|就好|来|\b(?:to|these|the|suggested|targets?|numbers?|my|goals?)\b|\s/gi, '');
 return nutrition.test(question) && target.test(question) && action.test(question) ||
  nutrition.test(priorQuestion) && target.test(priorQuestion) && action.test(priorQuestion) && suffix === '';
}

export function assistantDateRange(question: string, today: string) {
 const explicit = [...question.matchAll(/(\d{4})[-年](\d{1,2})[-月](\d{1,2})(?:日)?/g)]
  .map(([, y, m, d]) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'))
  .filter(date => Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date)).sort();
 if (explicit.length) return { from: explicit[0], to: explicit.at(-1)! };
 const yearMonth = question.match(/(\d{4})[-年](\d{1,2})(?:月|\b)/);
 if (yearMonth && Number(yearMonth[2]) >= 1 && Number(yearMonth[2]) <= 12) {
  const month = Number(yearMonth[2]);
  return { from: yearMonth[1] + '-' + String(month).padStart(2, '0') + '-01', to: new Date(Date.UTC(Number(yearMonth[1]), month, 0)).toISOString().slice(0, 10) };
 }
 if (/前天/.test(question)) return { from: shiftMealDate(today, -2), to: shiftMealDate(today, -2) };
 if (/昨天|昨日|yesterday/i.test(question)) return { from: shiftMealDate(today, -1), to: shiftMealDate(today, -1) };
 if (/今天|今日|\btoday\b/i.test(question)) return { from: today, to: today };
 const days = Number(question.match(/(?:近|最近|过去)\s*(\d{1,3})\s*天/)?.[1]);
 if (days >= 1) return { from: shiftMealDate(today, 1 - days), to: today };
 const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
 if (/上周|上星期|上礼拜/.test(question)) return { from: shiftMealDate(today, -weekday - 7), to: shiftMealDate(today, -weekday - 1) };
 if (/本周|这周/.test(question)) return { from: shiftMealDate(today, -weekday), to: today };
 if (/上个月|上月/.test(question)) {
  const to = shiftMealDate(today.slice(0, 7) + '-01', -1);
  return { from: to.slice(0, 7) + '-01', to };
 }
 if (/本月|这个月/.test(question)) return { from: today.slice(0, 7) + '-01', to: today };
 return null;
}

export function assistantTerms(question: string) {
 const quoted = [...question.matchAll(/[“「『《"]([^”」』》"]{1,80})[”」』》"]/g)].map(match => match[1].trim());
 const latin = question.toLowerCase().match(/[a-z][a-z0-9'-]{2,}/g) ?? [];
 const han = question.replace(/(?:根据|帮我|看看|告诉我|有没有|我最近|我现在|我的|请问|什么时候|上一次|怎么样|分别|哪些|多少|什么|记录|日记|体重|饮食|书影音|游戏|文娱|物品账本|最近|今天|昨天|本月|上个月|上周|这周|总共|目前|现在|了吗)/g, ' ')
  .match(/[\p{Script=Han}]{2,}/gu) ?? [];
 const terms = [...quoted, ...latin.filter(term => !/^(the|and|what|when|was|did|have|last|this|that|how|show|book|movie)$/.test(term)),
  ...han.filter(term => term.length <= 18), ...han.flatMap(term => Array.from({ length: term.length - 1 }, (_, i) => term.slice(i, i + 2)))];
 return [...new Set(terms.filter(Boolean))].slice(0, 14);
}

const spokenDigits = '零一二三四五六七八九';
function spokenWeight(text: string) {
 if (/^\d/.test(text)) return Number(text);
 const [whole, fraction = ''] = text.replace(/兩|两/g, '二').replace(/〇/g, '零').split(/[点點]/);
 let total = 0;
 let digit: number | undefined;
 for (const character of whole) {
  if (character === '百' || character === '十') {
   total += (digit ?? 1) * (character === '百' ? 100 : 10);
   digit = undefined;
  } else if (character !== '零') digit = spokenDigits.indexOf(character);
 }
 return total + (digit ?? 0) + (fraction ? Number('0.' + [...fraction].map(character => spokenDigits.indexOf(character)).join('')) : 0);
}

export function weightGoal(question: string) {
 if (!/多久|何[时時]|什[么麼][时時]候|[几幾][周週]|[几幾][个個]月|\bhow long\b|\bwhen\b/i.test(question)) return null;
 if (/每天.{0,12}(?:千卡|大卡|卡路里|kcal)|改成|比现在[多低高少]|假设|\bif I (?:eat|cut|gain|lose)/i.test(question)) return null;
 const target = question.match(/(?:到(?:[达達])?|降至|升至|[减減]至|增至|reach|hit|get to)\s*(\d{2,3}(?:\.\d{1,2})?|[一二两兩三四五六七八九]百(?:[零〇][一二三四五六七八九]|[一二三四五六七八九]十[一二三四五六七八九]?)?(?:[点點][零〇一二三四五六七八九]{1,2})?|[一二三四五六七八九]?十[一二三四五六七八九]?(?:[点點][零〇一二三四五六七八九]{1,2})?)\s*(公斤|千克|kg|斤|lbs?)(?![a-z])/i);
 if (!target) return null;
 const kg = spokenWeight(target[1]) * (/^斤$/.test(target[2]) ? 0.5 : /^lbs?$/i.test(target[2]) ? 0.45359237 : 1);
 return kg >= 30 && kg <= 350 ? Math.round(kg * 100) / 100 : null;
}

export function projectWeight(weights: WeightPoint[], today: string, target: number) {
 const trend = weightTrend(weights, today);
 const { latest, previousCount, recentCount, recentMean, weekly } = trend;
 if (!latest || latest.date < shiftMealDate(today, -2)) return { trend, state: 'stale' } as const;
 if (latest.kg === target) return { trend, state: 'at-target' } as const;
 if (previousCount < 3 || recentCount < 3 || weekly === null || recentMean === null) return { trend, state: 'sparse' } as const;
 if (Math.abs(weekly) < 0.1) return { trend, state: 'flat' } as const;
 const remaining = target - recentMean;
 if (Math.sign(remaining) !== Math.sign(weekly)) return { trend, state: 'opposite' } as const;
 const weeks = remaining / weekly;
 if (Math.abs(weekly) > recentMean * 0.01 || weeks > 26) return { trend, state: 'uncertain' } as const;
 return { trend, state: 'estimate', weeks: Math.max(0.1, Math.round(weeks * 10) / 10) } as const;
}
