import { travelCommand, type TravelVisit } from './travel';

type Place = {name:string; city:string; country:string};
type VisitRow = TravelVisit & Place & {members:string; linked:number};
type Snapshot = {
 before:TravelVisit;
 place?:{before:Place; after:Place; members:string};
 detached:boolean;
};

export const placeMembers="(SELECT json_group_array(id) FROM (SELECT id FROM travel_visits WHERE place_id=l.id ORDER BY id))";

export async function saveAssistantVisit(db:D1Database,jobId:string,row:VisitRow,input:unknown){
 const command=travelCommand.parse(input);
 if(command.action!=='edit')throw Error('足迹编辑无效。');
 const {visit,location}=command;
 const original={name:row.name,city:row.city,country:row.country};
 const place=location?{before:original,after:{...location,name:location.name??row.name},members:row.members}:undefined;
 const plan=visit.planId===undefined?row.planId??null:visit.planId;
 const detached=plan!==(row.planId??null);
 const snapshot:Snapshot={before:{id:row.id,placeId:row.placeId,date:row.date,trip:row.trip,note:row.note,revision:row.revision,
  planId:row.planId??null,planStopId:row.planStopId??null},place,detached};
 const guard=place?` AND EXISTS(SELECT 1 FROM travel_places l WHERE l.id=travel_visits.place_id AND name=? AND city=? AND country=? AND ${placeMembers}=?)`:'';
 const [result]=await db.batch([
  db.prepare(`UPDATE travel_visits SET visited_on=?,trip=?,note=?,plan_id=?,plan_stop_id=?,revision=revision+1,write_id=?
   WHERE id=? AND revision=? AND place_id=? AND (? IS NULL OR EXISTS(SELECT 1 FROM travel_plans WHERE id=?))
   AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND json_extract(result,'$.appliedAt') IS NULL)`+guard)
   .bind(visit.date,visit.trip,visit.note,plan,detached?null:row.planStopId??null,jobId,row.id,row.revision,row.placeId,plan,plan,jobId,Date.now(),
    ...(place?[row.name,row.city,row.country,row.members]:[])),
  db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?,'$.editUndo',json(?)) WHERE id=? AND changes()=1")
   .bind(Date.now(),JSON.stringify(snapshot),jobId),
  ...(place?[db.prepare('UPDATE travel_places SET name=?,city=?,country=? WHERE id=? AND changes()=1')
   .bind(place.after.name,place.after.city,place.after.country,row.placeId)]:[]),
 ]);
 return result.meta.changes?Response.json({ok:true}):Response.json({error:'足迹或地点已更新，请重新核对。'},{status:409});
}

export async function restoreAssistantVisit(db:D1Database,jobId:string,snapshot:Snapshot){
 const {before,place,detached}=snapshot;
 const plan=before.planId??null,stop=before.planStopId??null;
 let guard='';
 const values:(string|number|null)[]=[];
 if(detached&&plan){
  guard+=' AND EXISTS(SELECT 1 FROM travel_plans WHERE id=?)';
  values.push(plan);
  if(stop){
   guard+=` AND EXISTS(SELECT 1 FROM travel_plans p,json_each(p.payload,'$.days') d,json_each(d.value,'$.stops') s
    WHERE p.id=? AND json_extract(s.value,'$.id')=?)
    AND NOT EXISTS(SELECT 1 FROM travel_visits WHERE plan_id=? AND plan_stop_id=? AND id<>?)`;
   values.push(plan,stop,plan,stop,before.id);
  }
 }
 if(place){
  guard+=` AND EXISTS(SELECT 1 FROM travel_places l WHERE l.id=travel_visits.place_id AND name=? AND city=? AND country=? AND ${placeMembers}=?)`;
  values.push(place.after.name,place.after.city,place.after.country,place.members);
 }
 await db.batch([
  db.prepare(`UPDATE travel_visits SET visited_on=?,trip=?,note=?,plan_id=?,plan_stop_id=?,revision=revision+1,write_id=?
   WHERE id=? AND revision=? AND write_id=? AND place_id=?
   AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND json_extract(result,'$.editUndo.undoneAt') IS NULL)`+guard)
   .bind(before.date,before.trip,before.note,plan,stop,crypto.randomUUID(),before.id,before.revision+1,jobId,before.placeId,jobId,Date.now(),...values),
  db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo.undoneAt',?) WHERE id=? AND changes()=1")
   .bind(Date.now(),jobId),
  ...(place?[db.prepare('UPDATE travel_places SET name=?,city=?,country=? WHERE id=? AND changes()=1')
   .bind(place.before.name,place.before.city,place.before.country,before.placeId)]:[]),
 ]);
}
