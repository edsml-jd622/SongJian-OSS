import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {reserve,report,settle,setLimits,routeMode,tokenCost,relayCost,directAnswer} from './api-costs.mjs';
import {manageMembers} from './member-controls.mjs';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 const migrations=new URL('../auth-migrations/',import.meta.url);
 for(const name of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(name,migrations),'utf8'));
 const db={
  prepare(query){
   const statement=sql.prepare(query);
   let args=[];
   return {bind(...v){args=v;return this},first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>({meta:statement.run(...args)})};
  },
  batch(items){
   sql.exec('BEGIN');
   try{const result=items.map(s=>s.all());sql.exec('COMMIT');return result}
   catch(e){sql.exec('ROLLBACK');throw e}
  }
 };

 return db;
}
test('disabled until configured; reservations enforce user, site, day and month',async()=>{
 const db=fixture(),now=Date.UTC(2026,11,13);
 const add=(space,id,time=now)=>reserve(db,space,id,'chat','direct',time);
 assert.equal(await add('a','a'),false);
 await setLimits(db,'*',110000,110000);
 await setLimits(db,'a',55000,55000);
 assert.deepEqual(await Promise.all([add('a','1'),add('a','2'),add('b','3'),add('c','4')]),[true,false,true,false]);
 assert.equal(await add('a','5',now+86400000),false);
 await settle(db,'1',0);await settle(db,'1',999);
 assert.equal(await add('a','1'),false);
 assert.equal(await add('a','6'),true);
 assert.equal(await add('a','7',Date.UTC(2027,0,1)),true);
 const r=await report(db,'*',now);
 assert.equal(r.rows[0].held,110000);assert.equal(r.rows[0].cost,0);
 assert.equal((await report(db,'a',now)).recent.length,2);
 assert.equal((await report(db,'a',Date.UTC(2027,0,1))).recent.length,1);
});
test('members cannot read global costs or change budgets',async()=>{
 const env={AUTH_DB:fixture(),SPACE_CONTROLS:'1'};
 for(const save of [true,false]){
 const status=await manageMembers({env,session:{space_id:'guest'},spaces:[{id:'guest',owner:false}],json:(_,s)=>s,data:{action:'costs',target:'*',save}});
 assert.equal(status,403);
 }
});
test('OpenAI usage and absent usage are distinct; model input never goes to ledger',async()=>{
 const db=fixture(),env={OPENAI_DIRECT_KEY:'example',AUTH_DB:db,API_CHAT_MODE:'fallback'};
 assert.equal(routeMode(env,true),null);assert.equal(routeMode(env,false),'offline');
 assert.equal(routeMode({...env,API_CHAT_MODE:'direct'},true),'direct');
 assert.equal(tokenCost({input_tokens:100,output_tokens:10,input_tokens_details:{cached_tokens:20}}),107);
 assert.equal(tokenCost({}),null);
 await setLimits(db,'*',200000,200000);
 const job={id:'one',input:{evidence:{},question:'sensitive phrase'}};
 let calls=0;
 const mock=async()=>{calls++;return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'hello'}]}]})};
 assert.equal(await directAnswer(env,'owner',job,'quota',mock),'hello');
 await assert.rejects(directAnswer(env,'owner',job,'quota',mock));
 assert.equal(calls,1);
 const r=await report(db,'*');assert.equal(r.rows[0].missing,1);
 assert.ok(!JSON.stringify(r).includes('sensitive phrase'));
 await assert.rejects(directAnswer(env,'owner',{...job,id:'two'},'offline',async()=>{throw Error()}));
 assert.equal((await report(db,'*')).rows[0].held,110000);
});

test('a completed paid request releases its hold and records only estimated cost',async()=>{
 const db=fixture();await setLimits(db,'*',56000,56000);
 const env={AUTH_DB:db,OPENAI_DIRECT_KEY:'synthetic'};
 const answer=await directAnswer(env,'owner',{id:'job',input:{evidence:{},question:'sample'}},'direct',async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(JSON.parse(options.body).store,false);
  return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:10},output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]});
 });
 assert.equal(answer,'OK');
 const r=await report(db,'owner');
 assert.equal(r.rows[0].cost,120);assert.equal(r.rows[0].held,0);
 assert.equal(await reserve(db,'owner','second','chat','direct'),true);
});

test('relay retries count once without consuming direct limits',async()=>{
 const db=fixture();await setLimits(db,'*',55000,55000);
 const usage={provider:'openai',model:'gpt-5.4-mini',input_tokens:100,output_tokens:10,cached:0};
 for(let i=0;i<2;i++)await relayCost(db,'owner','lease',usage);
 const r=await report(db,'owner');
 assert.equal(r.rows[0].cost,120);
 assert.equal(await reserve(db,'owner','fresh','chat','direct'),true);
});

test('direct attachments, structured jobs and deduplicated search citations',async()=>{
 const db=fixture();await setLimits(db,'*',2000000,2000000);
 for(const format of ['assistant-attachments-v1','assistant-workflow-v1','public-web-v1']){
  const job={id:format,input:{question:'sample',format,evidence:{}}};
  if(format==='assistant-attachments-v1')job.input.attachments=[{name:'sample.jpg',images:['data:image/jpeg;base64,/9j/AA==']}];
  const answer=await directAnswer({AUTH_DB:db,OPENAI_DIRECT_KEY:'synthetic'},'owner',job,'direct',async(_,options)=>{
   const req=JSON.parse(options.body);
   if(job.input.attachments)assert.ok(req.input[0].content.some(x=>x.type==='input_image'));
   const output=[{type:'message',content:[{type:'output_text',text:'{}'}]}];
   if(format==='public-web-v1'){
    assert.equal(req.tools[0].type,'web_search');
    output.push({type:'web_search_call',action:{sources:[{url:'https://example.test'},{url:'https://example.test/'},{url:'http://example.test'}]}});
   }
   return Response.json({status:'completed',output,usage:{input_tokens:100,output_tokens:10}});
  });
  assert.equal(answer,'{}');
  if(format==='public-web-v1')assert.equal(job.research.sources.length,1);
 }
});
