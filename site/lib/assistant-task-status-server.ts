import { moduleActionIntent } from './assistant-module-actions';
import { occursOn,taskChecked,changeTaskDay,scheduleFields } from './life-organizer';
import { taskStatusRequest, taskChoiceLead, taskChoiceText, taskReference, taskListRequest, taskListLead, listedTaskAction } from './assistant-task-status';
import { deviceToday, shiftMealDate } from './meal-diary';
import { foodRevision } from './meal-composition';
import { assistantJson, cleanAssistantJobs, existingAssistantJob } from './private-assistant-queue';
import type { AssistantQuestion } from './private-assistant';
import type { WorkflowItem } from './assistant-workflow';

type Candidate={id:string;revision:number;write_id:string;payload:string};
type Choice={id:string;revision:number;writeId:string;title:string;date:string;note:string};
type DateFilter={date:string}|{weekday:number};
type TaskList={label:string;filter:DateFilter;more:boolean};
type Pending={done:boolean;choices:Choice[];list?:TaskList};
function prompt(pending:Pending, reason:string) {
 const heading=pending.list?taskListLead+' · '+pending.list.label+' · '+(pending.done?'未完成':'已完成')+reason+(pending.list.more?'（还有下一页）':''):taskChoiceLead+reason+'。可以回复名称、日期或序号。';
 return heading+'\n'+pending.choices.map((row,i)=>(i+1)+'．「'+row.title+'」 · '+(row.date||'未设日期')+(row.note?' · '+row.note:'')).join('\n');
}
function taskDateFilter(reference:string|undefined,today:string):{date:string}|{weekday:number}|undefined {
 if(!reference)return;
 if(reference==='未设日期'||reference==='没设日期')return {date:''};
 const offset:Record<string,number>={昨天:-1,今天:0,明天:1,后天:2};
 if(Object.hasOwn(offset,reference))return {date:shiftMealDate(today,offset[reference])};
 if(/周|星期/.test(reference)){
  const weekday='日一二三四五六'.indexOf(reference.slice(-1).replace('天','日'));
  if(/^(本周|这周|下周)/.test(reference)){
   const mondayOffset=(new Date(today+'T00:00:00Z').getUTCDay()+6)%7;
   return {date:shiftMealDate(today,(weekday+6)%7-mondayOffset+(reference.startsWith('下周')?7:0))};
  }
  return {weekday};
 }
 return {date:reference};
}
async function matchingTasks(db:D1Database,done:boolean,title:string,filter:DateFilter|undefined,after?:Choice) {
 const condition=!filter?'':('date' in filter?' AND local_date=?':" AND strftime('%w',local_date)=?");
 const params=filter?['date' in filter?filter.date:String(filter.weekday)]:[];
 const cursor=after?' AND (local_date,id)>(?,?)':'';
 return (await db.prepare("SELECT id,revision,write_id,payload FROM schedule_entries WHERE kind='task' AND repeats='none' AND json_extract(payload,'$.done')=? AND instr(lower(json_extract(payload,'$.title')),lower(?))>0"+condition+cursor+" ORDER BY local_date,id LIMIT 6")
  .bind(Number(!done),title,...params,...(after?[after.date,after.id]:[])).all<Candidate>()).results;
}
function taskChoice(item:Candidate):Choice{
 const data=scheduleFields.parse(JSON.parse(item.payload));
 return {id:item.id,revision:item.revision,writeId:item.write_id,title:data.title,date:data.date,note:data.note.slice(0,60)};
}
export async function taskStatusAnswer(db:D1Database,input:AssistantQuestion){
 if(input.expenseEdit||input.scheduleEdit||input.travel||input.travelRead||input.travelCreate||input.moduleFollowup||input.mealFollowup)return null;
 const intent=taskStatusRequest(input.question);
 const list=taskListRequest(input.question);
 if(!intent&&!list&&!input.workflowFollowup)return null;
 let pending:Pending|null=null;
 if(input.workflowFollowup){
  const source=await db.prepare("SELECT json_extract(sources,'$.taskChoices') AS pending FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>?").bind(input.workflowFollowup,Date.now()).first<{pending:string|null}>();
  if(!source?.pending)return null;
  pending=JSON.parse(source.pending);
 }
 const hash=await foodRevision(JSON.stringify(input));
 const existing=await existingAssistantJob(db,input.id,hash);
 if(existing)return existing;
 await cleanAssistantJobs(db);
 let choices:Pending|undefined;
 let reason='';
 let row:Candidate|undefined;
 let occurrence='';
 const done=pending?.done??intent?.done??!list?.completed;
 let answer='';
 const nextPage=pending?.list && /^(?:下一页|再看一页)[。！!]*$/.test(input.question.trim());
 const action=pending?.list?listedTaskAction(input.question):null;
 if((list && !pending) || nextPage){
  const page=pending?.list??{label:list!.date,filter:taskDateFilter(list!.date,deviceToday(new Date(),input.timeZone))!,more:false};
  const rows=await matchingTasks(db,done,'',page.filter,nextPage?pending?.choices.at(-1):undefined);
  if(rows.length)choices={done,choices:rows.slice(0,5).map(taskChoice),list:{...page,more:rows.length>5}};
  else if(pending){choices={...pending,list:{...page,more:false}};reason='，已经是最后一页';}
  else answer=page.label+'没有'+(done?'未完成':'已完成')+'的待办。';
 }else if(pending?.list && (!action || action.done!==done)){
  choices=pending;
  reason=action?'，这些待办已经是你要求的状态':'，如需更新，请说明要完成或重新打开哪一条';
 }else if(pending){
  const q=taskChoiceText(action?.selection??input.question);
  const index=pending.choices.length===2 && q==='前者'?'1':pending.choices.length===2 && q==='后者'?'2':/^第?([1-5一二三四五])(?:个|项|条)?$/.exec(q)?.[1];
  const exact=pending.choices.filter(choice=>choice.title===q);
  const ref=taskReference(q);
  const filter=taskDateFilter(ref.date,deviceToday(new Date(),input.timeZone));
  const matches=exact.length?exact:pending.choices.filter(choice=>(ref.term||ref.date)
   && (!filter || ('date' in filter?choice.date===filter.date:new Date(choice.date+'T00:00:00Z').getUTCDay()===filter.weekday)) && choice.title.includes(ref.term));
  const pick=index?pending.choices[(Number(index)||'一二三四五'.indexOf(index)+1)-1]:matches.length===1?matches[0]:undefined;
  if(/^(取消|算了)$/.test(q))answer='已取消本次待办更新。';
  else if(!pick){
   choices={done,choices:(!index && matches.length)?matches:pending.choices};
   reason=(!index && matches.length)?'，还有多个匹配项':'，刚才的描述没有匹配到列表中的待办';
  }
  else {
   row=await db.prepare("SELECT id,revision,write_id,payload FROM schedule_entries WHERE id=? AND kind='task' AND repeats='none' AND revision=? AND write_id=? AND json_extract(payload,'$.done')=?").bind(pick.id,pick.revision,pick.writeId,Number(!done)).first<Candidate>()??undefined;
   if(!row)answer='所选待办已经发生变化，请重新查询。';
  }
 }else{
  const filter=taskDateFilter(intent!.date,deviceToday(new Date(),input.timeZone));
  const rows=await matchingTasks(db,done,intent!.title,filter);
  if(intent!.title&&(!filter||'date' in filter)){
   const day=filter&&'date' in filter?filter.date:deviceToday(new Date(),input.timeZone);
   const series=await db.prepare("SELECT id,revision,write_id,payload FROM schedule_entries WHERE kind='task' AND repeats!='none' AND local_date<=? AND lower(json_extract(payload,'$.title'))=lower(?)").bind(day,intent!.title).all<Candidate>();
   const matching=series.results.filter(candidate=>{
    const entry={...scheduleFields.parse(JSON.parse(candidate.payload)),id:candidate.id,revision:candidate.revision};
    return occursOn(entry,day)&&taskChecked(entry,day)!==done;
   });
   if(matching.length){
    if(matching.length>1||rows.length)return assistantJson({state:'done',answer:'有同名重复待办，请在日程中选择当天的具体条目。',sources:[]});
    occurrence=day;rows.push(matching[0]);
   }
  }
  if(!rows.length && !filter && done && moduleActionIntent(input.question)==='taskDone')return null;
  const criteria=(intent!.date??'')+(intent!.title?'标题含「'+intent!.title+'」':'');
  if(!rows.length)answer='没有找到'+criteria+'的'+(done?'未完成':'已完成')+'待办。';
  else if(rows.length>5)answer='有多条'+criteria+'的待办，请用更完整的标题再试。';
  else if(rows.length===1)row=rows[0];
  else choices={done,choices:rows.map(taskChoice)};
 }
 let item:WorkflowItem|undefined;
 if(row){
  const before=scheduleFields.parse(JSON.parse(row.payload));
  // Existing exact-title completion uses the established module draft and receipt.
  if(!occurrence && !pending && !intent?.date && done && before.title===intent?.title && moduleActionIntent(input.question)==='taskDone')return null;
  item={id:crypto.randomUUID(),tool:'task.status',recordId:row.id,expectedRevision:row.revision,expectedWriteId:row.write_id,before,data:{...before,...(occurrence?changeTaskDay({...before,id:row.id,revision:row.revision},occurrence,done):{done})}};
  answer='请核对'+occurrence+'「'+before.title+'」，确认后'+(done?'标为已完成。':'重新打开这条待办。');
 }
 if(choices)answer=prompt(choices,reason);
 const now=Date.now();
 const statements=[db.prepare("INSERT INTO private_assistant_jobs(id,request_hash,state,result,sources,created_at,expires_at) VALUES(?,?,'done',?,?,?,?) ON CONFLICT(id) DO NOTHING")
  .bind(input.id,hash,answer,JSON.stringify({format:'workflow',links:(list||pending?.list)?[{name:'日程',href:'/space?section=schedule',detail:'待办清单'}]:[],taskChoices:choices,draftItemId:item?.id}),now,now+20*60000)];
 if(item)statements.push(db.prepare("INSERT INTO assistant_workflows(id,plan,created_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND request_hash=? AND json_extract(sources,'$.draftItemId')=?) ON CONFLICT(id) DO NOTHING")
  .bind(input.id,JSON.stringify({title:done?'完成待办':'重新打开待办',items:[item],missing:[]}),now,input.id,hash,item.id));
 await db.batch(statements);
 return await existingAssistantJob(db,input.id,hash)??assistantJson({error:'任务已过期，请重试。'},409);
}
