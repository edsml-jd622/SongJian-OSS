export async function appendReceipt(db:D1Database,id:string,meal:string){
 const row=await db.prepare('SELECT meal,undo_stamp,after_detail FROM assistant_append_receipts WHERE id=?').bind(id).first<{meal:string;undo_stamp:string|null;after_detail:string}>();
 if(!row)return null;
 if(row.meal!==meal)return Response.json({error:'草稿已用于另一餐。'},{status:409});
 return Response.json({id:meal,duplicate:true,analysisQueued:!!JSON.parse(row.after_detail||'{}').mealAppendAnalysis,undo:!row.undo_stamp,restored:!!row.undo_stamp});
}
export async function undoAppend(db:D1Database,id:string,meal:string){
 const stamp=crypto.randomUUID();
 const accepted='EXISTS(SELECT 1 FROM assistant_append_receipts WHERE id=? AND meal=? AND undo_stamp=?)';
 const ids=[id,meal,stamp];
 const fields=['image_id','state','attempts','lease_token','lease_until','error','created_at','updated_at'];
 await db.batch([
  db.prepare(`UPDATE assistant_append_receipts AS r SET undo_stamp=? WHERE id=? AND meal=? AND undo_stamp IS NULL AND EXISTS(
   SELECT 1 FROM records WHERE id=r.meal AND kind='meal' AND detail=r.after_detail AND status=r.after_status AND title=r.title AND date=r.date AND image_id IS r.image AND published=r.published AND created_at=r.created)`)
   .bind(stamp,id,meal),
  db.prepare('UPDATE records SET detail=r.before_detail,status=r.before_status FROM assistant_append_receipts r WHERE records.id=r.meal AND r.id=? AND r.meal=? AND r.undo_stamp=?').bind(...ids),
  db.prepare('DELETE FROM analysis_jobs WHERE id=? AND '+accepted).bind(meal,...ids),
  db.prepare(`INSERT INTO analysis_jobs(id,${fields.join(',')}) SELECT meal,${fields.map(f=>"json_extract(before_job,'$."+f+"')").join(',')} FROM assistant_append_receipts WHERE id=? AND meal=? AND undo_stamp=? AND before_job IS NOT NULL`).bind(...ids),
  db.prepare("UPDATE assistant_append_receipts SET before_detail='',after_detail='',before_job=NULL WHERE id=? AND meal=? AND undo_stamp=?").bind(...ids),
 ]);
 const row=await db.prepare('SELECT undo_stamp FROM assistant_append_receipts WHERE id=? AND meal=?').bind(id,meal).first();
 return row?.undo_stamp?Response.json({ok:true,restored:true,undo:false}):Response.json({error:'这餐已发生其他修改，无法撤回追加。'},{status:row?409:404});
}
