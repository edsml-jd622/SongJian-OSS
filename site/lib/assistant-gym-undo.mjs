import { foodRevision } from './meal-composition';
import { putState, readOpenGymProfile } from './open-gym/server.mjs';

const collections={weightEdit:'bodyweight',workoutEdit:'workouts',routineEdit:'routines'};
const reject=()=>Response.json({error:'这条健身记录已更新，请重新核对。'},{status:409});
function item(state,action,key){
 const matches=(state[collections[action.kind]]??[]).filter(value=>action.kind==='weightEdit'
  ? value.d===action.date&&String(value.t)===key : value.id===key);
 return matches.length===1?matches[0]:null;
}
const fingerprint=(state,entry)=>foodRevision(JSON.stringify([state.unit,state.resetAt??null,entry]));
const owner=(entry,path)=>path.slice(0,-1).reduce((node,key)=>node[key],entry);

// Store only the old scalar values. Array positions are safe to reuse only
// while the complete edited item still matches its committed fingerprint.
export function gymSaveReceipt(jobId,action,key,paths){
 return {jobId,undo:false,async snapshot(previous,current){
  const old=item(previous,action,key),saved=item(current,action,key);
  if(!old||!saved)throw Error('无法确认健身记录。');
  const before=paths.map(path=>{
   const value=owner(old,path)[path.at(-1)];
   return value===undefined?{path}:{path,value};
  });
  return {before,after:await fingerprint(current,saved)};
 }};
}

export async function undoGymEdit(db,draft,snapshot){
 const action=draft.action,key=draft.recordEditTarget?.id;
 const row=await readOpenGymProfile(db);
 if(!row||!key)return reject();
 const state=JSON.parse(row.state),entry=item(state,action,key);
 if(!entry||await fingerprint(state,entry)!==snapshot.after)return reject();
 for(const {path,value} of snapshot.before){
  const node=owner(entry,path),field=path.at(-1);
  if(value===undefined)delete node[field];else node[field]=value;
 }
 const response=await putState(db,{baseRev:row.revision,baseWid:row.write_id,state},{assistantEdit:{
  jobId:draft.id,undo:true,validate(saved){
   const restored=item(saved,action,key);
   return restored&&snapshot.before.every(({path,value})=>owner(restored,path)[path.at(-1)]===value);
  },
 }});
 return response.ok?response:reject();
}
