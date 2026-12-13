// Portable column validation; reviewed offline adapter baseline 23ed434.
// No filesystem, transport, credentials or source-byte mutation.
import { validOffsetTime } from './health-contract.ts';
const config={sleep_analysis:['Sleep'],step_count:['Steps','count'],active_energy:['Active Calories','kcal'],exercise_time:['Exercise Time','min'],heart_rate:['Heart Rate','count/min'],resting_heart_rate:['Resting Heart Rate','count/min'],body_mass:['Weight','kg'],body_mass_index:['Body Mass Index','count'],heart_rate_variability:['Heart Rate Variability','ms']};
const fields=['format','snapshot_id','run_id','metric','sample_count','query_start','query_end','exported_at','starts','ends','values','units','sources','types'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=code=>{throw new Error(code)};
export const digestBytes=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
function number(v){
 if(typeof v==='string'){
  if(!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(v))fail('numeric_encoding');
  const n=Number(v);if(n===0 && /[1-9]/.test(v.split(/[eE]/)[0]))fail('numeric_underflow');v=n;
 }
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e12)fail('numeric_range');return v;
}
export async function inspectColumns(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>8*1024*1024)fail('snapshot_size');
 if(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)fail('snapshot_encoding');
 let d;try{d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail('snapshot_encoding')}
 if(!d||Array.isArray(d)||Object.keys(d).length!==fields.length||Object.keys(d).some(k=>!fields.includes(k)))fail('snapshot_shape');
 if(d.format!=='songjian.health.columns/1'||typeof d.snapshot_id!=='string'||typeof d.run_id!=='string'||!uuid.test(d.snapshot_id)||!uuid.test(d.run_id)||typeof d.metric!=='string'||!Object.hasOwn(config,d.metric))fail('snapshot_identity');
 if(typeof d.sample_count!=='string'||!/^[1-9][0-9]{0,4}$/.test(d.sample_count)||Number(d.sample_count)>10000)fail('sample_count');
 const n=Number(d.sample_count),wrapped=[];
 // Observed native Set Dictionary Value serializes a one-item column as a
 // scalar, despite the typed [] placeholder. Wrap ONLY explicit N=1 and a
 // permitted scalar; never synthesize an item for null/missing/empty arrays.
 for(const k of ['starts','ends','values','units','sources','types']){
  if(n===1&&!Array.isArray(d[k])&&(typeof d[k]==='string'||k==='values'&&typeof d[k]==='number')){d[k]=[d[k]];wrapped.push(k)}
  if(!Array.isArray(d[k])||d[k].length>10000)fail('column_shape');
 }
 for(const k of ['starts','ends','values'])if(d[k].length!==n)fail('core_cardinality');
 if(![d.query_start,d.query_end,d.exported_at].every(t=>typeof t==='string'&&validOffsetTime(t)))fail('query_time');
 const lo=Date.parse(d.query_start),hi=Date.parse(d.query_end);if(hi<=lo||hi-lo>26*3600000)fail('query_range');
 return {snapshot:d,report:{snapshot_id:d.snapshot_id,run_id:d.run_id,sha256:await digestBytes(bytes),bytes:bytes.length,metric:d.metric,sample_count:n,singleton_columns_wrapped:wrapped,column_counts:Object.fromEntries(['starts','ends','values','units','sources','types'].map(k=>[k,d[k].length]))}};
}
export function parseAlignmentProof(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>4096)fail('alignment_proof_shape');
 let p;try{p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail('alignment_proof_shape')}
 const keys=['format','snapshot_id','run_id','snapshot_sha256','metric','checked_count','checks'];
 // Keep the small v1 profile unchanged. v2 changes only the bounded count;
 // neither version attests Apple origin or permits length-only source pairing.
 const limit=p?.format==='songjian.health.columns.alignment/1'?100:p?.format==='songjian.health.columns.alignment/2'?10000:0;
 if(!p||Array.isArray(p)||Object.keys(p).length!==keys.length||Object.keys(p).some(k=>!keys.includes(k))||!limit||!uuid.test(p.snapshot_id)||!uuid.test(p.run_id)||typeof p.snapshot_sha256!=='string'||!/^([a-f0-9]{64})$/i.test(p.snapshot_sha256)||p.metric!=='step_count'||typeof p.checked_count!=='string'||!/^([1-9][0-9]{0,4})$/.test(p.checked_count)||Number(p.checked_count)>limit||Number(p.checked_count)<2||p.checks!=='all_rows_start_end_value_source')fail('alignment_proof_shape');
 if(p.format==='songjian.health.columns.alignment/2'&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)fail('alignment_proof_shape');
 return p;
}
export async function validateColumns(bytes,alignmentProofs=[]){
 const {snapshot:d,report}=await inspectColumns(bytes),n=Number(d.sample_count),[label,unit]=config[d.metric];
 if(d.types.length!==n||d.types.some(t=>t!==label))fail('type_column');
 if(unit&&(d.units.length!==n||d.units.some(u=>u!==unit)))fail('unit_column');
 // Source order is not established merely by equal lengths. Empty sources
 // mean none returned; a single UNIFORM value is order-independent. Mixed
 // sources remain preserved in the snapshot and cannot yet be zipped.
 if(d.sources.length && (d.sources.length!==n||d.sources.some(s=>typeof s!=='string'||!s.trim()||s.length>200)))fail('source_cardinality_or_value');
 const mixedSources=new Set(d.sources).size>1;
 const proof=alignmentProofs.map(parseAlignmentProof).find(p=>p.snapshot_sha256.toLowerCase()===report.sha256&&p.snapshot_id===d.snapshot_id&&p.run_id===d.run_id&&p.metric===d.metric&&p.checked_count===d.sample_count);
 let skipped=0,previous=-Infinity;const samples=[];
 for(let i=0;i<n;i++){
  const start=d.starts[i],end=d.ends[i];if(![start,end].every(t=>typeof t==='string'&&validOffsetTime(t)))fail('sample_time');
  const instant=Date.parse(start);if(instant<previous)fail('start_order');previous=instant;
  if(instant<Date.parse(d.query_start)||instant>Date.parse(d.query_end))fail('sample_range');
  const s={metric:d.metric,start_time:start,end_time:end};
  if(d.metric==='sleep_analysis'){
   if(typeof d.values[i]!=='string'||!d.values[i].trim()||d.values[i].length>100)fail('sleep_stage');s.stage=d.values[i];
  }else{s.value=number(d.values[i]);s.unit=unit}
  if(d.sources.length&&(!mixedSources||proof))s.source=d.sources[i];
  if(Date.parse(end)<instant||(d.metric==='sleep_analysis'&&Date.parse(end)===instant))fail('sample_duration');
  if(instant===Date.parse(d.query_end)){skipped++;continue} // retain snapshot
  samples.push(s);
 }
 if(mixedSources&&!proof)fail('source_alignment_required');
 return {report:{...report,approved:true,source_alignment:proof?'all_rows_phone_proof':d.sources.length?'uniform':'none_returned',prepared_samples:samples.length,skipped_end_boundary:skipped},samples,query:{start:d.query_start,end:d.query_end},exported_at:d.exported_at};
}
