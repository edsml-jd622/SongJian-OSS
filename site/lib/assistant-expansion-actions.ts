import { z } from 'zod';
import { financeDate, financeEntryInput, financeSubscriptionInput } from './finance';
import { possessionCare, possessionFields } from './possessions';
import { countryCode } from './travel';

const text = (max:number) => z.string().trim().min(1).max(max);
const optional = (max:number) => z.string().trim().max(max).optional();
const date = financeDate.optional();
const unit = z.enum(['kg','lb']);
const nonempty = (value:object) => Object.keys(value).length > 0;

export const journalEdit = z.object({kind:z.literal('journalEdit'),title:optional(200),date,changes:z.object({
 title:text(200).optional(),date,
 replace:z.object({before:text(2000),after:z.string().max(3000).refine(value=>!value.includes('\n'))}).strict().optional(),
}).strict().refine(nonempty)}).strict();
export const possessionEdit = z.object({kind:z.literal('possessionEdit'),name:text(120),date,changes:z.object({
 name:text(120).optional(),purchaseDate:date,price:possessionFields.shape.price.optional(),
 category:optional(60),notes:optional(3000),care:possessionCare.omit({proof:true}).strict().refine(nonempty).optional(),
 event:z.object({type:z.enum(['expense','sale']),date:financeDate,amount:possessionFields.shape.price,note:optional(300)}).strict().optional(),
}).strict().refine(nonempty)}).strict();
export const visitEdit = z.object({kind:z.literal('visitEdit'),place:text(120),date,changes:z.object({
 date,trip:optional(100),note:optional(1000),city:optional(100),country:countryCode.optional(),
 name:text(120).optional(),plan:text(120).nullable().optional(),
}).strict().refine(nonempty)}).strict();
export const visitAdd = z.object({kind:z.literal('visitAdd'),place:text(120),date:financeDate,trip:optional(100),note:optional(1000),
 city:optional(100),latitude:z.number().min(-85).max(85).optional(),longitude:z.number().min(-180).max(180).optional(),country:countryCode.optional(),
}).strict();
export const tripVisitsEdit = z.object({kind:z.literal('tripVisitsEdit'),trip:text(120),
 stops:z.array(z.object({title:text(120),plannedDate:date,visitedOn:date,existingName:optional(120)}).strict()).min(1).max(20),
}).strict();
export const travelPlanOptions = z.object({kind:z.literal('travelPlanOptions'),trip:text(120),date:financeDate,
 order:z.array(text(120)).min(2).max(30).optional(),stop:optional(120),locked:z.boolean().optional(),
 point:z.object({latitude:z.number().min(-85).max(85),longitude:z.number().min(-180).max(180)}).strict().optional(),
}).strict();
export const weightEdit = z.object({kind:z.literal('weightEdit'),date:financeDate,amount:z.number().positive().max(1500),unit,
 previous:z.object({amount:z.number().positive().max(1500),unit}).strict().optional(),
}).strict();
export const workoutEdit = z.object({kind:z.literal('workoutEdit'),date:financeDate,workout:optional(100),exercise:text(100),
 set:z.number().int().min(1).max(500),changes:z.object({weight:z.number().nonnegative().max(1500).optional(),
  sec:z.number().int().min(1).max(86400).optional(),unit:unit.optional(),reps:z.number().int().min(1).max(1000).optional()}).strict().refine(value=>nonempty(value)
   && !(value.sec!==undefined && value.reps!==undefined) && (value.unit===undefined||value.weight!==undefined)),
}).strict();
export const workoutAdd = z.object({kind:z.literal('workoutAdd'),date:financeDate,title:text(100),
 minutes:z.number().int().min(0).max(1440).optional(),exercises:z.array(z.object({
  name:text(100),sets:z.array(z.object({sec:z.number().int().min(1).max(86400).optional(),reps:z.number().int().min(1).max(1000).optional(),weight:z.number().min(0).max(1500).optional(),unit:unit.optional()})
   .strict().refine(value=>(value.sec===undefined)!==(value.reps===undefined) && (value.unit===undefined||value.weight!==undefined))).min(1).max(30).refine(sets=>sets.every(set=>(set.sec===undefined)===(sets[0]?.sec===undefined))),
 }).strict()).min(1).max(25),
}).strict();
export const petProfileEdit = z.object({kind:z.literal('petProfileEdit'),petName:text(100),changes:z.object({
 name:text(100).optional(),breed:optional(100),note:optional(1500),birthday:date,adopted:date,
 sex:z.enum(['unknown','female','male']).optional(),
}).strict().refine(nonempty)}).strict();
export const petEventEdit = z.object({kind:z.literal('petEventEdit'),petName:text(100),date,title:optional(100),
 type:z.enum(['deworming','vaccination','vet','other']).optional(),
 changes:z.object({date,title:text(100).optional(),note:optional(500)}).strict().refine(nonempty),
}).strict();
export const scheduleEdit = z.object({kind:z.literal('scheduleEdit'),title:text(120),date,entryKind:z.enum(['task','event']).optional(),
 changes:z.object({title:text(120).optional(),place:optional(240),note:optional(1500),repeat:z.enum(['none','weekly','monthly']).optional()})
  .strict().refine(nonempty),
}).strict();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional();
export const scheduleOccurrence = z.object({kind:z.literal('scheduleOccurrence'),title:text(120),date:financeDate,
 skip:z.boolean(),changes:z.object({date,title:text(120).optional(),start:time,end:time,place:optional(240),note:optional(1500)}).strict().optional(),
}).strict();
export const taskBatchEdit = z.object({kind:z.literal('taskBatchEdit'),done:z.boolean(),
 tasks:z.array(z.object({title:text(120),date}).strict()).min(2).max(15),
}).strict();
export const routineEdit = z.object({kind:z.literal('routineEdit'),name:text(100),rename:text(100).optional(),exercise:optional(100),
 changes:z.object({sets:z.number().int().min(1).max(12).optional(),reps:z.number().int().min(1).max(100).optional(),
 weight:z.number().min(0).max(1500).optional(),unit:unit.optional()}).strict().optional(),
}).strict();
const presetFood = z.object({name:text(100),quantity:z.number().positive().max(100000),unit:text(20)}).strict();
export const mealPresetEdit = z.object({kind:z.literal('mealPresetEdit'),name:text(100),rename:text(100).optional(),
 create:z.boolean(),entries:z.array(presetFood).min(1).max(24).optional(),
}).strict();
export const mealNoteEdit = z.object({kind:z.literal('mealNoteEdit'),title:text(200),date:financeDate,note:z.string().max(5000)}).strict();
export const subscriptionPayment = z.object({kind:z.literal('subscriptionPayment'),name:text(100),date:financeDate,dueDate:date,
 amount:financeEntryInput.shape.amount.optional(),currency:financeEntryInput.shape.currency.optional(),
}).strict();
export const photoEdit = z.object({kind:z.literal('photoEdit'),number:z.string().regex(/^\d{1,12}$/),
 changes:z.object({published:z.boolean().optional(),category:text(60).optional(),tags:z.array(text(60)).max(15).optional()})
  .strict().refine(nonempty),
}).strict();
export const sharedFoodCopy = z.object({kind:z.literal('sharedFoodCopy'),library:text(60),name:text(100),itemKind:z.enum(['food','preset'])}).strict();
export const sharedFoodImport = z.object({kind:z.literal('sharedFoodImport'),library:text(60),name:text(100),itemKind:z.enum(['food','preset'])}).strict();
export const albumOrder = z.object({kind:z.literal('albumOrder'),title:text(100),photo:z.string().regex(/^\d{1,12}$/),
 before:z.string().regex(/^\d{1,12}$/)}).strict();
