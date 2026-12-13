import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const code=readFileSync('integrations/open-gym/songjian-bootstrap.js','utf8');
const scope='demo',origin='https://demo.invalid';
let receive,changes=0;
const replies=[],parent={postMessage(m,to){assert.equal(to,origin);replies.push(m)}};
const store={S:{restSec:90},user:{id:scope},ready:true,update(fn){changes++;fn(this.S)}};
runInNewContext(code.slice(code.indexOf('function reportRest()')),{
 scope,parent,location:{origin},window:{addEventListener(name,fn){if(name==='message')receive=fn}},
 useStore:{getState:()=>store,subscribe(){}}
});
assert.equal(replies[0].seconds,90);
const send=(extra={},attrs={})=>receive({origin,source:parent,data:{type:'sj-rest-update',scope,seconds:120,expected:90,...extra},...attrs});
send({},{origin:'https://other.invalid'});send({},{source:{}});
send({scope:'other'});send({expected:60});send({type:'sj-rest-read'});
for(const seconds of [-1,901,1.2,null,'90'])send({seconds});
store.ready=false;send();store.ready=true;store.user.id='other';send();store.user.id=scope;
assert.equal(changes,0);assert.equal(store.S.restSec,90);
send();assert.equal(store.S.restSec,120);assert.equal(replies.at(-1).seconds,120);
send({seconds:0,expected:120});assert.equal(store.S.restSec,0);
send({seconds:900,expected:0});assert.equal(store.S.restSec,900);
assert.equal(changes,3);
console.log('Rest timer checks passed');
