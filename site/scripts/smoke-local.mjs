import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createSiteClient, runBridge } from '../../ai-bridge/src/bridge.mjs';
import { readBridgeSite, readConfig } from '../../ai-bridge/src/config.mjs';
import { createInference } from '../../ai-bridge/src/providers.mjs';

const origin = process.env.SONGJIAN_SMOKE_ORIGIN || 'http://127.0.0.1:8787';
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const token = process.env.SONGJIAN_BRIDGE_TOKEN;
const email = process.env.SONGJIAN_OWNER_EMAIL;
const password = process.env.SONGJIAN_BOOTSTRAP_PASSWORD;
assert.ok(email && password && token, 'Use a fresh local fixture account and bridge token.');
const api = '/api/private-assistant';
const expected = '松间自托管合成测试通过';
const question = '请用一句话解释什么是彩虹';
const provider = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (req.url !== '/v1/chat/completions' || JSON.parse(body.messages[1].content).question !== question) {
    res.writeHead(400).end();
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: expected } }] }));
});
await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
try {
  const call = (path, options) => fetch(origin + path, { redirect: 'manual', ...options });
  assert.equal((await call('/')).status, 200);
  assert.equal((await call('/space')).status, 302);
  assert.equal((await call('/api/records', { headers: {
    'oai-authenticated-user-id': 'owner', 'oai-authenticated-user-email': email,
  } })).status, 403);
  const login = await call('/auth/password/login', {
    method: 'POST', headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  assert.equal((await call('/space', { headers: { cookie } })).status, 200);

  const cloud = createSiteClient(readBridgeSite({ SONGJIAN_SITE_URL: origin, SONGJIAN_BRIDGE_TOKEN: token }));
  await assert.rejects(() => createSiteClient({ url: origin, token: 'B'.repeat(43) })('heartbeat', { ready: true }), /site_http_40[13]/);
  const config = readConfig({ AI_PROVIDER: 'ollama', AI_MODEL: 'fixture', AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1` });
  const run = () => runBridge({ ...config, cloud, infer: createInference(config), once: true, report: line => assert.fail(line) });
  await run();
  const id = randomUUID();
  const queued = await call(api, {
    method: 'POST', headers: { 'content-type': 'application/json', origin, cookie, 'X-Private-Space': 'owner' },
    body: JSON.stringify({ id, question, timeZone: 'UTC' }),
  });
  assert.equal(queued.status, 202, await queued.text());
  await run();
  const status = await call(api + '?id=' + id, { headers: { cookie, 'X-Private-Space': 'owner' } });
  assert.equal(status.status, 200);
  const result = await status.json();
  assert.equal(result.state, 'done');
  assert.equal(result.answer, expected);

  const logout = await call('/signout', { headers: { cookie } });
  assert.equal(logout.headers.get('location'), '/');
  assert.equal((await call('/api/records', { headers: { cookie } })).status, 403);
  await cloud('heartbeat', { ready: false });
  console.log('Local smoke passed: authentication, isolated access, bridge credential, AI queue and logout.');
} finally {
  await new Promise(resolve => provider.close(resolve));
}
