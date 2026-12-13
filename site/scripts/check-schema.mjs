import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
for(const dir of ['drizzle','auth-migrations','shared-food-migrations']){
 const db=new DatabaseSync(':memory:');
 const folder=new URL('../'+dir+'/',import.meta.url);
 const migrations=readdirSync(folder).filter(f=>f.endsWith('.sql')).sort();
 if(dir==='drizzle'){
  const latest=migrations.at(-1).split('_')[0];
  for(const [file,prefix] of [['README.md','迁移到 '],['README.en.md','migrations through ']]){
   const guide=readFileSync(new URL('../../'+file,import.meta.url),'utf8');
   assert.ok(guide.includes(prefix+latest),file+' must document migration '+latest);
  }
 }
 for(const file of migrations)db.exec(readFileSync(new URL(file,folder),'utf8'));
 assert.equal(db.prepare('pragma integrity_check').get().integrity_check,'ok');
 assert.equal(db.prepare('pragma foreign_key_check').all().length,0);
 console.log(dir,migrations.length,'migrations passed');
 db.close();
}
