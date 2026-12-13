import { z } from 'zod';
import { financeDate, financeEntryInput, financeExpenseCorrection, type FinanceEntryInput } from './finance';
import { organizerId, scheduleFields, scheduleTiming, type ScheduleInput } from './life-organizer';
import { moduleInfo, type ModuleKind } from './assistant-module-actions';

export const assistantWorkflowFormat = 'assistant-workflow-v1';
const dateRange = { from: financeDate, to: financeDate };
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const workflowLookup = z.discriminatedUnion('tool', [
 z.object({tool:z.literal('records.search'),domain:z.enum(['foods','meals','journal','media','items','training','study','travel','pets','schedule','finance','subscriptions']),
  terms:z.array(z.string().trim().min(1).max(60)).min(1).max(4)}).strict(),
 z.object({ tool: z.literal('schedule.read'), ...dateRange }).strict(),
 z.object({ tool:z.literal('schedule.availability'), ...dateRange, start:clock,end:clock,minutes:z.number().int().min(15).max(480) }).strict(),
 z.object({ tool: z.literal('subscriptions.read'), ...dateRange }).strict(),
 z.object({ tool: z.literal('finance.read'), ...dateRange }).strict(),
 z.object({ tool: z.literal('travel.read') }).strict(),
 z.object({ tool: z.literal('pets.read') }).strict(),
]).refine(value => {
 if (!('from' in value)) return true;
 const days = (Date.parse(value.to)-Date.parse(value.from))/86400000;
 return days >= 0 && days <= (value.tool==='schedule.availability'?6:30)
  && (value.tool!=='schedule.availability'||value.start<value.end);
});
const expense = financeEntryInput.extend({ kind: z.literal('expense') }).strict();
const schedule = scheduleFields.refine(data => !data.done && data.repeat === 'none');
export const workflowAction = z.discriminatedUnion('tool', [
 z.object({tool:z.literal('schedule.delete'),target:z.object({title:z.string().trim().min(1).max(120),date:financeDate,kind:z.enum(['event','task'])}).strict()}).strict(),
 z.object({ tool: z.literal('schedule.create'), data: schedule }).strict(),
 z.object({ tool: z.literal('expense.create'), data: expense }).strict(),
 z.object({ tool: z.literal('schedule.reschedule'), target: z.object({ title:z.string().trim().min(1).max(120), date:financeDate }).strict(),
  timing:scheduleTiming }).strict(),
 z.object({ tool: z.literal('expense.correct'), target: z.object({ name:z.string().trim().min(1).max(100), date:financeDate }).strict(),
  data:financeExpenseCorrection }).strict(),
]);
export const workflowProposal = z.object({
 title: z.string().trim().min(1).max(120),
 lookups: z.array(workflowLookup).max(4),
 actions: z.array(workflowAction).max(6),
 missing: z.array(z.string().trim().min(1).max(180)).max(4),
 useLookupResults:z.literal(true).optional(),
 moduleDraft:z.enum(Object.keys(moduleInfo) as [ModuleKind,...ModuleKind[]]).optional(),
}).strict().refine(value=>!value.useLookupResults||(value.lookups.length>0&&value.actions.length===0&&value.missing.length===0))
 .refine(value=>!value.moduleDraft||(!value.useLookupResults && !value.missing.length && !value.actions.length && !value.lookups.length));
export type WorkflowAction = z.infer<typeof workflowAction>;
export type WorkflowPlan = z.infer<typeof workflowProposal>;
type RecordTarget = { recordId: string; expectedRevision: number; expectedWriteId: string };
export type WorkflowItem = (
 Extract<WorkflowAction,{tool:'schedule.create'|'expense.create'}> |
 ({tool:'schedule.reschedule'; data:ScheduleInput; before:ScheduleInput} & RecordTarget) |
 ({tool:'task.status'; data:ScheduleInput; before:ScheduleInput} & RecordTarget) |
 ({tool:'schedule.delete'; before:ScheduleInput} & RecordTarget) |
 ({tool:'expense.correct'; data:FinanceEntryInput; before:FinanceEntryInput} & RecordTarget)
) & { id: string };
export type WorkflowRecord = {
 id: string; title: string; items: WorkflowItem[]; missing: string[];
 state: 'draft'|'applied'|'undone'|'cancelled'; selected: string[];
 createdAt: number; appliedAt: number | null; closedAt: number | null;
};
export const workflowConfirmation = z.discriminatedUnion('action', [
 z.object({ action: z.literal('apply'), id: organizerId, selected: z.array(organizerId).min(1).max(6)
  .refine(values => new Set(values).size === values.length), expected: z.string().regex(/^[a-f0-9]{64}$/),confirmDelete:organizerId.optional() }).strict(),
 z.object({ action: z.enum(['undo','cancel']), id: organizerId }).strict(),
]);
export const scheduleRemovalRequested=(question:string)=>
 /^(?:请|帮我|麻烦|奥莉[，, ]*)*(?:删除|删掉|移除|把.{1,150}(?:删除|删掉|移除))/.test(question.trim()) &&
 /日程|待办/.test(question) && !/所有|全部|批量|清空|每周|每月|如何|怎么|不要|别删|不删|如果|假如|是否|[?？]|吗[。！!]*$/.test(question);
export const isAssistantWorkflow = (question: string) =>
 scheduleRemovalRequested(question) ||
 /改期|推迟|提前|挪到|挪一天|往后挪|往前挪/.test(question) && /预约|日程|看牙|开会|会议|冲突|撞/.test(question) ||
 /^(?:请)?(?:帮我)?(?:创建|处理|执行)?组合任务\s*[:：]/.test(question.trim()) ||
 /(?:先|帮我|请)?(?:查|找|搜|看看)/.test(question) && /然后|接着|再帮我|再(?:查|找|记|把|安排|添加|创建)/.test(question) &&
 /食物库|日记|书影音|游戏|文娱|物品|旅行|日程|待办|宠物|订阅|收支|记账|训练|餐食/.test(question) ||
 /空闲|空档|有空/.test(question) && /再|然后/.test(question) && /安排|新增|新建|预约/.test(question) ||
 /(?:并且|并|再|然后|同时|顺便|一起|；|;|\n)/.test(question) &&
 /日程|待办|会议|讨论|预约/.test(question) &&
 /记账|记(?:下|录)?一笔|记支出|新增支出|入账|改.*支出|更正.*(?:支出|金额)/.test(question) &&
 /新增|添加|新建|创建|改期|改到|改成|更正|调整|记账|记(?:下|录)?一笔|加入/.test(question);
