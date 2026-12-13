import {checkSpace} from '@/lib/assistant-space';
import {env} from '@/lib/space-env';
import {assistantJson} from '@/lib/private-assistant-queue';
import {smallBody} from '@/lib/bridge';
import {configSchema,defaultRoutine,makeReport,preparePush,validPush} from '@/lib/assistant-routines';
import {deviceToday} from '@/lib/meal-diary';
export async function POST(request:Request){
 const denied=await checkSpace(request,true);
 if(denied)return denied;
 const db=env.DB!;
 const data=await smallBody(request,6000).catch(()=>null);
 if(data?.action==='key')return assistantJson({key:await preparePush(db)});
 if(data?.action==='save'||data?.action==='preview'){
  const cfg=configSchema.safeParse(data.config);
  if(!cfg.success)return assistantJson({error:'请核对时间与时区。'},400);
  const c=cfg.data;
  if(data.action==='preview')return assistantJson({report:await makeReport(db,deviceToday(new Date(),c.zone),c.zone,c.topic)});
  if(data.endpoint!==undefined&&data.endpoint!==null&&(typeof data.endpoint!=='string'||!validPush(data.endpoint)))return assistantJson({error:'不支持此推送服务。'},400);
  await db.prepare("INSERT INTO assistant_routines(id,config,endpoint) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config,endpoint=CASE WHEN ? THEN endpoint ELSE excluded.endpoint END").bind(JSON.stringify(c),c.frequency==='off'?null:data.endpoint??null,Number(data.endpoint===undefined&&c.frequency!=='off')).run();
 }else if(data?.action!=='read')return assistantJson({error:'操作无效。'},400);
 const row=await db.prepare('SELECT config,last_day,report,endpoint IS NOT NULL AS push FROM assistant_routines WHERE id=1').first<{config:string;report:string;last_day:string;push:number}>();
 return assistantJson({config:row?JSON.parse(row.config):defaultRoutine,day:row?.last_day,report:row?.report,push:!!row?.push});
}