export const sharedFoodReview = z.object({kind:z.literal('sharedFoodReview'),library:text(60),email:z.string().email().max(200),
 decision:z.enum(['approved','rejected','removed']),
}).strict();
export const siteRemove = z.object({kind:z.literal('siteRemove'),object:z.enum(['journal','media','possession','income','expense','visit','favoriteFood','meal','mealPreset','travelPlan','pet','petEvent','photo']),
 name:text(200),date,mediaType:z.enum(['book','movie','music','game']).optional(),petName:optional(100),
}).strict();
export const dailyShare = z.object({kind:z.literal('dailyShare'),date:financeDate,scope:z.enum(['meal','fitness','both']),
 titles:z.array(text(200)).max(60).optional(),details:z.boolean(),expiresDays:z.union([z.literal(1),z.literal(7),z.literal(30),z.literal(0)]),
}).strict();
export const shareRevoke = z.object({kind:z.literal('shareRevoke'),date,shareId:z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional()}).strict();
export const albumVisibility = z.object({kind:z.literal('albumVisibility'),title:text(100),published:z.boolean()}).strict();

export const financeEntryChanges = financeEntryInput.pick({amount:true,currency:true,category:true,name:true,date:true,account:true,note:true})
 .partial().strict().refine(nonempty);
export const subscriptionChanges = financeSubscriptionInput.pick({name:true,amount:true,currency:true,dueDate:true,period:true,account:true,category:true,note:true}).partial()
 .extend({dueDay:z.number().int().min(1).max(31).optional()}).strict()
 .refine(value=>nonempty(value) && !(value.dueDay!==undefined && value.dueDate!==undefined));

