import { organizerAssistantAnswer, scheduleAssistantAnswer } from './organizer-assistant';
import { organizerPromptQuestions } from './organizer-assistant-prompts';
import { financeAssistantAnswer } from './finance-assistant';
import { searchAssistantRecords } from './private-assistant-data';
import { financeEntryColumns, readFinanceSubscriptions } from './finance-data';
import { financeEntryInput, financeMoney } from './finance';
import { daysFrom, occursOn, scheduleFields } from './life-organizer';
import { readScheduleEvents } from './life-organizer-data';
import { scheduleTimesOverlap } from './schedule-conflicts';
import { scheduleRemovalRequested, workflowProposal, type WorkflowAction, type WorkflowItem, type WorkflowPlan, type WorkflowRecord } from './assistant-workflow';
import { workflowAvailability, type WorkflowSlot } from './assistant-workflow-availability';
import type { AssistantSource } from './private-assistant';

type StoredWorkflow = Omit<WorkflowPlan,'actions'|'lookups'|'useLookupResults'> & { items: WorkflowItem[] };
type Row = {
 id: string; plan: string; state: WorkflowRecord['state']; selected: string[];
 created_at: number; applied_at: number | null; closed_at: number | null;
};
const columns = 'id,plan,state,selected,created_at,applied_at,closed_at';
const getRow = (db: D1Database, id: string) => db.prepare('SELECT ' + columns + ' FROM assistant_workflows WHERE id=?')
 .bind(id).first<Omit<Row,'selected'> & {selected:string}>();
function normalize(row: Omit<Row,'selected'> & {selected:string}): WorkflowRecord {
 const plan = JSON.parse(row.plan) as StoredWorkflow;
 return { id: row.id, ...plan, state: row.state, selected: JSON.parse(row.selected) as string[],
  createdAt: row.created_at, appliedAt: row.applied_at, closedAt: row.closed_at };
}
export async function getWorkflow(db: D1Database, id: string) {
 const row = await getRow(db, id);
 return row ? normalize(row) : null;
}
export async function listWorkflows(db: D1Database) {
 const rows = await db.prepare('SELECT ' + columns + ' FROM assistant_workflows ORDER BY created_at DESC,id DESC LIMIT 24')
  .all<Omit<Row,'selected'> & {selected:string}>();
 return rows.results.map(normalize);
}

async function resolveItem(db: D1Database, action: WorkflowAction): Promise<WorkflowItem | string> {
 const id = crypto.randomUUID();
 if (action.tool === 'schedule.create' || action.tool === 'expense.create') return { ...action, id };
 if(action.tool==='schedule.delete'){
  const {kind,title,date}=action.target;
  const rows=await db.prepare("SELECT id,revision,write_id,payload FROM schedule_entries WHERE kind=? AND repeats='none' AND local_date=? AND json_extract(payload,'$.title')=? LIMIT 2")
   .bind(kind,date,title).all<{id:string;revision:number;write_id:string;payload:string}>();
  if(rows.results.length!==1)return '请核对「'+title+'」的日期和完整名称。删除需要唯一对应到一条不重复的日程或待办。';
  const row=rows.results[0];
  return {id,tool:action.tool,recordId:row.id,expectedRevision:row.revision,expectedWriteId:row.write_id,before:scheduleFields.parse(JSON.parse(row.payload))};
 }
 if (action.tool === 'schedule.reschedule') {
  const {title,date}=action.target;
  const rows=await db.prepare(`SELECT id,revision,payload,write_id FROM schedule_entries
   WHERE kind='event' AND repeats='none' AND local_date=? AND json_extract(payload,'$.title')=? LIMIT 2`)
   .bind(date,title).all<{id:string;revision:number;payload:string;write_id:string}>();
  if (rows.results.length!==1) return '请核对要改期的日程「'+title+'」的标题和原日期。';
  const row=rows.results[0], before=scheduleFields.parse(JSON.parse(row.payload));
  const data=scheduleFields.safeParse({...before,...action.timing});
  if (!data.success) return '请核对「'+title+'」的新时间。';
  return {id,tool:action.tool,recordId:row.id,expectedRevision:row.revision,expectedWriteId:row.write_id,before,data:data.data};
 }
 const {name,date}=action.target;
 const rows=await db.prepare(`SELECT ${financeEntryColumns},write_id FROM finance_entries
  WHERE kind='expense' AND subscription_id IS NULL AND name=? AND entry_date=? LIMIT 2`)
  .bind(name,date).all<{id:string;revision:number;write_id:string}>();
 if (rows.results.length!==1) return '请核对要更正的支出「'+name+'」的名称和入账日期。';
 const row=rows.results[0], before=financeEntryInput.parse(row);
 return {id,tool:action.tool,recordId:row.id,expectedRevision:row.revision,expectedWriteId:row.write_id,before,data:{...before,...action.data}};
}

