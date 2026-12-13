import { foodRevision } from './meal-composition';
import { photographySettingsSchema, type PhotographySettings, type PhotographySeries } from './photography';
import { readPhotographySettings, validatePhotographyLinks } from './photography-server';

type Snapshot={before:{published:boolean}|{photoIds:string[]};after:string};
const conflict=()=>Response.json({error:'摄影专辑已更新，请重新核对。'},{status:409});

async function writeAlbum(db:D1Database,job:string,raw:string,settings:PhotographySettings,album:PhotographySeries,snapshot?:Snapshot){
 const next=photographySettingsSchema.parse({...settings,series:settings.series.map(value=>value.id===album.id?album:value)});
 const invalid=await validatePhotographyLinks(db,next);
 if(invalid)return invalid;
 const guard=snapshot?"json_extract(result,'$.appliedAt') IS NULL":"json_type(result,'$.editUndo')='object' AND json_extract(result,'$.editUndo.undoneAt') IS NULL";
 const receipt=snapshot?"json_set(result,'$.appliedAt',?,'$.editUndo',json(?))":"json_set(result,'$.editUndo.undoneAt',?)";
 const [written]=await db.batch([
  db.prepare("UPDATE photography_settings SET value=? WHERE id='main' AND value=? AND EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND state='done' AND expires_at>? AND "+guard+")")
   .bind(JSON.stringify(next),raw,job,Date.now()),
  db.prepare("UPDATE private_assistant_jobs SET result="+receipt+" WHERE id=? AND changes()=1").bind(Date.now(),...(snapshot?[JSON.stringify(snapshot)]:[]),job),
 ]);
 return written.meta.changes?Response.json({ok:true}):conflict();
}

export async function saveAlbumEdit(db:D1Database,job:string,raw:string,settings:PhotographySettings,old:PhotographySeries,next:PhotographySeries){
 const before=old.published!==next.published?{published:old.published}:{photoIds:old.photoIds};
 return writeAlbum(db,job,raw,settings,next,{before,after:await foodRevision(JSON.stringify(next))});
}

export async function undoAlbumEdit(db:D1Database,job:string,id:string,snapshot:Snapshot){
 const {settings,raw}=await readPhotographySettings();
 const current=settings.series.find(album=>album.id===id);
 if(!raw||!current||await foodRevision(JSON.stringify(current))!==snapshot.after)return conflict();
 return writeAlbum(db,job,raw,settings,{...current,...snapshot.before});
}
