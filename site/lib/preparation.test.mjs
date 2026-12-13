import assert from 'node:assert/strict';
import test from 'node:test';
import {preparation,scale,asksPreparation,answerPreparation} from './preparation.ts';
const p={main:'鸡腿肉',grams:500,method:'冷藏',rows:[{name:'生抽',amount:20,unit:'g'},{name:'胡椒',amount:2,unit:'克'}]};
const f={name:'腌制鸡腿肉',preparations:[p]};
test('scale from original, including fractional weights',()=>{
 assert.deepEqual(scale(p,800).map(r=>r.display),['32','3.2']);
 assert.equal(scale(p,823)[0].display,'32.92');
 assert.equal(scale(p,0).length,0);
 assert.equal(preparation.safeParse({...p,rows:[]}).success,false);
});
test('assistant uses personal recipe without writing',()=>{
 const q='今天有 823 克鸡腿肉，按我之前的配方怎么腌';
 assert(asksPreparation(q));
 assert.match(answerPreparation(q,[f]),/生抽 32.92 g/);
 assert.match(answerPreparation('0.8公斤鸡腿肉怎么腌',[f]),/32 g/);
 assert.match(answerPreparation(q,[f,{...f,name:'辣鸡腿肉'}]),/多个配方/);
 assert(!asksPreparation('记录腌制鸡腿肉，按配方'));
 assert.equal(answerPreparation('牛肉怎么腌',[f]),undefined);
});
