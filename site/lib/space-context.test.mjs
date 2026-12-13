import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredSpaces, currentSpace, runWithSpace, scopedEnvironment, spaceForIdentity } from './space-context.mjs';
import { installSpaceFetch } from './space-session-client.mjs';

function fixture() {
 const member = { id: 'friend-01', email: 'friend@example.test', database: 'SPACE_FRIEND_DB', bucket: 'SPACE_FRIEND_BUCKET' };
 return { member, env: { SONGJIAN_OWNER_EMAIL: 'owner@example.test', DB: { prepare() {} }, BUCKET: { get() {} }, SPACE_FRIEND_DB: { prepare() {} }, SPACE_FRIEND_BUCKET: { get() {} }, PRIVATE_SPACE_MEMBERS: JSON.stringify([member]) } };
}
test('invitations require distinct, valid bindings and exact email membership', () => {
 const { env, member } = fixture(), spaces = configuredSpaces(env);
 assert.equal(spaceForIdentity(spaces, { email: 'FRIEND@EXAMPLE.TEST' }).id, member.id);
 assert.equal(spaceForIdentity(spaces, { email: 'someone@example.test' }), null);
 assert.equal(spaceForIdentity(spaces, null), null);
 for (const change of [{ id: 'owner' }, { id: '' }, { email: env.SONGJIAN_OWNER_EMAIL }, { email: 'bad' }, { database: 'DB' }, { bucket: 'BUCKET' }, { admin: true }]) {
  assert.throws(() => configuredSpaces({ ...env, PRIVATE_SPACE_MEMBERS: JSON.stringify([{ ...member, ...change }]) }));
 }
 assert.throws(() => configuredSpaces({ ...env, SPACE_FRIEND_DB: env.DB }));
 assert.throws(() => configuredSpaces({ ...env, SPACE_FRIEND_BUCKET: env.BUCKET }));
 assert.throws(() => configuredSpaces({ ...env, SPACE_FRIEND_DB: undefined }));
 assert.throws(() => configuredSpaces({ ...env, PRIVATE_SPACE_MEMBERS: JSON.stringify([member, member]) }));
 assert.throws(() => configuredSpaces({ ...env, PRIVATE_SPACE_MEMBERS: 'invalid' }));
 assert.equal(configuredSpaces({ SONGJIAN_OWNER_EMAIL: env.SONGJIAN_OWNER_EMAIL, DB: env.DB, BUCKET: env.BUCKET }).length, 1);
 assert.throws(() => configuredSpaces({ DB: env.DB, BUCKET: env.BUCKET }));
});
test('concurrent requests and asynchronous work preserve isolated DB and R2 bindings', async () => {
 const { env } = fixture(), spaces = configuredSpaces(env), scoped = scopedEnvironment(env);
 await Promise.all(Array.from({ length: 60 }, (_, i) => runWithSpace(spaces[i % 2], async () => {
  await new Promise(resolve => setTimeout(resolve, i % 4));
  assert.equal(currentSpace().id, spaces[i % 2].id);
  assert.equal(scoped.DB, spaces[i % 2].db);
  assert.equal(scoped.BUCKET, spaces[i % 2].bucket);
 })));
 assert.equal(currentSpace(), null);
 assert.equal(scoped.DB, env.DB);
});
test('one tab binds API requests to its rendered account and blocks account remount', async () => {
 const sent = []; let reloads = 0;
 const browser = { location: { href: 'https://example.test/space', origin: 'https://example.test', reload() { reloads++; } }, async fetch(input, init) { sent.push({ input, init }); return new Response('ok'); } };
 installSpaceFetch(browser, 'friend-01'); installSpaceFetch(browser, 'friend-01');
 await browser.fetch('/api/training', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Private-Space': 'owner' }, body: '{}' });
 assert.equal(sent[0].init.headers.get('X-Private-Space'), 'friend-01');
 assert.equal(sent[0].init.headers.get('Content-Type'), 'application/json');
 await browser.fetch(new Request('https://example.test/api/food-labels', { headers: { 'X-OCR-Request-ID': 'fixture' } }));
 assert.equal(sent[1].init.headers.get('X-OCR-Request-ID'), 'fixture');
 await browser.fetch('https://external.test/api/test'); assert.equal(sent[2].init, undefined);
 installSpaceFetch(browser, 'owner'); assert.equal(reloads, 1);
 await assert.rejects(() => browser.fetch('/api/training', { method: 'PUT', body: '{}' }));
 assert.equal(sent.length, 3);
});
