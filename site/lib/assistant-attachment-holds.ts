import { removePrivateFiles } from './private-file-storage';

const leaseMs=15*60*1000;
export async function withAttachmentWrite(db:D1Database,prefix:string,work:(token:string)=>Promise<Response>){
 const now=Date.now(),token=crypto.randomUUID();
 const lock=await db.prepare(`INSERT INTO assistant_attachment_holds(prefix,token,state,expires) VALUES(?,?,'writing',?)
  ON CONFLICT(prefix) DO UPDATE SET token=excluded.token,state='writing',expires=excluded.expires
  WHERE state='writing' AND expires<=?`).bind(prefix,token,now+leaseMs,now).run();
 if(!lock.meta.changes)return Response.json({error:'附件正在处理或记录已删除，请刷新后重试。'},{status:409});
 try{return await work(token);}
 finally{await db.prepare("DELETE FROM assistant_attachment_holds WHERE prefix=? AND token=? AND state='writing'").bind(prefix,token).run();}
}

export async function cleanAttachmentHolds(db:D1Database,bucket:R2Bucket){
 const now=Date.now();
 const {results}=await db.prepare("SELECT prefix FROM assistant_attachment_holds WHERE state IN ('held','cleaning') AND expires<=? ORDER BY expires LIMIT 8").bind(now).all<{prefix:string}>();
 for(const {prefix} of results){
  const token=crypto.randomUUID();
  const claim=await db.prepare("UPDATE assistant_attachment_holds SET state='cleaning',token=?,expires=? WHERE prefix=? AND expires<=? AND state IN ('held','cleaning')").bind(token,now+leaseMs,prefix,now).run();
  if(!claim.meta.changes)continue;
  await removePrivateFiles(bucket,prefix);
  await db.prepare("DELETE FROM assistant_attachment_holds WHERE prefix=? AND token=?").bind(prefix,token).run();
 }
 await db.prepare("DELETE FROM assistant_attachment_holds WHERE state='writing' AND expires<=?").bind(now).run();
}
