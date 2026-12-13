type ScheduledRow={id:string;revision:number;payload:string};
type EditRow=ScheduledRow & {next:string};
type Exception={date:string;payload:string};
type Snapshot={before:ScheduledRow[];exception:Exception|null};

const activeJob="state='done' AND expires_at>?";
const conflict=()=>Response.json({error:'日程或待办已更新，请重新核对。'},{status:409});

export async function saveScheduleEdits(db:D1Database,job:string,rows:EditRow[],exception:Exception|null=null){
 const snapshot:Snapshot={before:rows.map(({id,revision,payload})=>({id,revision,payload})),exception};
 // Materialize the matching rows before updating any of their revisions.
 const update=db.prepare(`WITH edits AS MATERIALIZED (
  SELECT s.id,json_extract(j.value,'$.next') AS next FROM json_each(?1) j JOIN schedule_entries s
   ON s.id=json_extract(j.value,'$.id') AND s.revision=json_extract(j.value,'$.revision') AND s.payload=json_extract(j.value,'$.payload')
 ) UPDATE schedule_entries AS s SET payload=e.next,revision=s.revision+1,write_id=?2 FROM edits e WHERE s.id=e.id
  AND (SELECT count(*) FROM edits)=json_array_length(?1)
  AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=?2 AND ${activeJob} AND json_extract(result,'$.appliedAt') IS NULL)
  ${exception?'AND NOT EXISTS(SELECT 1 FROM schedule_entries WHERE id=?2)':''}`)
  .bind(JSON.stringify(rows),job,Date.now());
 const receipt=db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?,'$.editUndo',json(?)) WHERE id=? AND changes()=?")
  .bind(Date.now(),JSON.stringify(snapshot),job,rows.length);
 const statements=[update,receipt];
 if(exception)statements.push(db.prepare(`INSERT INTO schedule_entries(id,local_date,kind,repeats,payload,write_id)
  SELECT ?,?,'event','none',?,? WHERE changes()=1`).bind(job,exception.date,exception.payload,job));
 const [written]=await db.batch(statements);
 return written.meta.changes===rows.length?Response.json({ok:true}):conflict();
}

export async function undoScheduleEdits(db:D1Database,job:string,snapshot:Snapshot){
 const {before,exception}=snapshot;
 const exceptionGuard=exception?` AND EXISTS(SELECT 1 FROM schedule_entries WHERE id=?2 AND revision=0 AND write_id=?2
   AND local_date=?5 AND kind='event' AND repeats='none' AND payload=?6)`:'';
 const restore=db.prepare(`WITH originals AS MATERIALIZED (
  SELECT s.id,json_extract(j.value,'$.payload') AS original FROM json_each(?1) j JOIN schedule_entries s
   ON s.id=json_extract(j.value,'$.id') AND s.revision=json_extract(j.value,'$.revision')+1 AND s.write_id=?2
 ) UPDATE schedule_entries AS s SET payload=o.original,revision=s.revision+1,write_id=?3 FROM originals o WHERE s.id=o.id
  AND (SELECT count(*) FROM originals)=json_array_length(?1)
  AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=?2 AND state='done' AND expires_at>?4 AND json_extract(result,'$.editUndo.undoneAt') IS NULL)
  ${exceptionGuard}`).bind(JSON.stringify(before),job,crypto.randomUUID(),Date.now(),...(exception?[exception.date,exception.payload]:[]));
 const receipt=db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo.undoneAt',?) WHERE id=? AND changes()=?")
  .bind(Date.now(),job,before.length);
 const statements=[restore,receipt];
 if(exception)statements.push(db.prepare('DELETE FROM schedule_entries WHERE id=? AND changes()=1').bind(job));
 await db.batch(statements);
}