export async function materializeWorkflow(db: D1Database, raw: unknown, available?: WorkflowSlot[], question='') {
 if (typeof raw !== 'string') throw Error('工作流输出无效。');
 const plan = workflowProposal.parse(JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')));
 if(plan.moduleDraft)return {answer:plan.title,sources:[],moduleKind:plan.moduleDraft};
 const removal=plan.actions.find(action=>action.tool==='schedule.delete');
 if(removal && (!scheduleRemovalRequested(question) || plan.actions.length!==1 || !question.includes(removal.target.title))) {
  return {answer:'请单独告诉我要删除的那条日程或待办的完整标题和日期，再核对删除预览。',sources:[]};
 }
 const results = await Promise.all(plan.lookups.map(async lookup => {
  if(lookup.tool==='records.search') return searchAssistantRecords(db,lookup.domain,lookup.terms);
  if (lookup.tool === 'travel.read' || lookup.tool === 'pets.read') {
   const key = lookup.tool === 'travel.read' ? 'travel' : 'pets';
   const result = await organizerAssistantAnswer(db,{id:crypto.randomUUID(), question:organizerPromptQuestions[key], timeZone:'UTC',history:[]});
   if (!result) throw Error('该模块暂不可用。');
   return {answer:result.sources[0].name+'\n'+result.answer,source:result.sources[0]};
  }
  const {tool,from,to}=lookup;
  if (tool === 'schedule.availability') {
   const slots=await workflowAvailability(db,lookup);
   return {slots,answer:'空闲时段\n'+(slots.length?slots.map(slot=>slot.date+' '+slot.start+'–'+slot.end).join('\n'):'所查时段没有符合要求的空闲时间。'),
    source:{name:'日程空闲时段',href:'/space?section=schedule',detail:from+' 至 '+to}};
  }
  if (tool === 'finance.read') {
   const result=await financeAssistantAnswer(db,{id:crypto.randomUUID(),question:from+' 至 '+to+' 的收支如何？',timeZone:'UTC',history:[]},'ledger');
   return {answer:'记账收支\n'+result.answer, source:result.sources[0]};
  }
  if (tool === 'schedule.read') {
   const result = await scheduleAssistantAnswer(db, daysFrom(from, (Date.parse(to)-Date.parse(from))/86400000 + 1), 5);
   return { answer: '日程与待办 · ' + from + ' 至 ' + to + '\n' + result.answer, source: result.sources[0] };
  }
  const due = (await readFinanceSubscriptions(db)).filter(row => row.state === 'active' && row.dueDate >= from && row.dueDate <= to);
  return {
   answer: '订阅续费 · ' + from + ' 至 ' + to + '\n' + (due.length
    ? due.slice(0,5).map(row => row.dueDate + ' · ' + row.name + ' · ' + financeMoney(row.amount,row.currency)).join('\n') + (due.length > 5 ? '\n还有 ' + (due.length - 5) + ' 项。' : '')
    : '此范围内没有计划续费。'),
   source: { name: '订阅', href: '/space?section=subscriptions', detail: from + ' 至 ' + to },
  };
 }));
 const answer = [plan.title, ...results.map(result => result.answer)].join('\n\n').slice(0, 2500);
 const sources = [...new Map(results.map(result => [result.source.href, result.source])).values()] as AssistantSource[];
 if (plan.useLookupResults) {
  const foundSlots=results.flatMap(result=>'slots' in result && result.slots ? result.slots : []);
  const checksAvailability=plan.lookups.some(lookup=>lookup.tool==='schedule.availability');
  return {answer,sources,replan:{queries:plan.lookups.map(lookup=>JSON.stringify(lookup)),facts:results.map(result=>result.answer),...(checksAvailability?{available:foundSlots}:{})}};
 }
 const proposedDates=plan.actions.flatMap(action=>action.tool==='schedule.create'&&action.data.kind==='event'?[action.data]:[]);
 const invalidSlot=(available===undefined&&proposedDates.length>0&&plan.lookups.some(lookup=>lookup.tool==='schedule.availability')) || available!==undefined&&proposedDates.some(data=>
  !available.some(slot=>slot.date===data.date&&slot.start===data.start&&slot.end===data.end));
 if (invalidSlot) return {answer:'没有找到能与日程查询结果对应的时间，请换一个日期或时段后再试。',sources};
 const resolved = plan.missing.length ? [] : await Promise.all(plan.actions.map(action=>resolveItem(db,action)));
 const missing = [...plan.missing, ...resolved.filter((item):item is string=>typeof item==='string')];
 const items = resolved.filter((item):item is WorkflowItem=>typeof item!=='string');
 const targets=items.flatMap(item=>'recordId' in item?[item.recordId]:[]);
 if (new Set(targets).size!==targets.length) missing.push('同一条记录需要合并成一次修改，请明确最终结果。');
 const canApply = items.length > 0 && missing.length === 0;
 return { answer: [answer, ...missing].join('\n\n').slice(0,2500), sources,
  needsDetails:missing.length>0,
  workflow: canApply ? { title: plan.title, items, missing: [] } satisfies StoredWorkflow : undefined };
}

const scheduleSnapshot = `SELECT json_group_array(json_array(id,revision,write_id)) AS snapshot FROM (
 SELECT id,revision,write_id FROM schedule_entries WHERE kind='event'
 AND (local_date BETWEEN ? AND ? OR (repeats!='none' AND local_date<?)) ORDER BY id
)`;

export async function inspectWorkflow(db: D1Database, record: WorkflowRecord) {
 const events = record.items.flatMap(item => (item.tool === 'schedule.create' || item.tool === 'schedule.reschedule') && item.data.kind === 'event'
  ? [{ ...item.data, id: item.id, target: 'recordId' in item ? item.recordId : undefined }] : []);
 const dates = [...new Set(events.map(event => event.date))].sort();
 const from=dates[0], to=dates.at(-1);
 const snapshot=from&&to ? await db.prepare(scheduleSnapshot).bind(from,to,from).first<string>('snapshot') : null;
 const calendar = from&&to ? await readScheduleEvents(db,from,to) : [];
 const conflicts: Record<string,string[]> = {};
 const versions = events.map(event => {
  const existing = calendar.filter(row => row.id !== event.target && occursOn(row, event.date) && scheduleTimesOverlap(row,event)).sort((a,b)=>a.id.localeCompare(b.id));
  const another = events.filter(row => row.id !== event.id && row.date === event.date && scheduleTimesOverlap(row,event));
  conflicts[event.id] = [...existing, ...another].slice(0, 6).map(row => row.title);
  return existing.map(row => [row.id,row.revision]);
 });
 const data = new TextEncoder().encode(JSON.stringify([record.id,snapshot,versions]));
 const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
 return { conflicts, signature: [...digest].map(byte => byte.toString(16).padStart(2,'0')).join(''),
  calendar: from&&to ? {from,to,snapshot} : undefined };
}

const guard = "EXISTS (SELECT 1 FROM assistant_workflows WHERE id=? AND execution=?)";

const storage = {
 'schedule.delete':'schedule_entries',
 'task.status':'schedule_entries','schedule.create':'schedule_entries','schedule.reschedule':'schedule_entries',
 'expense.create':'finance_entries','expense.correct':'finance_entries',
} as const;
const targetId=(item:WorkflowItem)=>'recordId' in item?item.recordId:item.id;
const appliedRevision=(item:WorkflowItem)=>'expectedRevision' in item?item.expectedRevision+1:0;
function writeItem(db: D1Database, item: WorkflowItem, task: string, attempt: string) {
 if(item.tool==='schedule.delete') return db.prepare('DELETE FROM schedule_entries WHERE id=? AND revision=? AND write_id=? AND '+guard)
  .bind(item.recordId,item.expectedRevision,item.expectedWriteId,task,attempt);
 if (item.tool === 'schedule.reschedule' || item.tool==='task.status') return db.prepare(
  'UPDATE schedule_entries SET local_date=?,payload=?,write_id=?,revision=revision+1 WHERE id=? AND revision=? AND '+guard,
 ).bind(item.data.date,JSON.stringify(item.data),task,item.recordId,item.expectedRevision,task,attempt);
 if (item.tool === 'expense.correct') return db.prepare(
  'UPDATE finance_entries SET amount=?,currency=?,write_id=?,revision=revision+1 WHERE id=? AND revision=? AND '+guard,
 ).bind(item.data.amount,item.data.currency,task,item.recordId,item.expectedRevision,task,attempt);
 if (item.tool === 'schedule.create') return db.prepare(
  'INSERT INTO schedule_entries(id,local_date,kind,repeats,payload,write_id) SELECT ?,?,?,?,?,? WHERE '+guard,
 ).bind(item.id,item.data.date,item.data.kind,item.data.repeat,JSON.stringify(item.data),task,task,attempt);
 if (item.tool === 'expense.create') return db.prepare(
  'INSERT INTO finance_entries(id,name,amount,currency,category,account,note,kind,entry_date,write_id) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+guard,
 ).bind(item.id,item.data.name,item.data.amount,item.data.currency,item.data.category,item.data.account,item.data.note,item.data.kind,item.data.date,task,task,attempt);
 throw Error('未知助手工具。');
}

export async function applyWorkflow(db: D1Database, record: WorkflowRecord, selected: string[], expected: string) {
 const ids = selected.slice().sort();
 if (record.state === 'applied') return JSON.stringify(ids) === JSON.stringify(record.selected) ? record : null;
 if (record.state !== 'draft' || !ids.length) return null;
 const items = record.items.filter(item => ids.includes(item.id));
 const review=await inspectWorkflow(db,record);
 if (items.length !== ids.length || review.signature !== expected) return null;
 const attempt = crypto.randomUUID();
 const changes=items.filter(item=>'recordId' in item);
 const eligibility=changes.map(item=>'EXISTS (SELECT 1 FROM '+storage[item.tool]+' WHERE id=? AND revision=? AND write_id=?)');
 const calendar=review.calendar;
 await db.batch([
  db.prepare("UPDATE assistant_workflows SET state='applying',selected=?,execution=? WHERE id=? AND state='draft'"
    + (eligibility.length?' AND '+eligibility.join(' AND '):'')
   + (calendar?' AND ('+scheduleSnapshot+')=?':''))
   .bind(JSON.stringify(ids),attempt,record.id,...changes.flatMap(item=>[item.recordId,item.expectedRevision,item.expectedWriteId]),
    ...(calendar?[calendar.from,calendar.to,calendar.from,calendar.snapshot]:[])),
  ...items.map(item => writeItem(db,item,record.id,attempt)),
  db.prepare("UPDATE assistant_workflows SET state='applied',applied_at=?,execution=NULL WHERE id=? AND execution=?")
   .bind(Date.now(),record.id,attempt),
 ]);
 const current = await getWorkflow(db,record.id);
 return current?.state === 'applied' && JSON.stringify(ids) === JSON.stringify(current.selected) ? current : null;
}

function revertItem(db:D1Database,item:WorkflowItem,task:string,attempt:string){
 if(item.tool==='schedule.delete'){
  const row=item.before;
  return db.prepare('INSERT INTO schedule_entries(id,local_date,kind,repeats,payload,revision,write_id) SELECT ?,?,?,?,?,?,? WHERE '+guard)
   .bind(item.recordId,row.date,row.kind,row.repeat,JSON.stringify(row),item.expectedRevision+2,attempt,task,attempt);
 }
 const current=' WHERE id=? AND write_id=? AND revision=? AND '+guard;
 const values=[targetId(item),task,appliedRevision(item),task,attempt] as const;
 if (item.tool==='schedule.reschedule' || item.tool==='task.status') return db.prepare('UPDATE schedule_entries SET local_date=?,payload=?,write_id=?,revision=revision+1'+current)
  .bind(item.before.date,JSON.stringify(item.before),attempt,...values);
 if (item.tool==='expense.correct') return db.prepare('UPDATE finance_entries SET amount=?,currency=?,write_id=?,revision=revision+1'+current)
  .bind(item.before.amount,item.before.currency,attempt,...values);
 return db.prepare('DELETE FROM '+storage[item.tool]+current).bind(...values);
}

export async function undoWorkflow(db: D1Database, record: WorkflowRecord) {
 if (record.state === 'undone') return record;
 if (record.state !== 'applied') return null;
 const items = record.items.filter(item => record.selected.includes(item.id));
 const attempt = crypto.randomUUID();
 if (!items.length) return null;
 const untouched = items.map(item => item.tool==='schedule.delete'?'NOT EXISTS (SELECT 1 FROM schedule_entries WHERE id=?)':"EXISTS (SELECT 1 FROM "+storage[item.tool]+" WHERE id=? AND write_id=? AND revision=?)");
 await db.batch([
  db.prepare("UPDATE assistant_workflows SET state='undoing',execution=? WHERE id=? AND state='applied' AND "+untouched.join(' AND '))
   .bind(attempt,record.id,...items.flatMap(item => item.tool==='schedule.delete'?[item.recordId]:[targetId(item),record.id,appliedRevision(item)])),
  ...items.map(item=>revertItem(db,item,record.id,attempt)),
  db.prepare("UPDATE assistant_workflows SET state='undone',closed_at=?,execution=NULL WHERE id=? AND execution=?")
   .bind(Date.now(),record.id,attempt),
 ]);
 const current = await getWorkflow(db,record.id);
 return current?.state === 'undone' ? current : null;
}

export async function cancelWorkflow(db: D1Database, id: string) {
 await db.prepare("UPDATE assistant_workflows SET state='cancelled',closed_at=? WHERE id=? AND state='draft'").bind(Date.now(),id).run();
 const current = await getWorkflow(db,id);
 return current?.state === 'cancelled' ? current : null;
}
