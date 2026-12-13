import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
import { smallBody } from '@/lib/bridge';
import { defaultGoals, goalsSchema } from '@/lib/meal-diary';
import {changes,goalOn,type GoalRow} from '@/lib/goal-history';
import {coachDate} from '@/lib/nutrition-coach';
import {deviceToday} from '@/lib/meal-diary';
import { z } from 'zod';
export const dynamic = 'force-dynamic';
function zone(request:Request){
 const tz=new URL(request.url).searchParams.get('tz')||'Europe/London';
 try{deviceToday(new Date(),tz);return tz}catch{return ''}
}
export async function GET(request: Request) {
 const denied = await authorize(request); if (denied) return denied;
 if (!env.DB) return Response.json({error:'数据库不可用。'}, {status:503});
 const params=new URL(request.url).searchParams,tz=zone(request);
 if(!tz)return Response.json({error:'时区无效。'},{status:400});
 const today=deviceToday(new Date(),tz),date=params.get('date')||today;
 if(!coachDate.safeParse(date).success)return Response.json({error:'日期无效。'},{status:400});
 const [current,rows]=await env.DB.batch<Record<string,unknown>>([
  env.DB.prepare("SELECT value FROM meal_goals WHERE id='owner'"),
  env.DB.prepare('SELECT before_value,after_value,created_at,effective_date,source FROM nutrition_coach_history ORDER BY created_at DESC,rowid DESC')
 ]);
 const expected=current.results[0]?.value as string??null,goals=expected?JSON.parse(expected):defaultGoals;
 const history=changes(rows.results as unknown as GoalRow[],tz);
 return Response.json({goals,expected,today,date,dayGoals:date<today?goalOn(date,history,goals):goals,history:params.has('history')?history:undefined},{headers:{'Cache-Control':'private, no-store'}});
}
export async function POST(request: Request) {
 const denied = await authorize(request, true); if (denied) return denied;
 if (!env.DB) return Response.json({error:'数据库不可用。'}, {status:503});
 const parsed = z.object({ goals:goalsSchema, expected:z.string().max(1000).nullable() }).strict().safeParse(await smallBody(request).catch(()=>null));
 if (!parsed.success) return Response.json({error:'请填写大于零且不超过 100000 的目标。'}, {status:400});
 const tz=zone(request);if(!tz)return Response.json({error:'时区无效。'},{status:400});
 const now=Date.now(),effective=deviceToday(new Date(now),tz);
 const value=JSON.stringify(parsed.data.goals);
 const write=parsed.data.expected === null
  ? await env.DB!.prepare("INSERT INTO meal_goals(id,value) VALUES('owner',?) ON CONFLICT(id) DO NOTHING").bind(value)
  : await env.DB!.prepare("UPDATE meal_goals SET value=? WHERE id='owner' AND value=?").bind(value,parsed.data.expected);
 const results=await env.DB!.batch([write,env.DB!.prepare('INSERT INTO nutrition_coach_history(id,before_value,after_value,reason,source,created_at,effective_date) SELECT ?,?,?,?,?,?,? WHERE changes()=1').bind(crypto.randomUUID(),parsed.data.expected??JSON.stringify(defaultGoals),value,'手动修改每日目标','manual',now,effective)]);
 const result=results[0];
 if (!result.meta.changes) return Response.json({error:'目标已在别处更新，请重新打开。'}, {status:409});
 return Response.json({ goals:parsed.data.goals, expected:value });
}
