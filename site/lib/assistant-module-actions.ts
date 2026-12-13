import { z } from 'zod';
import { financeCurrencies, financeDate, financeEntryInput, financePeriods, financeStates, financeSubscriptionInput } from './finance';
import { petEventKinds, petSpecies } from './life-organizer';
import { nutritionSchema } from './meal-composition';
import { mediaKinds, mediaRating } from './media-library';
import { recordSchema } from './record';
import { dailySnapshotSchema } from './daily-share';
import { moneyCodes } from './possessions';
import { albumVisibility, dailyShare, expansionIntent, financeEntryChanges, journalEdit, possessionEdit, shareRevoke,
 siteRemove, subscriptionChanges, visitAdd, visitEdit, weightEdit, workoutEdit, workoutAdd, petProfileEdit, petEventEdit, scheduleEdit,
 mealPresetEdit, mealNoteEdit, subscriptionPayment, photoEdit, sharedFoodCopy, sharedFoodReview, scheduleOccurrence, taskBatchEdit, routineEdit,
 tripVisitsEdit,travelPlanOptions,sharedFoodImport,albumOrder } from './assistant-expansion-actions';

export const moduleActionFormat = 'assistant-module-v1';
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max);
const amount = z.number().int().min(0).max(10000000000);
const currency = z.enum(financeCurrencies);
const mediaChanges = z.object({status:recordSchema.shape.status.optional(),rating:mediaRating.nullable().optional(),
 notes:z.string().max(10000).optional()}).strict()
 .refine(value=>Object.keys(value).length>0);
export const moduleActionSchema = z.discriminatedUnion('kind', [
 journalEdit, possessionEdit, visitEdit, visitAdd, weightEdit, workoutEdit, workoutAdd, siteRemove, dailyShare, shareRevoke, albumVisibility,
 petProfileEdit, petEventEdit, scheduleEdit, mealPresetEdit, mealNoteEdit, subscriptionPayment, photoEdit,sharedFoodCopy,sharedFoodReview,
 scheduleOccurrence,taskBatchEdit,routineEdit,tripVisitsEdit,travelPlanOptions,sharedFoodImport,albumOrder,
 z.object({ kind: z.literal('journal'), title: text(200), date: financeDate, body: text(5000) }).strict(),
 z.object({ kind: z.literal('journalAppend'), title: text(200), date: financeDate.nullable(), body: text(5000) }).strict(),
 z.object({ kind: z.literal('taskDone'), title: text(120), date: financeDate.nullable() }).strict(),
 z.object({ kind: z.literal('subscriptionState'), name: text(100), state: z.enum(['active','paused','cancelled']) }).strict(),
 z.object({kind:z.literal('financeEntryEdit'),name:text(100),date:financeDate.optional(),
  entryKind:financeEntryInput.shape.kind.optional(),account:text(50).optional(),changes:financeEntryChanges}).strict(),
 z.object({kind:z.literal('subscriptionEdit'),name:text(100),currentDueDate:financeDate.optional(),changes:subscriptionChanges}).strict(),
 z.object({kind:z.literal('mediaEdit'),title:text(200),type:z.enum(mediaKinds).optional(),date:financeDate.optional(),changes:mediaChanges}).strict(),
 z.object({ kind: z.literal('media'), type: z.enum(mediaKinds), title: text(200), date: financeDate,
  status: z.enum(['计划中','进行中','已完成']), rating: mediaRating.nullable(), notes: optionalText(3000) }).strict(),
 z.object({ kind: z.literal('possession'), name: text(120), date: financeDate, amount, currency: z.enum(moneyCodes),
  category: optionalText(60), notes: optionalText(1500) }).strict(),
 z.object({ kind: z.literal('subscription'), data: financeSubscriptionInput.omit({ state: true }).strict() }).strict(),
 z.object({ kind: z.literal('income'), data: financeEntryInput.omit({ kind: true }).strict() }).strict(),
 z.object({ kind: z.literal('pet'), name: text(100), species: z.enum(Object.keys(petSpecies) as ['cat','dog','rabbit','bird','other']),
  breed: optionalText(100), note: optionalText(1500) }).strict(),
 z.object({ kind: z.literal('petEvent'), petName: text(100), type: z.enum(['deworming','vaccination','vet','other']),
  date: financeDate, status: z.enum(['planned','done']), title: optionalText(100), note: optionalText(500) }).strict(),
 z.object({kind:z.literal('petEventDone'),petName:text(100),type:z.enum(['deworming','vaccination','vet','other']).optional(),
  date:financeDate.optional(),title:text(100).optional()}).strict(),
 z.object({ kind: z.literal('album'), title: text(100), subtitle: optionalText(120), intro: optionalText(1500) }).strict(),
 z.object({kind:z.literal('foodNutrition'), name:text(140), amount:z.number().positive().max(100000), unit:text(20), nutrition:nutritionSchema.partial().refine(value=>Object.keys(value).length>0)}).strict(),
 z.object({kind:z.literal('foodUnit'),name:text(140),unit:text(20),amount:z.number().positive().max(100000),equivalentUnit:text(20),replace:z.boolean().optional()}).strict(),
 z.object({ kind: z.literal('food'), name: text(100), amount: z.number().positive().max(100000),
  unit: text(20), nutrition: nutritionSchema.nullable() }).strict(),
 z.object({ kind: z.literal('weight'), date: financeDate, amount: z.number().positive().max(1500), unit: z.enum(['kg','lb']) }).strict(),
]);

