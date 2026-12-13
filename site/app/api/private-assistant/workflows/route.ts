import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { organizerDatabase, organizerFail as fail, organizerJson as json } from '@/lib/life-organizer-data';
import { workflowConfirmation } from '@/lib/assistant-workflow';
import { applyWorkflow, cancelWorkflow, getWorkflow, inspectWorkflow, listWorkflows, undoWorkflow } from '@/lib/assistant-workflow-data';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
 const db = await organizerDatabase(request);
 if (db instanceof Response) return db;
 const id = new URL(request.url).searchParams.get('id');
 if (id === null) return json(await listWorkflows(db));
 if (!z.string().uuid().safeParse(id).success) return fail('任务编号无效。',400);
 const record = await getWorkflow(db,id);
 if (!record) return fail('当前空间里找不到这项任务。',404);
 if (record.state !== 'draft') return json({record});
 const {conflicts,signature}=await inspectWorkflow(db,record);
 return json({record,review:{conflicts,signature}});
}

export async function POST(request: Request) {
 const db = await organizerDatabase(request,true);
 if (db instanceof Response) return db;
 const validated = workflowConfirmation.safeParse(await smallBody(request,6000).catch(() => null));
 if (!validated.success) return fail('请核对要执行的操作。',400);
 const command = validated.data;
 const record = await getWorkflow(db,command.id);
 if (!record) return fail('当前空间里找不到这项任务。',404);
 try {
  if(command.action==='apply'){
   const removal=record.items.find(item=>item.tool==='schedule.delete' && command.selected.includes(item.id));
   if(removal?.tool==='schedule.delete' && command.confirmDelete!==removal.recordId)return fail('请明确确认要删除的这条记录。',400);
  }
  const result = command.action === 'apply' ? await applyWorkflow(db,record,command.selected,command.expected)
   : command.action === 'undo' ? await undoWorkflow(db,record) : await cancelWorkflow(db,record.id);
  return result ? json(result) : fail(command.action === 'apply' ? '草稿、目标记录或日程已改变。请重新核对，若目标记录已修改，请重新提出任务。'
   : command.action === 'undo' ? '至少一条记录已修改或移除，这次没有撤销任何项目。' : '任务状态已更新。',409);
 } catch {
  return fail('暂时无法确认任务结果，请重新核对任务记录后再试。',503);
 }
}
