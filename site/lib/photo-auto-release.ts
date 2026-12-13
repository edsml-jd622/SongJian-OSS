import { binarySha, boundedBytes, imageSignature, MAX_ORIGINAL_BYTES, type StoredPhoto, type PhotoConfig } from './photo-storage';
import { contactService } from './task-notify-core.mjs';
type Bindings={DB?:D1Database;BUCKET?:R2Bucket;PHOTO_STORAGE_SECRET?:string;TASK_NOTIFY_ORIGIN?:string;TASK_NOTIFY_SECRET?:string};
type AutoConfig=PhotoConfig&{auto_release_enabled?:number;auto_release_backup_confirmed_at?:string|null;auto_release_cursor?:string|null;auto_release_lease_token?:string|null};
type Job={file_id:string;original_key:string;original_sha:string;display_key:string;display_sha:string;claim_token:string;state:string};
// Covers the legacy single image AND every analysis image in a composed meal.
const pending=`EXISTS(SELECT 1 FROM analysis_jobs j LEFT JOIN records r ON r.id=j.id
 WHERE j.state IN ('queued','processing') AND (j.image_id=f.id OR r.image_id=f.id OR
 EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(r.detail) THEN r.detail ELSE '{}' END,'$.composition.analysisImageIds') a WHERE a.value=f.id)))`;
const configOf=(db:D1Database)=>db.prepare("SELECT * FROM photo_storage WHERE id='local'").first<AutoConfig>();

async function verify(file:StoredPhoto,config:AutoConfig,bucket:R2Bucket,secret:string,fetcher:typeof fetch) {
 if(!config.enabled||!config.origin||!config.ready||!config.last_seen||Date.now()-config.last_seen>=90000)throw Error('unavailable');
 if(!file.original_sha||file.archived_sha!==file.original_sha||!file.original_bytes||!file.display_key||file.display_key===file.key||!file.display_sha)throw Error('unverified');
 const display=await bucket.get(file.display_key);
 if(!display||!display.size||display.size>1024*1024||await binarySha(new Uint8Array(await display.arrayBuffer()))!==file.display_sha)throw Error('display');
 const response=await fetcher(new URL('/original/'+file.id,config.origin),{headers:{Authorization:'Bearer '+secret},redirect:'manual',signal:AbortSignal.timeout(8000)});
 if(!response.ok||response.headers.get('content-type')?.split(';')[0]!==file.mime||response.headers.get('x-original-sha256')!==file.original_sha){await response.body?.cancel();throw Error('original');}
 const bytes=await boundedBytes(response,MAX_ORIGINAL_BYTES);
 if(bytes.byteLength!==file.original_bytes||!imageSignature(bytes,file.mime)||await binarySha(bytes)!==file.original_sha)throw Error('original');
}

