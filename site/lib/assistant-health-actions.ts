import {spokenAction} from './assistant-spoken-action';
import { z } from 'zod';
import { mealNames, shiftMealDate } from './meal-diary';

export { mealNames as mealSlots };
const mealSlots = mealNames;
export const assistantMealInput = z.object({
 id: z.string().uuid(),
 date: z.string().date(),
 title: z.enum(mealSlots),
 notes: z.string().trim().min(1).max(1500),
 analyze: z.boolean(),
}).strict();
export const assistantMealTarget=z.object({id:z.string().uuid(),revision:z.string().regex(/^[a-f0-9]{64}$/),label:z.string().max(260)}).strict();
const mealSuggestion=z.object({
 text:z.string().min(1).max(1500), term:z.string().min(1).max(100), offset:z.number().int().min(0).max(1500),
 options:z.array(z.object({name:z.string().max(100),replacement:z.string().max(180),foodId:z.string().max(100)}).strict()).min(1).max(5),
}).strict();
export type MealSuggestion=z.infer<typeof mealSuggestion>;
export const assistantMealDraft = assistantMealInput.omit({ analyze: true }).extend({
 suggestion:mealSuggestion.optional(),
 quantityQuestion:z.string().min(1).max(1500).optional(),
 keepOriginal:z.literal(true).optional(),
 title: z.enum(mealSlots).nullable(),
 notes: z.string().max(1500),
 appendTargets: z.array(assistantMealTarget).min(1).max(20).optional(),
});
export type AssistantMealDraft = z.infer<typeof assistantMealDraft>;
export type AssistantMealLibraryPreview = {
 items: { name: string; quantity: number; unit: string; source: string | null; nutrition: {calories_kcal:number;protein_g:number;carbs_g:number;fat_g:number} | null }[];
 remaining: { text: string; issue: 'quantity' | 'ambiguous' | 'unmatched' }[];
 receipt: string;
 canAnalyze: boolean;
};

function mealSlot(text: string): AssistantMealDraft['title'] {
 if (/早餐|早饭|早上|早晨/.test(text)) return '早餐';
 if (/午餐|午饭|中午/.test(text)) return '午餐';
 if (/晚餐|晚饭|晚上/.test(text)) return '晚餐';
 if (/加餐|零食|夜宵/.test(text)) return '加餐';
 return null;
}

const mealAction = /^(?:奥莉[\s，,：:]*)?(?:(?:请问|麻烦|能不能|可不可以|可以|能|请|帮我|帮忙|给我|替我|我想)[\s，,：:]*)*(?:记录一下|记录|补记|记下|记一下|记一笔|记(?!账)|添加|补录|新增|登记|加(?=(?:个|一[份顿条])?(?:今天|昨天|前天|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵)))\s*/;
const mealNoun = /一餐|一顿饭|饮食|餐食|餐饮|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵/;
const otherAction = /营养目标|摄入目标|热量目标|修改.*(?:记录|餐食)|删除|付款|支出|报销|日程|待办|提醒我|到(?:食物库|日记|账本)/;
const readOnlyMeal = /[?？]|什么|哪些|多少|怎么|如何|有没有|吃没吃|查一下|查看/;

import { spokenMealReport } from "./assistant-spoken-meal";

