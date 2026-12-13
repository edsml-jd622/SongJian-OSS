import { z } from 'zod';
import { organizerDatabase, organizerFail, organizerJson } from '@/lib/life-organizer-data';
import { smallBody } from '@/lib/bridge';
import { travelActivities, undoTravelEdit } from '@/lib/assistant-travel-commit';
import { goalsSchema } from '@/lib/meal-diary';
import type { AssistantActivity } from '@/lib/assistant-activity';

export const dynamic = 'force-dynamic';

async function nutritionActivities(db:D1Database):Promise<AssistantActivity[]>{
 const exists=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='nutrition_coach_history'").first();
 if(!exists)return [];
 const [history,goals]=await db.batch<Record<string,unknown>>([
  db.prepare('SELECT id,before_value,after_value,source,created_at FROM nutrition_coach_history ORDER BY created_at DESC,rowid DESC LIMIT 24'),
  db.prepare("SELECT value FROM meal_goals WHERE id='owner'"),
 ]);
 const current=goals.results[0]?.value;
 const rows=history.results as {id:string;before_value:string|null;after_value:string;source:string;created_at:number}[];
 return rows.flatMap((row,index)=>{
  if(row.source!=='coach'&&row.source!=='undo')return [];
  try{
   const before=row.before_value?goalsSchema.parse(JSON.parse(row.before_value)):null;
   const after=goalsSchema.parse(JSON.parse(row.after_value));
   const succeeding=rows[index-1];
   return [{kind:'nutrition' as const,id:row.id,createdAt:row.created_at,before,after,expected:row.after_value,
    undone:row.source==='undo'||succeeding?.source==='undo'&&succeeding.before_value===row.after_value,
    undoable:index===0&&row.source==='coach'&&!!before&&current===row.after_value}];
  }catch{return []}
 });
}

export async function GET(request:Request){
 const db=await organizerDatabase(request);
 if(db instanceof Response)return db;
 const rows=(await Promise.all([travelActivities(db),nutritionActivities(db)])).flat();
 return organizerJson(rows.sort((a,b)=>b.createdAt-a.createdAt).slice(0,24));
}

export async function POST(request:Request){
 const db=await organizerDatabase(request,true);
 if(db instanceof Response)return db;
 const check=z.object({id:z.string().uuid(),action:z.literal('undo-travel')}).strict().safeParse(await smallBody(request,2000).catch(()=>null));
 if(!check.success)return organizerFail('请选择要撤销的任务。',400);
 try{
  const result=await undoTravelEdit(db,check.data.id);
  if(result===null)return organizerFail('当前空间里没有这项任务。',404);
  return result?organizerJson({ok:true}):organizerFail('行程或同步的日程已被修改，没有撤销任何记录。',409);
 }catch{return organizerFail('暂时无法确认撤销结果，请重新打开任务记录。',503);}
}
