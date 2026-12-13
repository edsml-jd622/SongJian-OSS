// Internal context, set only by the authorized module-action handler.
const writes=new WeakMap<Request,string>();
export function assistantWrite(request:Request,id:string){writes.set(request,id);return request;}
export const assistantWriteId=(request:Request)=>writes.get(request);
export const applied=(db:D1Database,id:string,snapshot:unknown)=>db.prepare("UPDATE private_assistant_jobs SET result=json_set(result,'$.appliedAt',?,'$.editUndo',json(?)) WHERE id=? AND json_extract(result,'$.appliedAt') IS NULL AND changes()=1").bind(Date.now(),JSON.stringify(snapshot),id);
