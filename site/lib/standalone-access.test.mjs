import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessConfiguration, accessToken, sanitizedRequest, safeReturnPath, verifyAccessToken } from './standalone-access.mjs';
import { localHttpAllowed } from './website-auth.mjs';
const config = { issuer: 'https://fixture.cloudflareaccess.com', audience: 'a'.repeat(64) };
test('plain HTTP requires an explicitly enabled, matching loopback origin', () => {
 const origin = 'http://127.0.0.1:8787';
 const local = { SONGJIAN_SITE_URL: origin, SONGJIAN_LOCAL_HTTP: '1' };
 assert.equal(localHttpAllowed(new URL(origin + '/login'), local), true);
 assert.equal(localHttpAllowed(new URL(origin), { ...local, SONGJIAN_LOCAL_HTTP: '0' }), false);
 assert.equal(localHttpAllowed(new URL('http://127.0.0.1:8888'), local), false);
 assert.equal(localHttpAllowed(new URL('http://example.test'), { ...local, SONGJIAN_SITE_URL: 'http://example.test' }), false);
});
const now = 1792840000000;
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'fixture', alg: 'RS256', use: 'sig' };
const fetchKeys = async url => { assert.equal(url, config.issuer + '/cdn-cgi/access/certs'); return Response.json({ keys: [jwk] }); };
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
async function sign(changes = {}, head = {}) {
  const payload = { iss: config.issuer, aud: [config.audience], sub: 'synthetic-owner', email: 'owner@example.test', type: 'app', iat: now / 1000 - 60, exp: now / 1000 + 600, ...changes };
  const message = encode({ alg: 'RS256', kid: 'fixture', ...head }) + '.' + encode(payload);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(message));
  return message + '.' + Buffer.from(signature).toString('base64url');
}
test('accepts only pinned, signed, unexpired Access application tokens', async () => {
  assert.deepEqual(await verifyAccessToken(await sign(), config, fetchKeys, now), { id: 'synthetic-owner', email: 'owner@example.test' });
  for (const changes of [{ iss: 'https://attacker.test' }, { aud: ['wrong'] }, { exp: now / 1000 }, { iat: now / 1000 + 100 }, { nbf: now / 1000 + 100 }, { type: 'org' }, { email: null }, { sub: '' }]) assert.equal(await verifyAccessToken(await sign(changes), config, fetchKeys, now), null);
  assert.equal(await verifyAccessToken(await sign({}, { alg: 'none' }), config, fetchKeys, now), null);
  const parts = (await sign()).split('.'); parts[1] = encode({ email: 'forged@example.test' });
  assert.equal(await verifyAccessToken(parts.join('.'), config, fetchKeys, now), null);
  const valid = (await sign()).split('.'); valid[2] = Buffer.alloc(256, 0).toString('base64url');
  assert.equal(await verifyAccessToken(valid.join('.'), config, fetchKeys, now), null);
});
test('configuration fails closed and malformed/unknown tokens cannot fetch arbitrary URLs', async () => {
  for (const domain of ['attacker.test', 'https://fixture.cloudflareaccess.com', 'fixture.cloudflareaccess.com@attacker.test']) assert.equal(accessConfiguration({ ACCESS_TEAM_DOMAIN: domain, ACCESS_AUD: config.audience }), null);
  assert.deepEqual(accessConfiguration({ ACCESS_TEAM_DOMAIN: 'fixture.cloudflareaccess.com', ACCESS_AUD: config.audience }), config);
  assert.equal(await verifyAccessToken(await sign(), null, () => { throw Error('Must not fetch'); }, now), null);
  assert.equal(await verifyAccessToken(await sign({}, { kid: 'unknown' }), config, fetchKeys, now), null);
});
test('anonymous clients cannot spoof Sites identity; signed identity replaces every old header', () => {
  const r = new Request('https://site.test/api/records', { headers: { 'oai-authenticated-user-id': 'forged', 'oai-authenticated-user-email': 'owner@example.test', 'oai-authenticated-user-full-name': 'FORGED', 'cf-access-authenticated-user-email': 'forged' } });
  const anon = sanitizedRequest(r, null); assert.equal(anon.headers.get('oai-authenticated-user-email'), null);
  const owner = sanitizedRequest(r, { id: 'verified', email: 'verified@example.test' });
  assert.equal(owner.headers.get('oai-authenticated-user-id'), 'verified'); assert.equal(owner.headers.get('oai-authenticated-user-email'), 'verified@example.test'); assert.equal(owner.headers.get('oai-authenticated-user-full-name'), null);
  assert.equal(sanitizedRequest(new Request('https://site.test/api/records', { method: 'POST', body: 'data' }), null).method, 'POST');
});
test('cookie ambiguity and open redirect attempts are rejected', () => {
  assert.equal(accessToken(new Request('https://site.test', { headers: { cookie: 'CF_Authorization=a; CF_Authorization=b' } })), null);
  assert.equal(accessToken(new Request('https://site.test', { headers: { cookie: 'CF_Authorization=a' } })), 'a');
  for (const path of ['https://attacker.test', '//attacker.test', '/\\attacker.test', '/signin', '/callback']) assert.equal(safeReturnPath(path), '/space');
  assert.equal(safeReturnPath('/space/photography?tab=series'), '/space/photography?tab=series');
});