export type ModuleAction = z.infer<typeof moduleActionSchema>;
export type ModuleKind = ModuleAction['kind'];
export const foodTargetSchema=z.object({id:z.string().uuid(),before:z.string().regex(/^[a-f0-9]{64}$/),after:z.string().regex(/^[a-f0-9]{64}$/),previous:z.string().max(500).optional()}).strict();
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
export const recordEditTargetSchema = z.object({
 id:z.string().min(1).max(200),
 rows:z.array(z.tuple([text(30),text(2200)])).min(1).max(36),
 location:z.string().regex(/^\/space(?:\?|$)/).optional(),
 sharePreview:dailySnapshotSchema.optional(),
 event:z.enum(['songjian-journal-updated','songjian-records-updated','songjian-finance-updated',
  'songjian-possessions-updated','songjian-foods-updated','songjian-travel-updated','songjian-pets-updated','songjian-photography-updated']).optional(),
 version:z.discriminatedUnion('kind', [
  z.object({kind:z.literal('revision'),revision:z.number().int().nonnegative()}),
  z.object({kind:z.literal('media'),before:fingerprint,after:fingerprint,imageId:z.string().nullable()}),
  z.object({kind:z.literal('pet'),revision:z.number().int().nonnegative(),eventId:z.string().uuid()}),
  z.object({kind:z.literal('snapshot'),before:fingerprint}),
 ]),
}).strict();
export type RecordEditTarget = z.infer<typeof recordEditTargetSchema>;
export type ModuleDraft = { requestedSubscription?:string; foodTarget?:z.infer<typeof foodTargetSchema>; recordEditTarget?:RecordEditTarget; id: string; action: ModuleAction; target?: { id: string; revision: number; description?: string } };
export const moduleDraftOutput = z.object({ message: text(800), action: moduleActionSchema.nullable() }).strict();
const intents: [ModuleKind, RegExp][] = [
 ['journal', /日记/], ['media', /书影音|游戏|文娱|观影|读书记录|图书|电影|电视剧|音乐|专辑.*听|看完了|读完了/],
 ['possession', /物品|物品账本/], ['subscription', /订阅|续费/], ['income', /收入|进账|工资到账/],
 ['pet', /宠物档案|新增宠物|添加宠物|新建宠物/], ['petEvent', /疫苗|驱虫|兽医|宠物.*(?:就诊|复诊)/],
 ['album', /摄影.*专辑|相册|照片.*专辑|摄影专辑/], ['food', /食物库|收藏食物|新建食物/], ['weight', /称重|记体重|体重记录|体重.*(?:公斤|千克|磅|kg|lb)/i],
];

