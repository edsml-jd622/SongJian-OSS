import { trainingId } from './training-id.ts';
import { z } from 'zod';

export const trainingDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(v + 'T00:00:00Z'); return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v; });
const text = z.string().trim().min(1).max(100);
const amount = z.number().finite().min(0).max(10000);
export const actionSchema = z.object({
 name: text, type: z.enum(['strength', 'running', 'stairs']), muscle: z.string().max(60), equipment: z.string().max(100),
 measure: z.enum(['weight', 'assisted', 'bodyweight', 'duration']), loadLabel: z.enum(['单只重量', '含杆总重', '面板标示值', '辅助重量', '自重']),
 bodyPart: z.enum(['胸部','背部','肩部','二头','三头','腿部','臀部','小腿','腹部','前臂','颈部','核心稳定','有氧','热身','拉伸','其他']).optional(),
 equipmentType: z.enum(['杠铃','哑铃','壶铃','绳索','固定器械','史密斯机','弹力带','自重','其他']).optional(),
 illustration: z.string().max(100).regex(/^[a-z0-9-]*$/).optional(),
 notes: z.string().max(2000), rest: z.number().int().min(0).max(1800),
}).strict().refine(v => v.type === 'strength' || v.measure === 'duration', '跑步与爬楼按时长记录');
export const growthSchema = z.object({ enabled: z.boolean(), min: z.number().int().min(1).max(100), max: z.number().int().min(1).max(100), increment: z.number().finite().positive().max(100), confirmations: z.number().int().min(1).max(5) }).strict().refine(v => v.min <= v.max, '次数上限不能小于下限');
export const setSchema = z.object({ id: z.string().uuid(), weight: amount.nullable(), reps: z.number().int().min(0).max(1000).nullable(), seconds: z.number().int().min(0).max(86400).nullable(), distance: amount.nullable(), timerStartedAt: z.number().finite().nonnegative().nullable().optional(), warmup: z.boolean(), done: z.boolean(), excludeGrowth: z.boolean() }).strict();
export const exerciseSchema = z.object({ id: z.string().uuid(), actionId: z.string().min(1).max(100), action: actionSchema, sets: z.array(setSchema).min(1).max(30), rest: z.number().int().min(0).max(1800), notes: z.string().max(1000), growth: growthSchema, growthKey: z.string().max(4000).optional(), targetReason:z.string().max(300).optional() }).strict();
export const templateSchema = z.object({ name: text, exercises: z.array(exerciseSchema).max(40) }).strict();
export const scheduleSchema = z.object({ effectiveFrom: trainingDate, days: z.array(z.string().max(100).nullable()).length(7), templates: z.record(z.string(), templateSchema) }).strict();
export const sessionSchema = z.object({
 name: text, date: trainingDate, timezone: z.string().min(1).max(80), startedAt: z.string().datetime(), endedAt: z.string().datetime().nullable(), state: z.enum(['active', 'completed', 'discarded']), templateId: z.string().max(100).nullable(), exercises: z.array(exerciseSchema).max(40), notes: z.string().max(5000), restUntil: z.number().finite().nonnegative().nullable(),
}).strict().superRefine((v, ctx) => {
 if ((v.state !== 'active') !== (v.endedAt !== null) || (v.endedAt && Date.parse(v.endedAt) < Date.parse(v.startedAt))) ctx.addIssue({ code: 'custom', message: '训练起止时间无效' });
 try { new Intl.DateTimeFormat('en', { timeZone: v.timezone }); } catch { ctx.addIssue({ code: 'custom', message: '时区无效' }); }
 if (new Set(v.exercises.map(e => e.id)).size !== v.exercises.length || v.exercises.some(e => new Set(e.sets.map(s => s.id)).size !== e.sets.length)) ctx.addIssue({ code: 'custom', message: '动作或组标识重复' });
});
export const trainingValueSchema = z.discriminatedUnion('kind', [
 z.object({ kind: z.literal('action'), value: actionSchema }).strict(),
 z.object({ kind: z.literal('template'), value: templateSchema }).strict(),
 z.object({ kind: z.literal('schedule'), value: scheduleSchema }).strict(),
 z.object({ kind: z.literal('session'), value: sessionSchema }).strict(),
]);
export type Action = z.infer<typeof actionSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Template = z.infer<typeof templateSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type TrainingValue = z.infer<typeof trainingValueSchema>;
export type TrainingDoc = TrainingValue & { id: string; revision: number; mutation: string };
export const builtInTrainingActions: {id:string;action:Action}[] = [{id:'builtin-seated-dip',action:{name:'坐姿臂屈伸（器械）',type:'strength',muscle:'肱三头肌',equipment:'坐姿臂屈伸机',bodyPart:'三头',equipmentType:'固定器械',measure:'weight',loadLabel:'面板标示值',illustration:'model-seated-dip',notes:'Seated Dip；记录器械面板标示重量。与其他三头训练独立记录。',rest:90}}];
export function availableTrainingActions(docs: TrainingDoc[]): {id:string;action:Action}[] {
 const actions=docs.filter(d=>d.kind==='action').map(d=>({id:d.id,action:d.value as Action}));
 return [...actions,...builtInTrainingActions.filter(b=>!actions.some(a=>a.id===b.id||a.action.illustration===b.action.illustration||a.action.name===b.action.name)).map(b=>structuredClone(b))];
}
export const defaultGrowth = () => ({ enabled: false, min: 8, max: 12, increment: 2.5, confirmations: 2 });
export const newSet = () => ({ id: trainingId(), weight: null as number | null, reps: null as number | null, seconds: null as number | null, distance: null as number | null, warmup: false, done: false, excludeGrowth: false });
export function newExercise(id: string, action: Action): Exercise {
 return { id: trainingId(), actionId: id, action: structuredClone(action), sets: [newSet()], rest: action.rest, notes: '', growth: defaultGrowth() };
}
export function elapsedSeconds(s: Session, now = Date.now()) { return Math.max(0, Math.floor(((s.endedAt ? Date.parse(s.endedAt) : now) - Date.parse(s.startedAt)) / 1000)); }
export function volume(s: Session) { return s.exercises.reduce((n, e) => n + (e.action.measure !== 'weight' ? 0 : e.sets.filter(x => x.done).reduce((m, x) => m + (x.weight ?? 0) * (x.reps ?? 0), 0)), 0); }
export function growthSuggestion(exercise: Exercise, history: Session[]) {
 const rule = exercise.growth;
 if (!rule.enabled || !['weight', 'assisted'].includes(exercise.action.measure)) return null;
 const formal = exercise.sets.filter(s => !s.warmup);
 if (!formal.length || formal.some(s => s.weight === null || s.weight !== formal[0].weight)) return null;
 const key = growthKey(exercise);
 const prior = history.filter(s => s.state === 'completed' && s.exercises.some(e => e.growthKey === key)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
 const latest = prior[0]?.exercises.find(e => e.growthKey === key)?.sets.filter(s => !s.warmup);
 if (latest && (latest.length !== formal.length || latest.some(s => s.weight === null || s.weight !== latest[0].weight))) return null;
 const weight = latest?.[0].weight ?? formal[0].weight!;
 let streak = 0;
 for (const session of prior) {
  const matches = session.exercises.filter(e => e.growthKey === key);
  if (matches.length !== 1) break;
  const sets = matches[0].sets.filter(s => !s.warmup);
  if (sets.length !== formal.length || sets.some(s => !s.done || s.excludeGrowth || s.weight !== weight || (s.reps ?? 0) < rule.max)) break;
  if (++streak >= rule.confirmations) break;
 }
 const progress = streak >= rule.confirmations;
 return { weight: progress ? Math.max(0, Math.round((weight + (exercise.action.measure === 'assisted' ? -rule.increment : rule.increment)) * 1000) / 1000) : weight, reps: progress ? rule.min : null, streak, progress };
}
export function growthKey(e: Exercise) { return JSON.stringify([e.id, e.actionId, e.action.measure, e.growth, e.sets.filter(s => !s.warmup).map(s => [s.weight,s.reps])]); }
export function instantiateTemplate(template: Template, history: Session[]): Exercise[] {
 return template.exercises.map(e => {
  const suggestion = growthSuggestion(e, history);
  return { ...structuredClone(e), id: trainingId(), growthKey: growthKey(e), targetReason:suggestion ? (suggestion.progress?`连续 ${e.growth.confirmations} 次正式组全部达标，本次${e.action.measure==='assisted'?'减少辅助':'增加'}重量至 ${suggestion.weight} kg，次数重置为 ${e.growth.min}`:`连续达标 ${suggestion.streak}/${e.growth.confirmations} 次，保持 ${suggestion.weight} kg，目标 ${e.growth.min}–${e.growth.max} 次`) : undefined, sets: e.sets.map(s => ({ ...s, id: trainingId(), done: false, excludeGrowth: false, timerStartedAt: null, ...(!s.warmup && suggestion ? { weight: suggestion.weight, ...(suggestion.reps === null ? {} : { reps: suggestion.reps }) } : {}) })) };
 });
}
export function planForDate(docs: TrainingDoc[], date: string): { id: string; template: Template } | null {
 const schedules = docs.filter((d): d is TrainingDoc & { kind: 'schedule'; value: Schedule } => d.kind === 'schedule' && d.value.effectiveFrom <= date).sort((a, b) => b.value.effectiveFrom.localeCompare(a.value.effectiveFrom));
 const schedule = schedules[0]?.value;
 if (!schedule) return null;
 const id = schedule.days[(new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7];
 return id && schedule.templates[id] ? { id, template: schedule.templates[id] } : null;
}
export function initialTrainingDocs(date: string): TrainingDoc[] {
 const definitions: [string, string, Action['measure'], Action['loadLabel']][] = [
  ['辅助引体向上', '背部', 'assisted', '辅助重量'], ['坐姿划船', '背部', 'weight', '面板标示值'], ['器械划船', '背部', 'weight', '面板标示值'], ['反向蝴蝶机', '肩后束', 'weight', '面板标示值'], ['器械二头弯举', '手臂', 'weight', '面板标示值'], ['器械三头下压', '手臂', 'weight', '面板标示值'], ['窄距高位下拉', '背部', 'weight', '面板标示值'], ['哈克深蹲', '腿部', 'weight', '面板标示值'], ['腿屈伸', '腿前侧', 'weight', '面板标示值'], ['腿弯举', '腿后侧', 'weight', '面板标示值'], ['髋内收（夹腿）', '腿部', 'weight', '面板标示值'], ['悬垂举腿', '腹部', 'bodyweight', '自重'], ['哑铃卧推', '胸部', 'weight', '单只重量'], ['杠铃卧推', '胸部', 'weight', '含杆总重'],
 ];
 const actions: TrainingDoc[] = definitions.map(([name, muscle, measure, loadLabel], i) => ({ id: `starter-action-${i}`, revision: 0, mutation: '', kind: 'action', value: { name, muscle, measure, loadLabel, type: 'strength', equipment: '', notes: '', rest: 90 } }));
 for (const type of ['running', 'stairs'] as const) actions.push({ id: `starter-${type}`, revision: 0, mutation: '', kind: 'action', value: { name: type === 'running' ? '跑步' : '爬楼', type, muscle: '', equipment: '', measure: 'duration', loadLabel: '自重', notes: '', rest: 0 } });
 for(const builtIn of builtInTrainingActions)actions.push({id:builtIn.id,revision:0,mutation:'',kind:'action',value:structuredClone(builtIn.action)});
 const make = (id: string, name: string, indices: number[]): TrainingDoc => ({ id, revision: 0, mutation: '', kind: 'template', value: { name, exercises: indices.map(i => newExercise(actions[i].id, actions[i].value as Action)) } });
 const upper = make('starter-upper', '上半身', [0, 1, 3, 4, 5, 6]), lower = make('starter-lower', '下半身', [7, 8, 9, 10, 11]);
 const stairs = make('starter-cardio', '爬楼 30 分钟', [15]);
 (stairs.value as Template).exercises[0].sets[0].seconds = 1800;
 const templates = [upper, lower, stairs];
 return [...actions, ...templates, { id: `schedule-${date}`, revision: 0, mutation: '', kind: 'schedule', value: { effectiveFrom: date, days: [upper.id, stairs.id, lower.id, upper.id, stairs.id, null, lower.id], templates: structuredClone(Object.fromEntries(templates.map(t => [t.id, t.value as Template]))) } }];
}
