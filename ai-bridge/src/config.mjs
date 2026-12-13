import { isAbsolute } from 'node:path';

const presets = {
  openai: ['chat-completions', 'https://api.openai.com/v1'],
  anthropic: ['anthropic', 'https://api.anthropic.com/v1'],
  gemini: ['chat-completions', 'https://generativelanguage.googleapis.com/v1beta/openai'],
  ollama: ['chat-completions', 'http://127.0.0.1:11434/v1'],
  'openai-compatible': ['chat-completions'],
  codex: ['cli'],
  'claude-code': ['cli'],
};

export function localOrHttps(value, label) {
  let url;
  try { url = new URL(value); } catch { throw Error(`${label} must be an absolute URL`); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.search || url.hash) {
    throw Error(`${label} must use HTTPS or loopback HTTP, with no credentials, query or fragment`);
  }
  return url;
}

function integer(value, label, minimum, maximum, defaultValue) {
  if (value === undefined || value === '') return defaultValue;
  const n = /^[0-9]+$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < minimum || n > maximum) {
    throw Error(`${label} must be between ${minimum} and ${maximum}`);
  }
  return n;
}

function provider(env, prefix) {
  const kind = env[prefix + 'PROVIDER']?.trim();
  if (!Object.hasOwn(presets, kind)) throw Error(`${prefix}PROVIDER must be a supported provider`);
  const [transport, defaultUrl] = presets[kind];
  const model = env[prefix + 'MODEL']?.trim();
  if (!model || !/^[\w][\w./:+@-]{0,159}$/.test(model)) throw Error(`${prefix}MODEL is invalid or missing`);
  const images = env[prefix + 'IMAGES'] || 'false';
  if (!['true', 'false'].includes(images)) throw Error(`${prefix}IMAGES must be true or false`);
  const timeout = integer(env[prefix + 'TIMEOUT_MS'], prefix + 'TIMEOUT_MS', 1000, 90000, 70000);

  if (transport === 'cli') {
    const command = env[prefix + 'CLI_PATH']?.trim() || (kind === 'codex' ? 'codex' : 'claude');
    const configDir = env[prefix + 'CLI_CONFIG_DIR']?.trim();
    if (!isAbsolute(configDir || '')) throw Error(`${prefix}CLI_CONFIG_DIR must be a dedicated absolute path`);
    if ((command !== 'codex' && command !== 'claude' && !isAbsolute(command)) || /\.(cmd|bat|ps1)$/i.test(command)) {
      throw Error(`${prefix}CLI_PATH must name a native executable on PATH or be an absolute executable path`);
    }
    if (env[prefix + 'BASE_URL'] || env[prefix + 'API_KEY'] || images === 'true') {
      throw Error(`${prefix}CLI provider uses its own sign-in and supports text only`);
    }
    return { kind, transport, model, timeout, command, configDir, images: false };
  }

  const url = localOrHttps(env[prefix + 'BASE_URL']?.trim() || defaultUrl, prefix + 'BASE_URL');
  const apiKey = env[prefix + 'API_KEY']?.trim();
  const needsKey = kind !== 'ollama' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (needsKey && !apiKey) throw Error(`${prefix}API_KEY is required`);
  if (apiKey && /\s/.test(apiKey)) throw Error(`${prefix}API_KEY is invalid`);
  url.pathname = url.pathname.replace(/\/+$/, '') + (transport === 'anthropic' ? '/messages' : '/chat/completions');
  return { kind, transport, model, timeout, url, apiKey, images: images === 'true' };
}

export function readConfig(env = process.env) {
  const primary = provider(env, 'AI_');
  const fallbackKeys = Object.keys(env).filter(key => key.startsWith('AI_FALLBACK_') && env[key]);
  const fallback = fallbackKeys.length ? provider(env, 'AI_FALLBACK_') : null;
  if (fallback && (primary.transport !== 'cli' || fallback.transport === 'cli')) {
    throw Error('Fallback must be explicitly configured from a subscription CLI to an API provider');
  }
  return {
    primary, fallback,
    pollMs: integer(env.SONGJIAN_POLL_MS, 'SONGJIAN_POLL_MS', 1000, 30000, 4000),
  };
}

export function readBridgeSite(env = process.env) {
  const url = localOrHttps(env.SONGJIAN_SITE_URL, 'SONGJIAN_SITE_URL');
  if (url.pathname !== '/') throw Error('SONGJIAN_SITE_URL must be the site origin');
  const token = env.SONGJIAN_BRIDGE_TOKEN;
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token || '')) throw Error('SONGJIAN_BRIDGE_TOKEN is invalid or missing');
  return { url, token };
}
