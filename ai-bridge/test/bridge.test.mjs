import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { createSiteClient, runBridge } from '../src/bridge.mjs';
import { readBridgeSite, readConfig } from '../src/config.mjs';
import { createInference } from '../src/providers.mjs';

const input = { question: '合成问题', evidence: { today: '示例' } };
const authToken = 'A'.repeat(43);
const example = { AI_PROVIDER: 'ollama', AI_MODEL: 'test-model' };

test('provider presets and endpoint isolation', () => {
  assert.equal(readConfig(example).primary.url.href, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(readConfig({ ...example, AI_PROVIDER: 'gemini', AI_API_KEY: 'fixture-key' }).primary.url.hostname,
    'generativelanguage.googleapis.com');
  assert.throws(() => readConfig({ ...example, AI_BASE_URL: 'http://example.test/v1' }), /HTTPS/);
  assert.throws(() => readConfig({ ...example, AI_BASE_URL: 'https://user:pass@example.test/v1' }), /credentials/);
  assert.throws(() => readConfig({ ...example, AI_BASE_URL: 'https://example.test/v1' }), /API_KEY/);
  assert.throws(() => readConfig({ ...example, AI_FALLBACK_PROVIDER: 'ollama', AI_FALLBACK_MODEL: 'x' }), /Fallback/);
  assert.throws(() => readBridgeSite({ SONGJIAN_SITE_URL: 'https://example.test/api', SONGJIAN_BRIDGE_TOKEN: authToken }), /origin/);
});

test('OpenAI-compatible accepts only text before enabling images', async () => {
  const config = readConfig({ AI_PROVIDER: 'openai-compatible', AI_MODEL: 'test', AI_BASE_URL: 'https://example.test/v1', AI_API_KEY: 'synthetic-key' });
  let requests = 0;
  const infer = createInference(config, { fetcher: async (url, init) => {
    requests++;
    assert.equal(url.href, 'https://example.test/v1/chat/completions');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.authorization, 'Bearer synthetic-key');
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'test');
    assert.equal(body.messages[0].role, 'system');
    assert.deepEqual(JSON.parse(body.messages[1].content), input);
    return Response.json({ choices: [{ message: { content: '测试成功' } }] });
  } });
  assert.deepEqual(await infer(input), { answer: '测试成功' });
  await assert.rejects(() => infer({ ...input, format: 'public-web-v1' }), /web_search_unavailable/);
  await assert.rejects(() => infer({ ...input, format: 'assistant-attachments-v1', attachments: [{ name: 'a.jpg', images: ['data:image/jpeg;base64,/9j/AAAA'] }] }),
    /images_unavailable/);
  assert.equal(requests, 1);
});

test('Anthropic uses its native Messages envelope and serializes images', async () => {
  const config = readConfig({ AI_PROVIDER: 'anthropic', AI_MODEL: 'test', AI_API_KEY: 'fixture-key', AI_IMAGES: 'true' });
  const infer = createInference(config, { fetcher: async (url, init) => {
    assert.equal(url.href, 'https://api.anthropic.com/v1/messages');
    assert.equal(init.headers['x-api-key'], 'fixture-key');
    assert.ok(init.headers['anthropic-version']);
    assert.equal(init.headers.authorization, undefined);
    const body = JSON.parse(init.body);
    assert.ok(body.system);
    assert.deepEqual(body.messages[0].content[2],
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AAAA' } });
    return Response.json({ content: [{ type: 'thinking' }, { type: 'text', text: '图像结果' }] });
  } });
  assert.deepEqual(await infer({ ...input, format: 'assistant-attachments-v1',
    attachments: [{ name: 'a.jpg', images: ['data:image/jpeg;base64,/9j/AAAA'] }] }), { answer: '图像结果' });
});

test('Codex and Claude Code use their documented result envelopes', async () => {
  const fixtures = {
    codex: [
      { type: 'item.completed', item: { type: 'agent_message', text: '本地结果' } },
      { type: 'turn.completed' },
    ].map(x => JSON.stringify(x)).join('\n'),
    'claude-code': JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '本地结果' }),
  };
  for (const [kind, stdout] of Object.entries(fixtures)) {
    const infer = createInference(readConfig({ AI_PROVIDER: kind, AI_MODEL: 'fixture-model', AI_CLI_CONFIG_DIR: tmpdir() }), {
      cli: async (provider, prompt) => {
        assert.equal(provider.kind, kind);
        assert.ok(prompt.includes('合成问题'));
        return { success: true, stdout };
      },
    });
    assert.deepEqual(await infer(input), { answer: '本地结果' });
  }
});

