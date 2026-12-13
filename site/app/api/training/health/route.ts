import { env } from '@/lib/space-env';
import { authorize } from '@/lib/owner';
export const dynamic='force-dynamic';
// Read-only view. No collectors, source selection, energy estimates or raw-data response.
export async function GET(request:Request) {
 const denied=await authorize(request);if(denied)return denied;
 const url=new URL(request.url),month=url.searchParams.get('month')??'',timezone=url.searchParams.get('timezone')??'Europe/London';
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return Response.json({error:'月份无效'},{status:400});
 let formatter:Intl.DateTimeFormat;try{formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'});}catch{return Response.json({error:'时区无效'},{status:400});}
 const lower=new Date(month+'-01T00:00:00Z'),upper=new Date(+lower);upper.setUTCMonth(upper.getUTCMonth()+1);
 const rows=await env.DB!.prepare("SELECT raw_sample,start_utc,unit FROM health_samples WHERE metric='body_mass' AND start_utc>=? AND start_utc<? ORDER BY start_utc").bind(new Date(+lower-86400000).toISOString(),new Date(+upper+86400000).toISOString()).all<{raw_sample:string;start_utc:string;unit:string}>();
 const days:Record<string,{weight:number|null;bodyFat:null;total:null}>={};
 for(const row of rows.results){try{const raw=JSON.parse(row.raw_sample),value=raw.value;if(typeof value!=='number'||!Number.isFinite(value)||value<=0||!['kg','lb','g'].includes(row.unit))continue;const parts=formatter.formatToParts(new Date(row.start_utc)),get=(type:string)=>parts.find(p=>p.type===type)?.value,date=`${get('year')}-${get('month')}-${get('day')}`;if(!date.startsWith(month))continue;days[date]={weight:row.unit==='lb'?value*0.45359237:row.unit==='g'?value/1000:value,bodyFat:null,total:null};}catch{/* Unrecognized legacy payloads remain missing. */}}
 return Response.json(days,{headers:{'Cache-Control':'private, no-store'}});
}
