import { currentSpace } from './space-context.mjs';
import { env } from './space-env';
import type { ModuleDraft } from './assistant-module-actions';
import { moduleInfo } from './assistant-module-actions';

const conflict=()=>Response.json({error:'关联记录或权限已更新，无法撤回。'},{status:409});
export async function sharedReceipt(draft:ModuleDraft,undo=false){
 const db=env.SHARED_FOOD_DB,account=currentSpace()?.email;
 if(!db||!account)return conflict();
 const r=await db.prepare('SELECT * FROM assistant_shared_receipts WHERE job=? AND account=? AND after_stamp IS NOT NULL').bind(draft.id,account)
  .first<{library:string;target:string;kind:string;prior:string|null;after_stamp:string;undone:number}>();
 if(!r)return undo?conflict():null;
 if(undo&&!r.undone){
  const member="EXISTS(SELECT 1 FROM shared_food_libraries l WHERE l.id=? AND (l.owner_email=? OR EXISTS(SELECT 1 FROM shared_food_members m WHERE m.library_id=l.id AND m.email=? AND m.status='approved')))";
  let mutation;
  if(r.kind==='review'){
   mutation=db.prepare('UPDATE shared_food_members SET status=? WHERE library_id=? AND request_id=? AND change_seq=? AND EXISTS(SELECT 1 FROM shared_food_libraries WHERE id=? AND owner_email=?)')
    .bind(r.prior,r.library,r.target,Number(r.after_stamp),r.library,account);
  }else{
   const where=" WHERE library_id=? AND id=? AND contributor_email=? AND revision||':'||updated_at=? AND "+member;
   const args=[r.library,r.target,account,r.after_stamp,r.library,account,account];
   mutation=r.prior===null?db.prepare('DELETE FROM shared_food_items'+where).bind(...args):
    db.prepare('UPDATE shared_food_items SET value=?,revision=lower(hex(randomblob(32))),updated_at=?'+where).bind(r.prior,new Date().toISOString(),...args);
  }
  await db.batch([mutation,db.prepare('UPDATE assistant_shared_receipts SET undone=1,prior=NULL WHERE job=? AND changes()=1').bind(draft.id)]);
  const done=await db.prepare('SELECT undone FROM assistant_shared_receipts WHERE job=?').bind(draft.id).first('undone');
  if(!done)return conflict();
  r.undone=1;
 }
 return Response.json({ok:true,location:moduleInfo[draft.action.kind].location,undo:!r.undone,restored:!!r.undone});
}

export async function undoLinked(db:D1Database,draft:ModuleDraft,raw:string){
 const {editUndo:r}=JSON.parse(raw);
 if(!r?.before)return conflict();
 const job=draft.id, stamp=crypto.randomUUID();
 const mark="UPDATE private_assistant_jobs SET result=json_set(result,'$.editUndo.undoneAt',?) WHERE id=? AND json_extract(result,'$.editUndo.undoneAt') IS NULL";
 if(!r.undoneAt){
  if(draft.action.kind==='subscriptionPayment'){
   await db.batch([
    db.prepare(`UPDATE finance_subscriptions SET due_date=?,revision=revision+1,write_id=? WHERE id=? AND write_id=? AND revision=?
     AND EXISTS(SELECT 1 FROM finance_entries WHERE id=? AND subscription_id=? AND scheduled_date=? AND write_id=? AND revision=0)`)
     .bind(r.before.due,stamp,r.subscription,job,r.revision+1,job,r.subscription,r.before.due,job),
    db.prepare('DELETE FROM finance_entries WHERE id=? AND changes()=1').bind(job),
    db.prepare(mark+' AND changes()=1').bind(Date.now(),job),
   ]);
  }else if(draft.action.kind==='sharedFoodImport'){
   const preset=draft.action.itemKind==='preset',table=preset?'meal_presets':'favorite_foods',column=preset?'value':'food';
   await db.batch([db.prepare(`DELETE FROM ${table} WHERE id=? AND created_at=? AND ${column}=?${preset?'':" AND NOT EXISTS(SELECT 1 FROM food_portions WHERE food_id="+table+".id)"} `).bind(job,r.before.created,r.before.value),
    db.prepare(mark+' AND changes()=1').bind(Date.now(),job)]);
  }else{
   const rows=JSON.stringify(r.before);
   const approved="EXISTS(SELECT 1 FROM private_assistant_jobs WHERE id=? AND json_extract(result,'$.undoAttempt')=?)";
   await db.batch([
    db.prepare(mark.replace("'$.editUndo.undoneAt',?","'$.editUndo.undoneAt',?,'$.undoAttempt',?")+
     " AND (SELECT count(*) FROM json_each(?) j JOIN travel_visits v ON v.id=json_extract(j.value,'$.id') AND v.revision=json_extract(j.value,'$.revision') AND v.write_id=?)=?")
     .bind(Date.now(),stamp,job,rows,r.stamp,r.before.length),
    db.prepare("UPDATE travel_visits AS v SET plan_id=json_extract(j.value,'$.priorPlan'),plan_stop_id=NULL,write_id=?,revision=revision+1 FROM json_each(?) j WHERE v.id=json_extract(j.value,'$.id') AND json_extract(j.value,'$.existing')=1 AND "+approved).bind(stamp,rows,job,stamp),
    db.prepare("DELETE FROM travel_visits WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?) WHERE json_extract(value,'$.existing')=0) AND "+approved).bind(rows,job,stamp),
    db.prepare('DELETE FROM travel_places WHERE id IN (SELECT value FROM json_each(?)) AND NOT EXISTS(SELECT 1 FROM travel_visits WHERE place_id=travel_places.id) AND '+approved).bind(JSON.stringify(r.places??[]),job,stamp),
   ]);
  }
 }
 const done=await db.prepare("SELECT json_extract(result,'$.editUndo.undoneAt') AS done FROM private_assistant_jobs WHERE id=?").bind(job).first('done');
 return done?Response.json({ok:true,restored:true,undo:false,location:draft.recordEditTarget?.location??moduleInfo[draft.action.kind].location}):conflict();
}