test('only the configured subscription quota signal can invoke the API fallback', async () => {
  const config = readConfig({
    AI_PROVIDER: 'codex', AI_MODEL: 'test', AI_CLI_CONFIG_DIR: tmpdir(),
    AI_FALLBACK_PROVIDER: 'anthropic', AI_FALLBACK_MODEL: 'test', AI_FALLBACK_API_KEY: 'fixture-key',
  });
  let calls = 0, notifications = 0;
  let code = 'rate_limit_exceeded';
  const infer = createInference(config, {
    onFallback: () => notifications++,
    cli: async () => ({ success: false, stdout: JSON.stringify({ type: 'turn.failed', error: { code } }) }),
    fetcher: async () => {
      calls++;
      return Response.json({ content: [{ type: 'text', text: '备用结果' }] });
    },
  });
  await assert.rejects(() => infer(input), /cli_failed/);
  code = 'usage_limit_reached';
  assert.deepEqual(await infer(input), { answer: '备用结果' });
  assert.equal(calls, 1);
  assert.equal(notifications, 1);
});

test('subscription-specific CLI events are distinct from model text and generic limits', async () => {
  const fallback = { AI_FALLBACK_PROVIDER: 'ollama', AI_FALLBACK_MODEL: 'fixture' };
  const cases = [
    ['codex', { type: 'turn.failed', error: { message: 'You’ve hit your usage limit. Try again later.' } }],
    ['claude-code', { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', errorCode: 'credits_required' } }],
  ];
  for (const [kind, event] of cases) {
    let item = kind === 'codex' ? { type: 'item.completed', item: { type: 'agent_message', text: event.error.message } }
      : { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } };
    const infer = createInference(readConfig({
      AI_PROVIDER: kind, AI_MODEL: 'fixture', AI_CLI_CONFIG_DIR: tmpdir(), ...fallback,
    }), {
      cli: async () => ({ success: false, stdout: JSON.stringify(item) }),
      fetcher: async () => Response.json({ choices: [{ message: { content: '备用结果' } }] }),
    });
    await assert.rejects(() => infer(input), /cli_failed/);
    item = event;
    assert.deepEqual(await infer(input), { answer: '备用结果' });
  }
});

test('real local HTTP from heartbeat and claim through a provider and completion', async t => {
  const events = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    events.push({ path: req.url, auth: req.headers.authorization, data });
    const out = req.url === '/api/bridge/assistant-claim'
      ? { job: { id: 'job', lease_token: 'lease', input } }
      : req.url === '/v1/chat/completions' ? { choices: [{ message: { content: '松间测试' } }] }
        : { ok: true };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const config = readConfig({ ...example, AI_BASE_URL: url + '/v1' });
  const cloud = createSiteClient(readBridgeSite({ SONGJIAN_SITE_URL: url, SONGJIAN_BRIDGE_TOKEN: authToken }));
  await runBridge({ ...config, cloud, infer: createInference(config), once: true,
    report: code => assert.fail(code) });
  assert.deepEqual(events.map(event => event.path), [
    '/api/bridge/heartbeat', '/api/bridge/assistant-claim', '/v1/chat/completions', '/api/bridge/assistant-complete',
  ]);
  assert.equal(events[0].auth, 'Bearer ' + authToken);
  assert.equal(events[0].data.assistantAttachmentsVersion, 0);
  assert.equal(events[0].data.travelDraftVersion, undefined);
  assert.equal(events[2].auth, undefined);
  assert.deepEqual(events[3].data, { id: 'job', leaseToken: 'lease', answer: '松间测试' });
});