import {spokenAction} from './assistant-spoken-action';
const destinations:Partial<Record<string,ModuleKind>>={
 日记:'journal',物品账本:'possession',物品库:'possession',旅行足迹:'visitAdd',足迹:'visitAdd',
 个人食物库:'food',食物库:'food',文娱:'media',书影音:'media',相册:'album'
};
function spokenModule(q:string):ModuleKind|null{
 const command=spokenAction(q);
 if(!command||command.expense)return null;
 const {body,destination}=command;
 if(destination)return destinations[destination]??null;
 if(/日程|待办|记账|提醒我/.test(body))return null;
 if(/未续费|没续费|没扣款|未扣款|尚未/.test(body))return null;
 if(/订阅|续费/.test(body)){
  if(/已扣款|已经扣款|刚扣款|扣款成功|已支付|已续费|已付款/.test(body))return 'subscriptionPayment';
  return 'subscription';
 }
 if(/疫苗|驱虫|兽医|宠物.*(?:就诊|复诊)/.test(body))return 'petEvent';
 if(/目标|趋势|宠物体重/.test(body))return null;
 if(/体重|称重|称了\s*\d+(?:\.\d+)?\s*(?:公斤|千克|kg|磅|lb)/i.test(body)&&!/目标|趋势|宠物/.test(body))return 'weight';
 if(/训练|卧推|深蹲|硬拉|俯卧撑|引体向上|平板支撑|划船|哑铃|杠铃|卷腹|弯举|静蹲/.test(body)&&/组|次数/.test(body)&&!/模板|计划|建议/.test(body))return 'workoutAdd';
 if(/到访|旅行足迹/.test(body))return 'visitAdd';
 if(/收入|进账|工资到账|收到(?:了)?工资|发工资/.test(body))return 'income';
 if(!/医生|看病|报告|账单|日记/.test(body)&&/(?:看了|看完了?|看过了?|读了|读完了?|听了|听完了?)\s*[^，,。！!\s][^，,。！!]{0,100}$/.test(body))return 'media';
 return intents.find(([,pattern])=>pattern.test(body))?.[0]??null;
}

