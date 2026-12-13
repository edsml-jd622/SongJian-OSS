import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mealResearchSchema, isPublicSourceUrl } from './meal-research.ts';
const source = { title: '合成品牌营养信息', url: 'https://nutrition.example.com/foods' };
test('research statuses distinguish search, no search and explicit unsupported fallback', () => {
 for (const value of [{ version:1,status:'searched',sources:[source] },{ version:1,status:'searched',sources:[] },{ version:1,status:'not_used',sources:[] },{ version:1,status:'unavailable',sources:[],reason:'unsupported_tool' }]) assert.ok(mealResearchSchema.safeParse(value).success);
 for (const value of [{ version:1,status:'not_used',sources:[source] },{ version:1,status:'unavailable',sources:[] },{ version:1,status:'searched',sources:[source],reason:'unsupported_tool' },{ version:2,status:'searched',sources:[source] },{ version:1,status:'searched',sources:[source],official:true }]) assert.equal(mealResearchSchema.safeParse(value).success,false);
});
test('source links reject unsafe schemes, credentials, local names, IP forms and fragments', () => {
 for (const url of ['javascript:alert(1)','data:text/html,hello','file:///etc/passwd','https://user:pass@example.com/','https://localhost/','https://x.localhost/','http://device.local/','http://service.internal/','https://127.0.0.1/','http://0x7f000001/','http://2130706433/','https://[::1]/','https://10.0.0.1/','https://example.com/#fragment','not a url']) {
  assert.equal(isPublicSourceUrl(url),false,url);
  assert.equal(mealResearchSchema.safeParse({version:1,status:'searched',sources:[{...source,url}]}).success,false,url);
 }
 assert.ok(isPublicSourceUrl(source.url));
});
test('sources have strict bounds and canonical URL duplicates are rejected', () => {
 for (const sources of [Array.from({length:9},(_,i)=>({...source,url:source.url+i})),[source,source],[{...source,title:''}],[{...source,title:'x'.repeat(201)}],[{...source,url:'https://example.com/'+ 'x'.repeat(2048)}],[{...source,url:'https://EXAMPLE.com'},{...source,url:'https://example.com/'}]]) assert.equal(mealResearchSchema.safeParse({version:1,status:'searched',sources}).success,false);
});
