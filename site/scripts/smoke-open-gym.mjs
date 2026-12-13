import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const origin = process.env.SONGJIAN_SMOKE_ORIGIN || 'http://127.0.0.1:18787';
const endpoint = new URL(origin);
assert.equal(endpoint.origin, origin);
assert.equal(endpoint.hostname, '127.0.0.1', 'Use a disposable loopback instance only.');
const email = 'release-smoke@example.test';
const password = process.env.SONGJIAN_BOOTSTRAP_PASSWORD;
assert.ok(password, 'Set the password of the disposable smoke-test owner.');
async function login() {
  const response = await fetch(origin + '/auth/password/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, 'Disposable owner login');
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0])
    .filter(value => value.split('=')[1]).join('; ');
  assert.ok(cookie, 'Fresh session issued');
  return cookie;
}
const [a,b] = await Promise.all([login(),login()]);
assert.notEqual(a,b,'Two independent sessions');
const api = async (cookie, path, payload) => {
  const response = await fetch(origin + '/api/open-gym/' + path, {
    method: payload ? 'PUT' : 'GET',
    headers: { Cookie: cookie, 'X-Private-Space': 'owner', ...(payload && {'Content-Type':'application/json', Origin:origin}) },
    body: payload && JSON.stringify(payload),
  });
  assert.equal(response.status, 200, 'openGym ' + path + (payload ? ' write' : ' read'));
  return response.json();
};
assert.equal((await api(a,'me')).user.id,'owner');
const page = await fetch(origin + '/open-gym/index.html?space=owner', {headers:{Cookie:a}});
assert.equal(page.status,200,'Browser entry available');
assert.match(await page.text(),/松间训练|songjian-loading/,'Training HTML sent, not a fallback page');
const initial = await api(a,'data');
assert.equal(initial.state,null,'Do not write if a prior state exists; reset your disposable test instance.');
const headers={'X-Private-Space':'owner',Origin:origin};
const records=async cookie=>{
 const res=await fetch(origin+'/api/records',{headers:{...headers,Cookie:cookie}});
 assert.equal(res.status,200);
 return res.json();
};
assert.deepEqual(await records(a),[],'Meals require an empty disposable fixture');
const id = randomUUID();
const now = Date.now();
const state = {
  unit:'kg', routines:[], customEx:[], week:{}, dayPlan:{}, bodyweight:[], lang:'zh',
  workouts:[{id,d:new Date(now).toISOString().slice(0,10),start:now-120000,end:now,
    name:'虚构验收训练',entries:[{id:'0025',sets:[{w:20,r:8,done:true}]}]}],
};
await api(a,'data',{state,baseRev:initial.rev});
const read = await api(b,'data');
assert.equal(read.state.workouts[0].id,id,'Second session saw the saved workout');
assert.equal(read.state.workouts[0].name,state.workouts[0].name);
console.log('Passed: browser entry, independent logins, session A write and session B read.');

const mealId=randomUUID();
const entries=[['燕麦片',45,370,12,62,7],['蓝莓',80,57,0.7,14,0.3],['原味酸奶',150,60,4,6,2]].map(
 ([name,quantity,calories_kcal,protein_g,carbs_g,fat_g])=>({
 id:randomUUID(),foodId:null,quantity,food:{name,version:1,basis:{amount:100,unit:'克'},coverImageId:null,nutrition:{calories_kcal,protein_g,carbs_g,fat_g}}
 }));
const meal={id:mealId,title:'早餐',date:new Date().toISOString().slice(0,10),notes:'演示数据',composition:{version:1,entries,analysisImageIds:[]},analyze:false,aiEnabled:false,editorVersion:2};
const saved=await fetch(origin+'/api/meals',{method:'POST',headers:{...headers,Cookie:a,'Content-Type':'application/json'},body:JSON.stringify(meal)});
assert.ok(saved.ok,'Meal saved: '+saved.status);
assert.ok((await records(b)).some(r=>r.id===mealId&&r.kind==='meal'&&JSON.stringify(r).includes('燕麦片')));
console.log('Passed: synthetic breakfast saved and re-read from a second session.');