export function mealDraftFromQuestion(question: string, today: string, id: string): AssistantMealDraft | null {
 if(/(?:不要|别|不用|不必|不需要|先别)(?:帮我|给我)?(?:记|补记|加|录|登记)/.test(question))return null;
 const spoken=spokenAction(question);
 if(spoken?.expense || spoken?.destination && !/^(饮食|餐食)$/.test(spoken.destination))return null;
 const value = spokenMealReport(spoken && !mealAction.test(spoken.body)?'记录'+spoken.body:question.trim());
 if (otherAction.test(value) || /花了|付了/.test(value)) return null;
 const request = value.match(mealAction);
 const statement = value.match(/^(?:我\s*)?(?:(?:今天|今日|昨天|昨日|前天)的?)?(?:早餐|午餐|晚餐|加餐|早饭|午饭|晚饭|早上|中午|晚上)\s*(?:吃了|喝了)[\s\S]+$/);
 const reported=/^(?:我\s*)?(?:(?:今天|今日|昨天|昨日|前天)的?)?(?:刚才|刚刚)?(?:吃了|喝了)\s*[^？?]+$/.test(value)
  && !/吗|么|会不会|能不能|要不要|如果|假如|热量|卡路里|怎么样|合适|估算|分析|还[能可]|怎么办|建议|够不够|过敏|头晕|不舒服|肚子疼|吃了药|[，,].*(?:帮我|然后|顺便)/.test(value);
 if (!request && (!(statement||reported) || readOnlyMeal.test(value))) return null;
 // A polite modal ending still expresses a write request. Actual questions
 // about the contents of a meal continue through the read-only route.
 const target = request ? value.slice(request[0].length).replace(/(?:可以吗|行吗|好吗|吗|么|吧|呢)[?？!！。]*$|[?？]+$/, '').trim() : value.replace(/^我\s*/, '');
 if (readOnlyMeal.test(target)) return null;
 if (request && !mealNoun.test(target) && !/吃了|喝了/.test(target)) return null;
 const text = target.replace(/^[\s，,：:]*/, '').replace(/^(?:个|一[份顿条])\s*(?=(?:今天|昨天|前天|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵))/, '').replace(/^(?:一餐|一顿饭|饮食|餐食|餐饮)(?=$|[\s，,：:。！!])[\s，,：:]*/, '');
 const dateToken = text.match(/^\s*(\d{4}-\d{2}-\d{2}|今天|今日|昨天|昨日|前天)/)?.[1];
 const date = dateToken && z.string().date().safeParse(dateToken).success ? dateToken
  : shiftMealDate(today, /昨天|昨日/.test(dateToken ?? '') ? -1 : dateToken === '前天' ? -2 : 0);
 const withoutDate = dateToken ? text.slice(dateToken.length).replace(/^[\s的，,：:]*/, '') : text;
 const slot = withoutDate.match(/^(早餐|午餐|晚餐|加餐|早饭|午饭|晚饭|早上|早晨|中午|晚上|零食|夜宵)/)?.[1];
 const namedPreset = slot && /^(?:早餐|午餐|晚餐|加餐|早饭|午饭|晚饭)套餐/.test(withoutDate);
 const content = (slot && !namedPreset ? withoutDate.slice(slot.length) : withoutDate).replace(/^[\s，,：:]*/, '').replace(/^(?:(?:刚才|刚刚)?(?:吃了|喝了)|是[：:])/, '').trim();
 return { id, date, title: slot ? mealSlot(slot) : null, notes: /^[。！!]+$/.test(content) ? '' : content };
}

const appendLead=/^(?:(?:奥莉|请|麻烦|能不能|可以|能|帮我|给我|把)[\s，,：:]*)+/;
const appendDate='(\\d{4}-\\d{2}-\\d{2}|今天|今日|昨天|昨日|前天)';
const appendPattern=new RegExp('^(.*?)\\s*(?:加进|加到|加入|补进|补到|追加到|记进|记到)\\s*(?:我(?:的)?)?\\s*(?:'+appendDate+'\\s*的?)?(早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵|零食)(?:记录|里面|里|中)?[\\s：:,，]*(.*)$');
const appendMealFirst=new RegExp('^(?:给\\s*)?(?:'+appendDate+'\\s*的?)?(早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵|零食)(?:记录|里面|里|中)?[\\s：:,，]*(?:再加|加上|添加|追加|补记|补录|加)\\s*(.+)$');
const appendReference=/^(?:刚才的|刚才提到的|刚才吃的|这份|这个|它|这一项)$/;

export function isMealAppendConfirmation(question:string) {
 const value=question.normalize('NFKC').trim().replace(appendLead,'');
 return /^(?:修改|更新|补记|补录)(?:一下)?(?:刚才的|这条|我的)?(?:饮食|餐食)记录[啊呀吧呢。！!]*$/.test(value);
}

