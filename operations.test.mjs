import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('local snapshots verify content, reject overwrite and detect corruption',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'songjian-ops-'));
 try{
  const tool=join(tmp,'app/manage.mjs'),state=join(tmp,'app/site/.wrangler/state');
  mkdirSync(state,{recursive:true});
  copyFileSync(new URL('./manage.mjs',import.meta.url),tool);
  writeFileSync(join(tmp,'app/site/wrangler.jsonc'),'{}');
  const file=join(state,'data.sqlite');
  writeFileSync(file,'demo');
  const run=op=>spawnSync(process.execPath,[tool,op,join(tmp,'app-snapshot')]).status;
  assert.equal(run('backup'),0);
  assert.notEqual(run('backup'),0);
  assert.notEqual(run('restore'),0);
  rmSync(state,{recursive:true});
  assert.equal(run('restore'),0);
  assert.equal(readFileSync(file,'utf8'),'demo');
  rmSync(state,{recursive:true});
  writeFileSync(join(tmp,'app-snapshot/state/data.sqlite'),'changed');
  assert.notEqual(run('restore'),0);
  assert.notEqual(run('deploy'),0);
 } finally {rmSync(tmp,{recursive:true,force:true})}
});