export function moduleActionIntent(question: string) {
 const expansion = expansionIntent(question);
 if (expansion) return expansion;
 if ((/清空/.test(question)&&!/订阅.*备注|备注.*订阅/.test(question)) || /删除|批量|公开|发布|导入|导出|撤销|[?？]|怎么|如何/.test(question)) return null;
 if (/食物库|个人食物/.test(question) && /改|更正|更新|修正/.test(question) && /营养|热量|能量|蛋白质|碳水|脂肪/.test(question) && !/不要|不用|别|如果|假如|吗/.test(question)) return 'foodNutrition' as const;
 if (/食物库|个人食物/.test(question) && /添加|增加|新增|补充/.test(question) && /换算单位|单位换算/.test(question) && !/不要|别给|如果/.test(question))return 'foodUnit' as const;
 if (/食物库|个人食物/.test(question) && /改|更正|修正|更新/.test(question) && /换算/.test(question) && !/不要|不用|别改|如果/.test(question)) return 'foodUnit' as const;
 const edit = /更名|改|更正|修正|调[整到为]|提前|推迟|挪到|更新|设为|标[为记成]|重新分|归类|打\s*[一二三四五1-5]\s*分|评\s*[一二三四五1-5]\s*分|打分|给.{0,65}[一二三四五1-5]\s*[星分]|清除.{0,30}评分|取消.{0,30}评分/;
 if (!/不要|不用|别(?:更正|改|动|标记)|如果|假如|吗[。！!]*$|已改|改过/.test(question)) {
  if (!/记账流水|这笔(?:流水|支出|收入)|流水(?:的)?(?:分类|备注)/.test(question) && (edit.test(question)||/清空|清除/.test(question)&&/备注/.test(question)) && /订阅|续费|扣款日|扣费日/.test(question) && /价格|价钱|金额|费用|涨[价到]|扣[款费]|续费日|英镑|美元|欧元|人民币|元|周期|账户|名称|名字|改名|更名|分类|类别|归类|备注|£|€|GBP|USD|EUR|CNY|HKD/i.test(question)) return 'subscriptionEdit' as const;
  if (edit.test(question) && /收入|进账|工资|流水|记账|支出/.test(question) && /分类|归类|类别|收入|进账|工资|日期|日期|名称|账户|备注/.test(question)) return 'financeEntryEdit' as const;
  if (edit.test(question) && /书影音|游戏|文娱|收藏|电影|影视|图书|电视剧|音乐|专辑|评分|[想在已][看读听]|打分|[打评]\s*[一二三四五1-5]\s*分|[一二三四五1-5]\s*星/.test(question) && !/日记/.test(question)) return 'mediaEdit' as const;
  if (/完成|做完|已做|勾选|打卡/.test(question) && /宠物|疫苗|驱虫|兽医|复诊|照护/.test(question) && /计划|原来|原先|已有|那条|这一?条|标为|标记|勾选/.test(question)) return 'petEventDone' as const;
 }
 if (/(?:暂停|恢复|取消|停掉).{0,50}(?:订阅|续费)|订阅.{0,40}(?:暂停|恢复|取消|停掉)/.test(question)) return 'subscriptionState' as const;
 if (/(?:完成|勾选).{0,20}待办|待办.{0,45}(?:已完成|标为完成|勾选)/.test(question)) return 'taskDone' as const;
 if (/(?:补充|追加|加上|补写).{0,40}日记|日记.{0,50}(?:补充|追加|加上|补写)/.test(question)) return 'journalAppend' as const;
 if (/修改|改成|改为|暂停|取消/.test(question)) return null;
 const spoken=spokenModule(question);
 if(spoken)return spoken;
 if (/^(?:请|帮我|麻烦|给我|奥莉[，, ]*)*(?:记账|记支出|记录支出|新增支出|记(?:录|下)?一笔支出)/.test(question)) return null;
 if (!/^(?:奥莉[，, ]*)?(?:请|麻烦|帮我|替我|给我|我想|为我|把|给|为|记录|新增|新建|创建|添加|写|记|收藏|补记|登记)/.test(question)) return null;
 if (!/记录|新增|新建|创建|添加|写|记|收藏|补记|登记/.test(question) || /(?:吗|如何|怎么|有哪些|一共|多少|总结|能不能)[。？?]*$/.test(question)) return null;
 return intents.find(([, pattern]) => pattern.test(question))?.[0] ?? null;
}

