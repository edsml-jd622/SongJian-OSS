import {assistantPromptFor,privateAssistantContent,assistantWebRequest,assistantResponseLimit} from '../../ai-bridge/src/private-assistant.mjs';
// All amounts in integer micro-USD. Never store a request or response body.
export function routeMode(env,online){
 if(!env.OPENAI_DIRECT_KEY)return null;
 if(env.API_CHAT_MODE==='direct')return 'direct';
 if(env.API_CHAT_MODE==='fallback'&&!online)return 'offline';
 return null;
}
export function tokenCost(usage){
 const input=usage?.input_tokens,output=usage?.output_tokens,cached=usage?.input_tokens_details?.cached_tokens??0;
 if(![input,output,cached].every(n=>Number.isSafeInteger(n)&&n>=0)||cached>input)return null;
 return Math.ceil((input-cached)*.75+cached*.075+output*4.5);
}
export async function setLimits(db,space,daily,monthly){
 if(![daily,monthly].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000000))throw Error('Invalid budget');
 await db.prepare('INSERT OR REPLACE INTO api_limits(space,daily,monthly) VALUES(?,?,?)').bind(space,daily,monthly).run();
}
export async function reserve(db,space,id,kind,reason,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7)+'-01';
 const voice=kind==='voice',hold=voice?34000:kind==='chat'?55000:250000;
 const result=await db.prepare(`INSERT INTO api_costs(id,space,day,kind,reason,model,held,state,created)
 SELECT ?,?,?,?,?,?,?,'pending',?
 WHERE EXISTS(SELECT 1 FROM api_limits WHERE space='*')
 AND NOT EXISTS(SELECT 1 FROM api_limits l WHERE l.space IN ('*',?) AND (
 l.daily < ?+coalesce((SELECT sum(coalesce(micros,held)) FROM api_costs c WHERE c.kind<>'relay' AND c.day=? AND (l.space='*' OR l.space=c.space)),0)
 OR l.monthly < ?+coalesce((SELECT sum(coalesce(micros,held)) FROM api_costs c WHERE c.kind<>'relay' AND c.day>=? AND c.day<=? AND (l.space='*' OR l.space=c.space)),0)))
 ON CONFLICT(id) DO NOTHING`).bind(id,space,day,kind,reason,voice?'gpt-live-transcribe':'gpt-5.4-mini',hold,now,space,hold,day,hold,month,day).run();
 return !!result.meta.changes;
}
export async function settle(db,id,cost,state='done'){
 if(cost!==null&&(!Number.isSafeInteger(cost)||cost<0))throw Error('Invalid estimate');
 await db.prepare("UPDATE api_costs SET micros=?,state=? WHERE id=? AND state='pending'").bind(cost,state,id).run();
}
export async function report(db,space,now=Date.now()){
 const day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7)+'-01';
 const [byDay,limits,recent]=await db.batch([
 db.prepare(`SELECT day,kind,count(*) calls,sum(coalesce(micros,0)) cost,sum(micros IS NULL) missing,sum(CASE WHEN micros IS NULL THEN held ELSE 0 END) held FROM api_costs WHERE day BETWEEN ? AND ? AND (?='*' OR space=?) GROUP BY day,kind ORDER BY day DESC`).bind(month,day,space,space),
 db.prepare("SELECT * FROM api_limits WHERE space IN ('*',?)").bind(space),
 db.prepare("SELECT space,kind,reason,model,micros,state,created FROM api_costs WHERE day BETWEEN ? AND ? AND (?='*' OR space=?) ORDER BY created DESC LIMIT 10").bind(month,day,space,space)]);
 return {day,rows:byDay.results,limits:limits.results,recent:recent.results};
}
export async function directAnswer(env,space,job,reason,fetcher=fetch){
 const db=env.AUTH_DB,id=space+':chat:'+job.id;
 const content=privateAssistantContent(job.input);
 const search=assistantWebRequest(job.input),format=job.input.format;
 const kind=search?'search':format==='assistant-attachments-v1'?'attachment':format?'task':'chat';
 if(!space||!db||!env.OPENAI_DIRECT_KEY||(!format&&Buffer.byteLength(JSON.stringify(job.input))>48000))throw Error('Unavailable');
 if(!await reserve(db,space,id,kind,reason))throw Error('Budget');
 try{
  const response=await fetcher('https://api.openai.com/v1/responses',{method:'POST',redirect:'error',signal:AbortSignal.timeout(23000),
   headers:{Authorization:'Bearer '+env.OPENAI_DIRECT_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({model:'gpt-5.4-mini',store:false,max_output_tokens:format?10000:3000,
    instructions:assistantPromptFor(job.input),input:[{role:'user',content}],
    ...(search?{tools:[{type:'web_search'}],tool_choice:'required',max_tool_calls:1,include:['web_search_call.action.sources']}:{})})});
  if(!response.ok)throw Error('Provider');
  const result=await response.json();
  const parts=result.output?.filter(x=>x.type==='message').flatMap(x=>x.content).filter(x=>x.type==='output_text')||[];
  const answer=parts.map(x=>x.text).join('').trim();
  const calls=result.output?.filter(x=>x.type==='web_search_call')||[];
  const urls=new Map();
  for(const src of [...parts.flatMap(x=>x.annotations||[]),...calls.flatMap(x=>x.action?.sources||[])]){
   try{
    const url=new URL(src.url);
    if(url.protocol==='https:'&&!url.username&&!url.password&&url.href.length<=2048&&!urls.has(url.href))urls.set(url.href,{url:url.href,title:String(src.title||url.hostname).slice(0,200)});
   }catch{}
  }
  const ok=!!answer&&result.status==='completed'&&answer.length<=assistantResponseLimit(job.input)&&(!search||!!urls.size);
  const estimate=tokenCost(result.usage);
  await settle(db,id,estimate===null||calls.length?null:estimate,ok?'done':'failed');
  if(!ok)throw Error('No output');
  if(search)job.research={version:1,status:'searched',sources:[...urls.values()].slice(0,8)};
  return answer;
 }catch{await settle(db,id,null,'failed');throw Error('Direct request failed')}
}

export async function relayCost(db,space,lease,usage,now=Date.now()){
 if(!space||!usage||typeof usage.model!=='string'||!/^[-a-zA-Z0-9_./:+]{1,160}$/.test(usage.model))return;
 const rate=usage.provider==='openai'&&usage.model==='gpt-5.4-mini'?tokenCost({...usage,input_tokens_details:{cached_tokens:usage.cached}}):null;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(lease));
 const id='relay:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 await db.prepare("INSERT OR IGNORE INTO api_costs(id,space,day,kind,reason,model,held,micros,state,created) VALUES(?,?,?,'relay','relay',?,0,?,'done',?)")
 .bind(id,space,new Date(now).toISOString().slice(0,10),usage.model,rate,now).run();
}
