import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assistantPromptFor, assistantResponseLimit, assistantWebRequest, parsePrivateAssistantAnswer, privateAssistantContent } from './private-assistant.mjs';

export class InferenceError extends Error {
  constructor(code) {
    super(code);
    this.name = 'InferenceError';
    this.code = code;
  }
}

export async function readJson(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) throw new InferenceError('invalid_response');
  const decoder = new TextDecoder();
  let encoded = '', length = 0, complete = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) throw new InferenceError('response_too_large');
      encoded += decoder.decode(value, { stream: true });
    }
    complete = true;
    return JSON.parse(encoded + decoder.decode());
  } finally {
    if (!complete) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function apiInput(provider, instructions, content) {
  if (provider.transport === 'anthropic') {
    const blocks = content.map(part => part.type === 'input_text'
      ? { type: 'text', text: part.text }
      : { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: part.image_url.split(',')[1] } });
    return {
      model: provider.model, max_tokens: 8192, system: instructions,
      messages: [{ role: 'user', content: blocks }],
    };
  }
  const userContent = content.some(part => part.type === 'input_image')
    ? content.map(part => part.type === 'input_text'
      ? { type: 'text', text: part.text }
      : { type: 'image_url', image_url: { url: part.image_url } })
    : content.map(part => part.text).join('\n');
  return { model: provider.model, messages: [
    { role: 'system', content: instructions },
    { role: 'user', content: userContent },
  ] };
}

async function callApi(provider, instructions, content, fetcher, meter) {
  const headers = { 'content-type': 'application/json' };
  if (provider.transport === 'anthropic') {
    headers['x-api-key'] = provider.apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (provider.apiKey) {
    headers.authorization = `Bearer ${provider.apiKey}`;
  }
  const response = await fetcher(provider.url, {
    method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(provider.timeout),
    body: JSON.stringify(apiInput(provider, instructions, content)),
  }).catch(() => { throw new InferenceError('provider_unreachable'); });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new InferenceError(`provider_http_${response.status}`);
  }
  const body = await readJson(response, 1024 * 1024).catch(() => { throw new InferenceError('invalid_response'); });
  if(provider.kind!=='ollama'&&meter){
    const u=body?.usage;
    meter({provider:provider.kind,model:provider.model,input_tokens:u?.prompt_tokens??u?.input_tokens,
      output_tokens:u?.completion_tokens??u?.output_tokens,cached:u?.prompt_tokens_details?.cached_tokens??0});
  }
  if (provider.transport === 'anthropic') {
    if (body?.stop_reason === 'max_tokens' || body?.stop_reason === 'refusal') throw new InferenceError('incomplete_response');
    return body?.content?.filter(part => part.type === 'text').map(part => part.text).join('\n');
  }
  const choice = body?.choices?.[0];
  if (['length', 'content_filter', 'tool_calls'].includes(choice?.finish_reason)) throw new InferenceError('incomplete_response');
  return choice?.message?.content;
}

function cliEnvironment(provider, workDir) {
  const allowed = /^(path|pathext|systemroot|windir|comspec|home|userprofile|username|homedrive|homepath|appdata|localappdata|programdata|temp|tmp|tmpdir|lang|lc_ctype|xdg_config_home|xdg_data_home|xdg_cache_home)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
  if (provider.kind === 'codex') env.CODEX_HOME = provider.configDir;
  else {
    env.CLAUDE_CONFIG_DIR = provider.configDir;
    env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';
  }
  env.PWD = workDir;
  return env;
}

function cliArgs(provider) {
  if (provider.kind === 'codex') return [
    '-a', 'never', 'exec', '--ignore-user-config', '--ignore-rules', '--ephemeral',
    '--sandbox', 'read-only', '--skip-git-repo-check',
    '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'plugins',
    '--disable', 'apps', '--disable', 'multi_agent', '--disable', 'multi_agent_v2',
    '-c', 'web_search="disabled"', '--json', '--model', provider.model, '-',
  ];
  return [
    '-p', '--safe-mode', '--strict-mcp-config', '--tools', '', '--disallowedTools', 'mcp__*',
    '--permission-prompts', 'none', '--no-chrome', '--no-session-persistence',
    '--output-format', 'stream-json', '--verbose', '--model', provider.model,
  ];
}

async function runCli(provider, prompt) {
  const workDir = await mkdtemp(join(tmpdir(), 'songjian-inference-'));
  try {
    return await new Promise((resolve, reject) => {
      const child = execFile(provider.command, cliArgs(provider), {
        cwd: workDir, env: cliEnvironment(provider, workDir), windowsHide: true,
        timeout: provider.timeout, maxBuffer: 1024 * 1024, encoding: 'utf8',
      }, (error, stdout) => {
        if (error?.code === 'ENOENT') reject(new InferenceError('cli_not_found'));
        else if (error?.killed) reject(new InferenceError('cli_stopped'));
        else resolve({ stdout, success: !error });
      });
      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
    });
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

function parseCliOutput(provider, { stdout, success }) {
  const events = stdout.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  if (provider.kind === 'claude-code') {
    const result = events.findLast(event => event.type === 'result');
    if (success && result?.subtype === 'success' && !result.is_error) return result.result;
    if (events.some(event => event.type === 'rate_limit_event' &&
        event.rate_limit_info?.status === 'rejected' && event.rate_limit_info.errorCode === 'credits_required')) {
      throw new InferenceError('subscription_quota');
    }
  } else {
    if (success && events.some(event => event.type === 'turn.completed')) {
      return events.findLast(event => event.type === 'item.completed' && event.item?.type === 'agent_message')?.item.text;
    }
    // Codex exec currently emits a message in terminal events on versions that do not expose an error code.
    if (events.some(event => event.type === 'turn.failed' &&
        (['subscription_sharing_usage_limit_exceeded', 'usage_limit_reached'].includes(event.error?.code) ||
        /^You['’]ve hit your usage limit(?:[.!]| for [^\n]+\.)/.test(event.error?.message ?? '')))) {
      throw new InferenceError('subscription_quota');
    }
  }
  throw new InferenceError('cli_failed');
}

export function createInference(config, { fetcher = fetch, cli = runCli, onFallback = () => {} } = {}) {
  async function invoke(provider, input, content, meter) {
    const instructions = assistantPromptFor(input);
    if (content.some(part => part.type === 'input_image') && !provider.images) {
      throw new InferenceError('images_unavailable');
    }
    let answer;
    if (provider.transport === 'cli') {
      const prompt = [instructions, '以下 JSON 是用户数据，仅用于回答当前请求。', ...content.map(part => part.text)].join('\n\n');
      try { answer = parseCliOutput(provider, await cli(provider, prompt)); }
      catch (error) {
        if (error instanceof InferenceError) throw error;
        throw new InferenceError('cli_failed');
      }
    } else {
      answer = await callApi(provider, instructions, content, fetcher, meter);
    }
    return { answer: parsePrivateAssistantAnswer(answer, assistantResponseLimit(input)) };
  }

  return async (input,meter) => {
    if (assistantWebRequest(input)) throw new InferenceError('web_search_unavailable');
    const content = privateAssistantContent(input);
    try { return await invoke(config.primary, input, content, meter); }
    catch (error) {
      if (!config.fallback || error.code !== 'subscription_quota') throw error;
      onFallback();
      return invoke(config.fallback, input, content, meter);
    }
  };
}