export const moduleInfo: Record<ModuleKind, { label: string; location: string; event?: string }> = {
 journalEdit: {label:'日记更正',location:'/space?section=journal',event:'songjian-journal-updated'},
 possessionEdit: {label:'物品更正',location:'/space?section=possessions',event:'songjian-possessions-updated'},
 visitEdit: {label:'足迹更正',location:'/space?section=travel',event:'songjian-travel-updated'},
 visitAdd: {label:'新增足迹',location:'/space?section=travel',event:'songjian-travel-updated'},
 weightEdit: {label:'称重更正',location:'/space?section=fitness'},
 workoutEdit: {label:'训练组次更正',location:'/space?section=fitness',event:'songjian-records-updated'},
 workoutAdd: {label:'记录训练',location:'/space?section=fitness',event:'songjian-records-updated'},
 petProfileEdit: {label:'宠物档案更正',location:'/space?section=pets',event:'songjian-pets-updated'},
 petEventEdit: {label:'宠物照护更正',location:'/space?section=pets',event:'songjian-pets-updated'},
 scheduleEdit: {label:'日程与待办更正',location:'/space?section=schedule',event:'songjian-schedule-updated'},
 mealPresetEdit: {label:'常吃套餐',location:'/space?section=meal&mealTab=foods',event:'songjian-foods-updated'},
 mealNoteEdit: {label:'餐食备注更正',location:'/space?section=meal',event:'songjian-records-updated'},
 subscriptionPayment: {label:'订阅续费入账',location:'/space?section=finance',event:'songjian-finance-updated'},
 photoEdit: {label:'摄影作品更正',location:'/space?section=photo',event:'songjian-photography-updated'},
 sharedFoodCopy: {label:'共享食物库条目',location:'/space?section=meal&mealTab=foods&foodTab=shared'},
 sharedFoodReview: {label:'共享库成员变更',location:'/space?section=meal&mealTab=foods&foodTab=shared'},
 scheduleOccurrence: {label:'单次日程例外',location:'/space?section=schedule',event:'songjian-schedule-updated'},
 taskBatchEdit: {label:'批量修改待办',location:'/space?section=schedule',event:'songjian-schedule-updated'},
 routineEdit: {label:'训练模板更正',location:'/space?section=fitness&gymTab=plan'},
 tripVisitsEdit: {label:'行程到访确认',location:'/space?section=travel',event:'songjian-travel-updated'},
 travelPlanOptions: {label:'旅行安排更正',location:'/space?section=travel',event:'songjian-travel-updated'},
 sharedFoodImport: {label:'保存共享条目',location:'/space?section=meal&mealTab=foods',event:'songjian-foods-updated'},
 albumOrder: {label:'摄影专辑排序',location:'/space?section=photo',event:'songjian-photography-updated'},
 siteRemove: {label:'删除记录',location:'/space'},
 dailyShare: {label:'创建当日分享',location:'/space?section=overview'},
 shareRevoke: {label:'撤销分享',location:'/space?section=overview'},
 albumVisibility: {label:'摄影专辑可见性',location:'/space?section=photo',event:'songjian-photography-updated'},
 journalAppend: { label:'日记追加内容', location:'/space?section=journal', event:'songjian-journal-updated' },
 taskDone: { label:'完成待办', location:'/space?section=schedule', event:'songjian-schedule-updated' },
 subscriptionState: { label:'订阅状态', location:'/space?section=subscriptions', event:'songjian-finance-updated' },
 financeEntryEdit: { label:'流水更正', location:'/space?section=finance', event:'songjian-finance-updated' },
 subscriptionEdit: { label:'订阅更正', location:'/space?section=subscriptions', event:'songjian-finance-updated' },
 mediaEdit: { label:'收藏更正', location:'/space?section=library', event:'songjian-records-updated' },
 petEventDone: { label:'完成宠物照护', location:'/space?section=pets', event:'songjian-pets-updated' },
 journal: { label:'日记', location:'/space?section=journal', event:'songjian-journal-updated' },
 media: { label:'文娱记录', location:'/space?section=library', event:'songjian-records-updated' },
 possession: { label:'物品', location:'/space?section=possessions', event:'songjian-possessions-updated' },
 subscription: { label:'订阅', location:'/space?section=subscriptions', event:'songjian-finance-updated' },
 income: { label:'收入', location:'/space?section=finance', event:'songjian-finance-updated' },
 pet: { label:'宠物档案', location:'/space?section=pets', event:'songjian-pets-updated' },
 petEvent: { label:'宠物照护记录', location:'/space?section=pets', event:'songjian-pets-updated' },
 album: { label:'摄影专辑草稿', location:'/space?section=photo', event:'songjian-photography-updated' },
 foodNutrition: {label:'更正食物营养', location:'/space?section=meal&mealTab=foods', event:'songjian-foods-updated'},
 foodUnit: {label:'添加食物换算单位',location:'/space?section=meal&mealTab=foods',event:'songjian-foods-updated'},
 food: { label:'个人食物', location:'/space?section=meal&mealTab=foods', event:'songjian-foods-updated' },
 weight: { label:'手动称重', location:'/space?section=fitness' },
};

export const nutrientLabels = {calories_kcal:'热量', protein_g:'蛋白质', carbs_g:'碳水', fat_g:'脂肪'} as const;