export function mealAppendRequest(question:string,today:string,previous='') {
 const confirming=isMealAppendConfirmation(question);
 const original=(confirming?previous:question).trim().replace(appendLead,'');
 const value=original.replace(/(?:可以吗|行吗|好吗|吗|么|吧|呢)?[?？!！。]*$/,'');
 if(otherAction.test(value)||/如果|要是|假如|假设|不要|不用|先别|别加|花了|付了|^(?:如何|怎么|怎样)/.test(value))return null;
 const mealFirst=appendMealFirst.exec(value);
 const foodFirst=mealFirst?null:appendPattern.exec(value);
 const slot=mealFirst?.[2]??foodFirst?.[3];
 if(!slot)return null;
 const explicitDate=mealFirst?.[1]??foodFirst?.[2];
 const text=mealFirst?mealFirst[3].replace(/^个\s*/,''):(foodFirst?.[4]||foodFirst?.[1]||'');
 if(readOnlyMeal.test(text)||/会不会|怎么样|要不要|合不合适/.test(text)||(mealFirst&&/[?？吗么呢][?？!！。]*$/.test(original)))return null;
 const direct=text.trim().replace(appendReference,'');
 if(confirming&&!direct)return null;
 const hadFood=/(?:吃|喝)(?:了|过)|刚(?:刚|才)吃/.test(previous)||
  /热量|卡路里|千卡|营养|摄入/.test(previous)&&/(?:[一二两三四五六七八九十半\d]+)\s*(?:口|克|毫升|杯|个|碗|份|片|勺|块|瓶|袋|根|颗|只|条|kg|g|ml)/i.test(previous);
 const dateToken=explicitDate||(!direct&&hadFood?previous.match(/^\s*(?:我)?(\d{4}-\d{2}-\d{2}|今天|今日|昨天|昨日|前天)/)?.[1]:undefined);
 if(dateToken&&/^\d/.test(dateToken)&&!z.string().date().safeParse(dateToken).success)return null;
 const date=dateToken&&z.string().date().safeParse(dateToken).success ? dateToken
  : shiftMealDate(today,/昨天|昨日/.test(dateToken??'')?-1:dateToken==='前天'?-2:0);
 const prior=previous.trim().replace(/^(?:我)?\s*(?:今天|今日|昨天|昨日|前天)?的?(?:刚才|刚刚|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐)?\s*(?:吃了|喝了)?\s*/,'')
  .replace(/(?:[，,。；;\s]*(?:大概|大约|估计|差不多|一共|有多少|是多少|热量|多少|怎么算|能(?:帮我)?(?:估算|估一下|估下)|能帮我|帮我估算).*)$/,'').replace(/[?？。！!，,]+$/,'').trim();
 const notes=direct||(hadFood&&!otherAction.test(previous)&&!readOnlyMeal.test(prior)&&prior.length<=260?prior:'');
 return {date,title:mealSlot(slot)!,notes};
}

export function mealFollowupNotes(question: string) {
 const value = question.trim();
 if (!value || otherAction.test(value) || readOnlyMeal.test(value) || /[吗么呢][。！!]*$/.test(value) || /^(?:不|取消|算了|先别|换个|改为|帮我|请|查看|查询|总结)/.test(value)) return null;
 if (/体重|称重|训练|健身|旅行|订阅|借款|费用|[£€¥$]|\b(?:CNY|GBP|USD|EUR|HKD)\b/i.test(value)) return null;
 const content = value.replace(/^(?:我\s*)?(?:吃了|喝了|有|是)[：:\s]*/, '').trim();
 return content && (/^(?:我\s*)?(?:吃了|喝了)/.test(value) || /(?:\d+(?:\.\d+)?|[一二两三四五六七八九十半]+)\s*(?:口|克|毫升|杯|个|碗|份|片|勺|块|瓶|袋|根|颗|只|条|(?:kg|g|ml)\b)/i.test(content)) ? content : null;
}

export function mealFollowupLibraryCandidate(question: string) {
 const value = question.trim();
 return value.length <= 100 && !!value && !otherAction.test(value) && !readOnlyMeal.test(value)
  && !/[吗么呢]$|^(?:不|取消|算了|先别|换个|改为|帮我|请|查询|总结)/.test(value);
}

export const fitnessDraftFormat = 'assistant-fitness-v1';
export function isFitnessPlanRequest(question: string) {
 const value = question.trim();
 if (/^(?:如何|怎么)|已有|删除|取消|修改|调整|改写/.test(value)) return false;
 return /(?:制定|制订|生成|起草|规划|安排|设计|做|创建|给我|帮我写)[\s\S]{0,55}(?:健身|训练|力量|有氧)(?:课表|方案|安排|计划|模板)|(?:健身|训练)(?:计划|课表).{0,25}(?:制定|生成|起草|创建)/.test(value);
}

const limits = z.object({
 sets: z.number().int().min(1).max(12),
 exerciseId: z.string().min(1).max(200),
});
export const fitnessExercise = z.discriminatedUnion('mode', [
 limits.extend({ mode: z.literal('reps'), reps: z.number().int().min(1).max(100) }).strict(),
 limits.extend({ mode: z.literal('time'), sec: z.number().int().min(1).max(1800) }).strict(),
 limits.extend({ mode: z.literal('cardio'), min: z.number().int().min(1).max(180) }).strict(),
]);
export const fitnessPlanOutput = z.object({
 summary: z.string().trim().min(1).max(1200),
 routines: z.array(z.object({
  name: z.string().trim().min(1).max(80),
  exercises: z.array(fitnessExercise).min(1).max(12),
 }).strict().refine(r => new Set(r.exercises.map(e => e.exerciseId)).size === r.exercises.length)).max(7),
}).strict();

export type FitnessPlan = z.infer<typeof fitnessPlanOutput>;
export type AssistantFitnessDraft = { id: string; routines: {
 name: string;
 exercises: { label: string; exercise: z.infer<typeof fitnessExercise> }[];
}[] };
