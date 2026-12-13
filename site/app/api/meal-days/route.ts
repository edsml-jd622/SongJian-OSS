import {z} from 'zod';
import {env} from '@/lib/space-env';
import {authorize} from '@/lib/owner';
import {smallBody} from '@/lib/bridge';
import {coachDate} from '@/lib/nutrition-coach';
import {buildIntakeDays,coachJSON} from '@/lib/nutrition-coach-server';
import {deviceToday,mealNames,shiftMealDate,mealName} from '@/lib/meal-diary';
import {markMeal} from '@/lib/meal-day';
import {foodRevision} from '@/lib/meal-composition';
import type {LifeRecord} from '@/lib/record';
export const dynamic='force-dynamic';
function today(req:Request){
 try{return deviceToday(new Date(),new URL(req.url).searchParams.get('tz')||'Europe/London')}catch{return ''}
}
async function range(from:string,to:string,current:string){
 const db=env.DB!;
 const [records,marks,config]=await db.batch<Record<string,unknown>>([
  db.prepare("SELECT id,kind,title,date,status,detail FROM records WHERE kind='meal' AND date BETWEEN ? AND ? ORDER BY date,id").bind(from,to),
  db.prepare('SELECT date,signature FROM nutrition_coach_days WHERE date BETWEEN ? AND ?').bind(from,to),
  db.prepare('SELECT value FROM nutrition_coach_config WHERE id=1')
 ]);
 const rows=records.results as unknown as LifeRecord[];
 const map=new Map(marks.results.map(row=>[row.date,row.signature]));
 const expected=JSON.parse(String(config.results[0]?.value??'{}')).dailyMeals;
 const days=await buildIntakeDays(rows,map,to,(Date.parse(to)-Date.parse(from))/86400000+1,expected,current);
 const states=await Promise.all(days.map(async day=>{
  const {date,mode,free,skipped,unknown,complete,meals}=day;
  return {date,mode,free,skipped,unknown,complete,meals,total:day.total,revision:from===to?await foodRevision(JSON.stringify([day.signature,map.get(date)??null])):''};
 }));
 return {states,map,rows}
}
export async function GET(req:Request){
 const denied=await authorize(req);if(denied)return denied;
 const params=new URL(req.url).searchParams,from=params.get('from')||'',to=params.get('to')||from,current=today(req);
 if(!current||!coachDate.safeParse(from).success||!coachDate.safeParse(to).success||from>to||to>shiftMealDate(from,365))return coachJSON({error:'日期范围无效。'},400);
 return coachJSON((await range(from,to,current)).states)
}
const edit=z.object({date:coachDate,meal:z.enum(mealNames).optional(),mode:z.enum(['free','fast','normal']),revision:z.string().length(64)}).strict();
export async function POST(req:Request){
 const denied=await authorize(req,true);if(denied)return denied;
 const parsed=edit.safeParse(await smallBody(req).catch(()=>null)),current=today(req);
 if(!parsed.success||!current||parsed.data.date>current)return coachJSON({error:'请选择今天或以前的日期。'},400);
 const {date,meal,mode,revision}=parsed.data;
 const {states,map,rows}=await range(date,date,current);
 const conflict=()=>coachJSON({error:'记录已变化，请刷新后重试。'},409);
 if(states[0].revision!==revision)return conflict();
 if(mode==='fast'&&rows.some(r=>!meal||mealName(r.title)===meal))return coachJSON({error:'已有餐食，不能标记为没吃。'},400);
 const raw=map.get(date),next=markMeal(String(raw??''),meal,mode);
 const db=env.DB!,now=Date.now();
 const result=raw===undefined
  ?await db.prepare('INSERT INTO nutrition_coach_days(date,signature,updated_at) VALUES(?,?,?) ON CONFLICT DO NOTHING').bind(date,next,now).run()
  :await db.prepare('UPDATE nutrition_coach_days SET signature=?,updated_at=? WHERE date=? AND signature=?').bind(next,now,date,raw).run();
 return result.meta.changes?coachJSON({ok:true}):conflict()
}