export function moduleReview(action: ModuleAction): [string,string][] {
 switch (action.kind) {
  case 'journalEdit':
  case 'possessionEdit':
  case 'visitEdit':
  case 'visitAdd':
  case 'weightEdit':
  case 'workoutEdit':
  case 'workoutAdd':
  case 'petProfileEdit':
  case 'petEventEdit':
  case 'scheduleEdit':
  case 'mealPresetEdit':
  case 'mealNoteEdit':
  case 'subscriptionPayment':
  case 'photoEdit':
  case 'sharedFoodCopy':
  case 'sharedFoodReview':
  case 'scheduleOccurrence':
  case 'taskBatchEdit':
  case 'routineEdit':
  case 'tripVisitsEdit':
  case 'travelPlanOptions':
  case 'sharedFoodImport':
  case 'albumOrder':
  case 'dailyShare':
  case 'shareRevoke':
  case 'albumVisibility':
  case 'siteRemove': return [];
  case 'financeEntryEdit':
  case 'subscriptionEdit':
  case 'mediaEdit':
  case 'petEventDone': return [];
  case 'journalAppend': return [['标题',action.title],['日期',action.date??''],['追加正文',action.body]];
  case 'taskDone': return [['待办',action.title],['日期',action.date??''],['更改为','已完成']];
  case 'subscriptionState': return [['订阅',action.name],['更改为',financeStates[action.state]],['生效范围','松间订阅记录']];
  case 'journal': return [['日期',action.date],['标题',action.title],['正文',action.body]];
  case 'media': return [['作品',action.title],['类型',{book:'图书',movie:'影视',music:'音乐',game:'游戏'}[action.type]],['日期',action.date],['状态',action.status],['评分',action.rating ? action.rating+' / 5' : '未评分'],['短评',action.notes]];
  case 'possession': return [['名称',action.name],['购入日期',action.date],['价格',action.currency+' '+(action.amount/100).toFixed(2)],['分类',action.category],['备注',action.notes]];
  case 'subscription': return [['名称',action.data.name],['金额',action.data.currency+' '+(action.data.amount/100).toFixed(2)],['周期',financePeriods[action.data.period]],['下次扣费',action.data.dueDate],['分类',action.data.category],['账户',action.data.account],['备注',action.data.note]];
  case 'income': return [['名称',action.data.name],['金额',action.data.currency+' '+(action.data.amount/100).toFixed(2)],['日期',action.data.date],['分类',action.data.category],['账户',action.data.account],['备注',action.data.note]];
  case 'pet': return [['名称',action.name],['种类',petSpecies[action.species]],['品种',action.breed],['备注',action.note]];
  case 'petEvent': return [['宠物',action.petName],['照护',action.title||petEventKinds[action.type]],['日期',action.date],['状态',action.status==='done'?'已完成':'计划中'],['备注',action.note]];
  case 'album': return [['标题',action.title],['副标题',action.subtitle],['介绍',action.intro],['可见性','仅本人']];
  case 'foodNutrition': return [['食物',action.name],['每份基准',action.amount+' '+action.unit],...Object.entries(action.nutrition).map(([key,value]):[string,string]=>[nutrientLabels[key as keyof typeof nutrientLabels],value+(key==='calories_kcal'?' kcal':' g')])];
  case 'foodUnit': return [['食物',action.name],[action.replace?'新换算':'新增换算','1 '+action.unit+' = '+action.amount+' '+action.equivalentUnit]];
  case 'food': return [['名称',action.name],['基准',action.amount+' '+action.unit],['单位营养',action.nutrition ? [action.nutrition.calories_kcal+' kcal', '蛋白质 '+action.nutrition.protein_g+' g', '碳水 '+action.nutrition.carbs_g+' g', '脂肪 '+action.nutrition.fat_g+' g'].join(' · ') : '待填写']];
  case 'weight': return [['日期',action.date],['体重',action.amount+' '+action.unit],['数据来源','openGym 手动记录']];
 }
}
