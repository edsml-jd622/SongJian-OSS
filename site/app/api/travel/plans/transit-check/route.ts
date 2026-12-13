import { z } from 'zod';
import { smallBody } from '@/lib/bridge';
import { getEnturStations, getEnturJourney, exactEnturStation } from '@/lib/entur-journey';
import { assistantTravelPlan } from '@/lib/travel-plan-assistant';
import { planDatabase, planError, planJson } from '@/lib/travel-plan-data';
import { planId } from '@/lib/travel-plan';
import { expectsRail, routeStationNames, transitBatchSize, verifiedTransit } from '@/lib/travel-transit';
import type { TransitBatchRow } from '@/lib/travel-reading';

export const dynamic = 'force-dynamic';
const command = z.object({
 tripId:planId,revision:z.number().int().nonnegative(),draft:z.literal(true).optional(),
 stops:z.array(planId).min(1).max(transitBatchSize),
}).strict();

export async function POST(request: Request) {
 const db=await planDatabase(request,true);
 if(db instanceof Response)return db;
 const parsed=command.safeParse(await smallBody(request,8000).catch(()=>null));
 if(!parsed.success)return planError('交通核对请求无效。',400);
 const plan=await assistantTravelPlan(db,parsed.data);
 if(!plan)return planError('行程已更新，请重新查询后再核对。',409);
 const ids=new Set(parsed.data.stops);
 const selected=plan.days.flatMap(day=>day.stops.filter(stop=>ids.has(stop.id)).map(stop=>({day,stop})));
 if(selected.length!==ids.size)return planError('部分安排已移除，请重新查询。',409);
 const stations=new Map<string,ReturnType<typeof getEnturStations>>();
 function places(name:string) {
  const pending=stations.get(name)??getEnturStations(name);
  stations.set(name,pending);
  return pending;
 }
 async function lookup({day,stop}:typeof selected[number]):Promise<TransitBatchRow> {
  const row={dayId:day.id,stopId:stop.id,date:day.date??'',title:stop.title,options:[]};
  const missing=(message:string)=>({...row,message});
  if(!day.date||stop.locked||stop.kind!=='transport'||stop.flight||verifiedTransit(stop,day.date)?.legs) {
   return missing('这项安排当前不需要批量核对。');
  }
  const names=routeStationNames(stop.address);
  if(!names)return missing('请逐项选择起终站。');
  try {
   const [from,to]=await Promise.all(names.map(async name=>exactEnturStation(name,await places(name))));
   if(!from||!to||from.id===to.id)return missing('未找到唯一匹配的起终站，请逐项选择。');
   const railOnly=expectsRail(stop.title,stop.note);
   const result=await getEnturJourney({from:from.id,to:to.id,date:day.date,time:stop.start||'08:00'},
    {railOnly,flexibleTime:!stop.start});
   if(!result?.options.length)return missing(railOnly
    ? '该时段未查到列车路线，可逐项查看其它交通。' : '当天未查到符合时段的路线。');
   const detailed=result.options.filter(option=>option.legs);
   if(!detailed.length)return missing('Entur 暂未提供逐段时刻，请逐项核对。');
   return {...row,options:detailed.map(option=>({...option,source:'Entur',date:result.date,checkedAt:result.checkedAt,
    from:from.label.slice(0,120),to:to.label.slice(0,120),
   }))};
  } catch {return missing('Entur 暂时未返回结果，可以重试或逐项查询。');}
 }
 const rows:TransitBatchRow[]=[];
 for(let index=0;index<selected.length;index+=2)rows.push(...await Promise.all(selected.slice(index,index+2).map(lookup)));
 return planJson(rows);
}