export const expansionKinds = [
 'journalEdit','possessionEdit','visitEdit','visitAdd','weightEdit','workoutEdit','workoutAdd','siteRemove','dailyShare','shareRevoke','albumVisibility',
 'petProfileEdit','petEventEdit','scheduleEdit','mealPresetEdit','mealNoteEdit','subscriptionPayment','photoEdit','sharedFoodCopy','sharedFoodReview',
 'scheduleOccurrence','taskBatchEdit','routineEdit',
 'tripVisitsEdit','travelPlanOptions','sharedFoodImport','albumOrder',
] as const;
export type ExpansionKind = typeof expansionKinds[number];

const mutation = /改|修正|更正|更新|调整|挪到|设为|修改|替换/;
export function expansionIntent(question:string):ExpansionKind|null {
 if (/怎么|如何|如果|假如|不要|不用|别(?:删|改|发布)|[?？]|是不是|吗[。！!]*$/.test(question)) return null;
 if (/共享食物库|共享库/.test(question)) {
  if (/同意|批准|拒绝|移除成员|移出/.test(question)&&/@/.test(question)) return 'sharedFoodReview';
  if (/(?:复制|保存|收藏)(?:到|进)\s*(?:个人食物库|个人套餐|我的食物库)/.test(question)) return 'sharedFoodImport';
  if (/复制到|共享到|分享到|更新共享版/.test(question)&&/个人|食物|套餐/.test(question)) return 'sharedFoodCopy';
 }
 if (/待办/.test(question) && /批量|一起|都标/.test(question) && /完成|重新打开|重开/.test(question)) return 'taskBatchEdit';
 if (/日程|会议|预约/.test(question) && /(?:只|仅|单独).{0,32}(?:这一次|这次|那次|本次|这一天)|(?:这一次|这次|那次|本次).{0,20}(?:跳过|取消)/.test(question)
    && /修改|改|取消|跳过|挪|推迟|提前/.test(question)) return 'scheduleOccurrence';
 if (/训练模板|健身模板/.test(question)&&mutation.test(question)) return 'routineEdit';
 if (/分享/.test(question) && /撤销|撤回|关闭|失效/.test(question)) return 'shareRevoke';
 if (/分享/.test(question) && /创建|生成|做一份|做个|分享.{0,25}(?:饮食|当日|今天|昨天|那天|健身|训练)|(?:饮食|健身|训练|当日).{0,25}分享/.test(question)
   && !/食物库|给.*发|发送/.test(question)) return 'dailyShare';
 if (/(?:作品|照片).{0,10}(?:编号|\d{3,})/.test(question) && /摄影|摄影作品/.test(question)
  && /标签|分类|发布|公开|下架|撤下|设为私有|设为私密/.test(question)) return 'photoEdit';
 if (/发布|公开|下架|撤下|设为私有|设为私密/.test(question) && /摄影|作品集|摄影专辑|照片专辑/.test(question)) return 'albumVisibility';
 if (/摄影专辑|照片专辑/.test(question)&&/移到|移至|挪到/.test(question)&&/前面|之前/.test(question)) return 'albumOrder';
 if (/删除|删掉|移除/.test(question) && /摄影作品|摄影照片/.test(question) && /\d/.test(question) && !/所有|全部|批量/.test(question)) return 'siteRemove';
 if (/删除|删掉|移除/.test(question) && /日记|书影音|游戏|文娱|收藏|物品|流水|收入|支出|旅行足迹|旅行计划|到访|食物库|常吃套餐|整餐|整条餐食|整顿|宠物|疫苗|驱虫|照护/.test(question)
    && !/日程|待办|附件|图片|照片|所有|全部|批量|清空|餐内|从.{0,15}(?:早餐|午餐|晚餐|加餐).{0,15}里/.test(question)) return 'siteRemove';
 if (mutation.test(question) && /日记/.test(question) && /标题|日期|改名|替换|正文|改成/.test(question)) return 'journalEdit';
 if (/套餐/.test(question) && /新增|创建|新建|改名|更名|修改套餐|改成/.test(question)
   && !/共享|使用套餐|餐食|餐别/.test(question)) return 'mealPresetEdit';
 if (mutation.test(question) && /餐食|早餐|午餐|晚餐|晚饭|加餐/.test(question) && /备注/.test(question) && !/食物|重量|用量|克/.test(question)) return 'mealNoteEdit';
 if (!/未续费|没(?:有)?续费|别入账|不入账|尚未|还没|是否/.test(question) && /订阅|续费/.test(question) && /已(?:经)?扣|刚扣|扣款成功|已支付|已(?:经)?续费|刚续费|续费成功|已付款/.test(question)
  && /入账|记录|记一笔|确认/.test(question)) return 'subscriptionPayment';
 if (/物品|物品账本/.test(question) &&
    (mutation.test(question) && /购买|购入|价格|分类|备注|名称|费用|卖出|转卖|回收|保修|退货|保质|到期|开封/.test(question)
     || /登记|补记|加一笔|记录/.test(question) && /额外费用|维修费|卖出|转卖|回收/.test(question))) return 'possessionEdit';
 if (/旅行计划|行程/.test(question) && /顺序|排序|坐标|锁定|解锁|地图位置/.test(question)
   && /改|调整|设为|排序|锁定|解锁/.test(question) && !/确认.{0,10}到访/.test(question)) return 'travelPlanOptions';
 if (/旅行足迹|到访|足迹/.test(question)) {
  if (/有没有|是否|哪些|多少|查一下|查看/.test(question)) return null;
  if (/行程|旅行计划/.test(question)&&/批量|一起|确认.{0,10}到访|关联.{0,10}安排/.test(question)) return 'tripVisitsEdit';
  if (mutation.test(question)||/关联|取消关联/.test(question)) return 'visitEdit';
  if (/补记|记一次|新增|添加|记录/.test(question)) return 'visitAdd';
 }
 if (mutation.test(question) && /称重|体重/.test(question) && !/目标|减到|趋势/.test(question)) return 'weightEdit';
 if (mutation.test(question) && /(?:第[一二三四五六七八九十\d]+组|某一组|组次)/.test(question) && /重量|时长|秒|分钟|次数|次|公斤|千克|磅|kg|lb/i.test(question)) return 'workoutEdit';
 if (/^(?:今天|昨天|前天|刚刚|刚才)?(?:我)?(?:做了|练了|完成了)/.test(question)
   && /[一二两三四五六七八九十\d]+组/.test(question) && /每组\s*\d+\s*(?:秒|分钟|公斤|千克|kg|磅|lb|次)/i.test(question)
   && /平板支撑|卧推|深蹲|硬拉|俯卧撑|引体向上|划船|哑铃|杠铃|训练|卷腹|弯举|静蹲/.test(question)
   && !/计划|建议|应该|能否|多少|合适|查询|总结|分析|消耗|如何|帮我算/.test(question)) return 'workoutAdd';
 if ((/补记|记下|记录|登记/.test(question)||/^(?:今天|昨天)?(?:平板支撑|前平板支撑).{0,8}组.{0,10}秒[。！!]?$/u.test(question)) && /训练|平板支撑|靠墙静蹲|每组.{0,8}秒/.test(question) && /组|次数/.test(question) && !/模板|计划|日志查询/.test(question)) return 'workoutAdd';
 if (mutation.test(question) && /宠物档案/.test(question) && /名称|名字|品种|性别|生日|领养|备注|改名/.test(question)) return 'petProfileEdit';
 if (mutation.test(question) && /驱虫|疫苗|照护|兽医|宠物.{0,25}(?:就诊|复诊)/.test(question) && /日期|日期改|改到|标题|备注|改为|挪/.test(question)) return 'petEventEdit';
 if (mutation.test(question) && /日程|待办/.test(question) && /标题|名称|地点|备注|重复|每周|每月/.test(question) && !/只改这次|只改这一天|仅本次|批量/.test(question)) return 'scheduleEdit';
 return null;
}