// Only the site's owner DB/bucket are passed by the scheduler. This never reads
// user images into logs, changes public visibility, or deletes the local copy.
export async function runPhotoAutoRelease(bindings:Bindings,fetcher:typeof fetch=fetch) {
 const db=bindings.DB,bucket=bindings.BUCKET,secret=bindings.PHOTO_STORAGE_SECRET;
 if(!db||!bucket||!secret)return;
 let config=await configOf(db);if(!config)return;
 // Older installs have no new columns: safe disabled until explicitly migrated.
 if(!config.auto_release_enabled&&!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='photo_release_jobs'").first())return;
 if(!config.auto_release_enabled&&!await db.prepare("SELECT file_id FROM photo_release_jobs WHERE state='prepared' LIMIT 1").first())return;
 const token=crypto.randomUUID(),now=Date.now();
 const lock=await db.prepare(`UPDATE photo_storage SET auto_release_lease_token=?,auto_release_lease_until=? WHERE id='local'
 AND (auto_release_lease_until IS NULL OR auto_release_lease_until<?)
 AND (auto_release_enabled=1 OR EXISTS(SELECT 1 FROM photo_release_jobs WHERE state='prepared'))`).bind(token,now+120000,now).run();
 if(!lock.meta.changes)return;
 let released=0,failed=false;
 try {
  const live=await contactService(bindings,'photo','probe',fetcher);
  if(live!==null)config={...config,ready:Number(live.ready),last_seen:live.ready?Date.now():config.last_seen};
  const pendingRows=await db.prepare("SELECT * FROM photo_release_jobs WHERE state='prepared' ORDER BY COALESCE(last_attempt_at,0),prepared_at,file_id LIMIT 1").all<Job>();
  const resume=async(job:Job)=>{
   await db.prepare("UPDATE photo_release_jobs SET last_attempt_at=? WHERE file_id=? AND state='prepared'").bind(Date.now(),job.file_id).run();
   const file=await db.prepare('SELECT * FROM files WHERE id=?').bind(job.file_id).first<StoredPhoto>();
   if(!file||file.key!==job.original_key||file.original_sha!==job.original_sha||file.display_key!==job.display_key||file.display_sha!==job.display_sha)throw Error('changed');
   await verify(file,config!,bucket,secret,fetcher);
   const ready=await db.prepare(`SELECT f.id FROM files f WHERE f.id=? AND f.key=? AND f.original_sha=? AND f.archived_sha=f.original_sha
    AND f.display_key=? AND f.display_sha=? AND f.cloud_original=0 AND NOT ${pending}
    AND EXISTS(SELECT 1 FROM photo_storage WHERE id='local' AND enabled=1 AND origin=? AND auto_release_lease_token=? AND auto_release_lease_until>?)`).bind(file.id,job.original_key,job.original_sha,job.display_key,job.display_sha,config!.origin,token,Date.now()).first();
   if(!ready)return;
   await bucket.delete(job.original_key);
   await db.prepare("UPDATE photo_release_jobs SET state='deleted',deleted_at=? WHERE file_id=? AND state='prepared' AND original_key=? AND original_sha=?").bind(new Date().toISOString(),job.file_id,job.original_key,job.original_sha).run();released++;
  };
  for(const job of pendingRows.results){try{await resume(job);}catch{failed=true;}}
  const remaining=2-pendingRows.results.length;
  config={...config,...await configOf(db),ready:config.ready,last_seen:config.last_seen};
  if(remaining>0&&config.auto_release_enabled&&config.auto_release_backup_confirmed_at){
   const rows=await db.prepare(`SELECT f.* FROM files f WHERE f.id>? AND f.cloud_original=1 AND f.archived_at IS NOT NULL
    AND f.original_sha IS NOT NULL AND f.archived_sha=f.original_sha AND f.display_key IS NOT NULL AND f.display_sha IS NOT NULL
    AND EXISTS(SELECT 1 FROM records r WHERE r.image_id=f.id)
    AND NOT EXISTS(SELECT 1 FROM photo_release_jobs q WHERE q.file_id=f.id)
    ORDER BY f.id LIMIT ?`).bind(config.auto_release_cursor??'',remaining).all<StoredPhoto>();
   for(const file of rows.results){
    // Advance even for unavailable files so one bad original cannot starve others.
    await db.prepare("UPDATE photo_storage SET auto_release_cursor=? WHERE id='local' AND auto_release_lease_token=?").bind(file.id,token).run();
    try {
     if(await db.prepare(`SELECT f.id FROM files f WHERE f.id=? AND ${pending}`).bind(file.id).first())continue;
     await verify(file,config,bucket,secret,fetcher);
     const stamp=new Date().toISOString();
     const claims=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO photo_release_jobs(file_id,original_key,original_sha,display_key,display_sha,claim_token,prepared_at)
       SELECT f.id,f.key,f.original_sha,f.display_key,f.display_sha,?,? FROM files f WHERE f.id=? AND f.cloud_original=1
       AND f.key=? AND f.original_sha=? AND f.archived_sha=f.original_sha AND f.display_key=? AND f.display_sha=? AND NOT ${pending}
       AND EXISTS(SELECT 1 FROM photo_storage WHERE id='local' AND auto_release_enabled=1 AND auto_release_backup_confirmed_at IS NOT NULL
       AND enabled=1 AND origin=? AND auto_release_lease_token=? AND auto_release_lease_until>?)`).bind(token,stamp,file.id,file.key,file.original_sha,file.display_key,file.display_sha,config.origin,token,Date.now()),
      // Queue and metadata switch are atomic. New readers use the verified cloud
      // display while physical deletion is in progress; retries survive crashes.
      db.prepare("UPDATE files SET cloud_original=0 WHERE id=? AND EXISTS(SELECT 1 FROM photo_release_jobs WHERE file_id=files.id AND state='prepared' AND claim_token=?)").bind(file.id,token),
     ]);
     if(claims[0].meta.changes)await resume({file_id:file.id,original_key:file.key,original_sha:file.original_sha!,display_key:file.display_key!,display_sha:file.display_sha!,claim_token:token,state:'prepared'});
    }catch{failed=true;}
   }
   if(!rows.results.length)await db.prepare("UPDATE photo_storage SET auto_release_cursor=NULL WHERE id='local' AND auto_release_lease_token=?").bind(token).run();
  }
 }catch{failed=true;}
 finally {
  await db.prepare("UPDATE photo_storage SET auto_release_last_run=?,auto_release_last_released=?,auto_release_last_error=?,auto_release_lease_token=NULL,auto_release_lease_until=NULL WHERE id='local' AND auto_release_lease_token=?").bind(new Date().toISOString(),released,failed?'部分照片尚未完成释放，后续自动校验重试；本地原图与展示图保留。':null,token).run();
 }
 return {released,failed};
}
