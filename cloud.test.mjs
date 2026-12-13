import test from 'node:test';
import assert from 'node:assert/strict';
import {layout,configs,nextSize} from './cloud.mjs';
import {readFileSync} from 'node:fs';
const read=file=>JSON.parse(readFileSync(file));
test('slot bounds and no shrinking',()=>{
 for(const n of [-1,63,1.1])assert.throws(()=>layout(n));
 assert.equal(nextSize(3,1,1,6),3);
 assert.equal(nextSize(3,3,4,5),5);
 assert.throws(()=>nextSize(1,2,1,5));
 assert.throws(()=>nextSize(1,1,1,NaN));
});
test('openGym shares only business bindings',()=>{
 const {main,gym}=configs(read('site/wrangler.jsonc'),read('site/wrangler.open-gym.jsonc'),{name:'demo',slots:2,resources:{},vars:{}});
 assert.equal(main.services[0].service,gym.name);
 assert.deepEqual(gym.d1_databases.map(x=>x.binding),['DB','SPACE_INVITE_01_DB','SPACE_INVITE_02_DB']);
 assert.equal(JSON.parse(gym.vars.OPEN_GYM_SPACES)['invite-02'].bucket,'SPACE_INVITE_02_BUCKET');
 assert.equal(main.d1_databases.length,5);
});
