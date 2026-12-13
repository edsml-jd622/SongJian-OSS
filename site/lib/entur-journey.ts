import { z } from 'zod';
import { financeDate } from './finance';
import { norwayClock, transitModes } from './travel-departures';
import { norwayDate, transitLegs, type JourneyOption, type JourneyResults } from './travel-transit';

export const enturOrigin = 'https://api.entur.io';
export const enturHeaders = { 'ET-Client-Name':'songjian-self-hosted', Accept:'application/json' };
export const enturStationId = /^NSR:StopPlace:\d{1,12}$/;
const stationId = z.string().regex(enturStationId);
export const journeyQuery = z.object({ from:stationId,to:stationId,date:financeDate,time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/) });
const stamp = z.string().refine(value=>Number.isFinite(Date.parse(value)));
const pattern = z.object({
 startTime:stamp,endTime:stamp,
 legs:z.array(z.object({
  mode:z.string(),line:z.object({publicCode:z.string().nullish()}).nullish(),
  aimedStartTime:z.unknown(),aimedEndTime:z.unknown(),
  fromPlace:z.object({name:z.string().nullish()}).nullish(),toPlace:z.object({name:z.string().nullish()}).nullish(),
 })),
});
const resultSchema = z.object({data:z.object({trip:z.object({tripPatterns:z.array(z.unknown())}).nullable()})});
const stationSearch = z.object({features:z.array(z.object({
 properties:z.object({id:z.string(),label:z.string(),name:z.string().nullish()}),
}))});
const norwayOffset = new Intl.DateTimeFormat('en',{timeZone:'Europe/Oslo',timeZoneName:'longOffset'});

export function validStationSearch(search: string) {
 return search.length >= 2 && search.length <= 100 && !/[\u0000-\u001f]/.test(search);
}

export async function enturData(url: string | URL, options?: RequestInit) {
 const response=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(9000)});
 if(!response.ok) throw Error('Entur request failed');
 return response.json();
}

export async function getEnturStations(search: string) {
 const url=new URL('/geocoder/v1/autocomplete',enturOrigin);
 url.search=new URLSearchParams({text:search,layers:'venue',size:'8'}).toString();
 const {features}=stationSearch.parse(await enturData(url,{headers:enturHeaders}));
 return [...new Map(features.filter(({properties})=>enturStationId.test(properties.id))
  .map(({properties})=>[properties.id,{...properties,name:properties.name || ''}])).values()];
}

type Station = Awaited<ReturnType<typeof getEnturStations>>[number];
const normalized = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('nb-NO').replace(/\s+/g,' ');
export function exactEnturStation(query: string, matches: Station[]) {
 const key=normalized(query);
 const exact=matches.filter(row=>[row.label,row.name].some(value=>normalized(value)===key));
 return exact.length===1?exact[0]:undefined;
}

function legLabel(leg: z.infer<typeof pattern>['legs'][number]) {
 return [leg.mode==='foot'?'步行':transitModes[leg.mode]??leg.mode,leg.line?.publicCode].filter(Boolean).join(' ');
}

export async function getEnturJourney(
 {from,to,date,time}:z.infer<typeof journeyQuery>,
 {railOnly=false,flexibleTime=false}:{railOnly?:boolean;flexibleTime?:boolean}={},
):Promise<JourneyResults|null> {
 const local=date+'T'+time+':00';
 const utc=Date.parse(local+'Z');
 const offsets=[-43200000,43200000].map(delta=>norwayOffset.formatToParts(new Date(utc+delta))
  .find(part=>part.type==='timeZoneName')?.value.slice(3));
 const when=offsets.filter(Boolean).map(offset=>local+offset).find(value=>norwayClock.format(new Date(value))===time);
 if(!when)return null;
 const window=flexibleTime?',searchWindow:360':'';
 const modes=railOnly?',modes:{accessMode:foot,egressMode:foot,transportModes:[{transportMode:rail}]}':'';
 const payload=await enturData(enturOrigin+'/journey-planner/v3/graphql',{
  method:'POST',headers:{...enturHeaders,'Content-Type':'application/json'},
  body:JSON.stringify({query:`{ trip(from:{place:${JSON.stringify(from)}},to:{place:${JSON.stringify(to)}},
   dateTime:${JSON.stringify(when)},numTripPatterns:4${window}${modes}) { tripPatterns { startTime endTime
    legs { mode aimedStartTime aimedEndTime fromPlace { name } toPlace { name } line { publicCode } } } } }`}),
 });
 const data=resultSchema.parse(payload);
 const options=(data.data.trip?.tripPatterns??[]).flatMap((value):JourneyOption[]=>{
  const parsed=pattern.safeParse(value);
  if(!parsed.success)return [];
  const {legs,startTime,endTime}=parsed.data;
  const rides=legs.filter(leg=>leg.line);
  if(!rides.length||railOnly&&rides.some(leg=>leg.mode!=='rail')||norwayDate.format(new Date(startTime))!==date)return [];
  const details=transitLegs.safeParse(legs.map(leg=>({
   label:legLabel(leg).slice(0,80),ride:!!leg.line,from:leg.fromPlace?.name?.slice(0,120),
   to:leg.toPlace?.name?.slice(0,120),departure:leg.aimedStartTime,arrival:leg.aimedEndTime,
  })));
  return [{
   ...(details.success?{legs:details.data}:{}),
   start:norwayClock.format(new Date(startTime)),end:norwayClock.format(new Date(endTime)),
   route:legs.map(legLabel).join(' → ').slice(0,240),
  }];
 });
 return {date,checkedAt:new Date().toISOString(),options};
}
