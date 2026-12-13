import { setTimeout as delay } from 'node:timers/promises';
import { processPrivateAssistant } from './private-assistant.mjs';
import { readJson } from './providers.mjs';

export function createSiteClient(site, fetcher = fetch) {
  return async (action, data) => {
    const response = await fetcher(new URL('/api/bridge/' + action, site.url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { authorization: `Bearer ${site.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    }).catch(() => { throw Error('site_unreachable'); });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw Error(`site_http_${response.status}`);
    }
    return readJson(response, 3 * 1024 * 1024).catch(() => { throw Error('invalid_site_response'); });
  };
}

export async function runBridge({ cloud, infer, primary, pollMs, once, signal, report }) {
  const capabilities = {
    privateAssistantVersion: 1, assistantWorkflowVersion: 1, assistantFitnessVersion: 1,
    assistantModulesVersion: 1, assistantAttachmentsVersion: Number(primary.images),
  };
  let available = false;
  let nextHeartbeat = 0;
  let activeHeartbeat;
  const heartbeat = () => {
    activeHeartbeat ??= cloud('heartbeat', { ready: true, ...capabilities }).then(() => {
      available = true;
      nextHeartbeat = Date.now() + 25000;
    }).catch(error => {
      available = false;
      report(error.message);
    }).finally(() => { activeHeartbeat = undefined; });
    return activeHeartbeat;
  };
  const timer = once ? null : setInterval(() => {
    if (Date.now() >= nextHeartbeat) void heartbeat();
  }, 5000);
  try {
    do {
      if (signal?.aborted) break;
      if (Date.now() >= nextHeartbeat) await heartbeat();
      let handled = false;
      if (available) {
        try {
          handled = await processPrivateAssistant({
            ...capabilities, cloud, model: primary.model,
            localCall: async (_path, { input }) => {
              try {
                let usage;
                const result=await infer(input,entry=>{usage=entry});
                return {...result,...(usage?{usage}:{})};
              }
              catch (error) {
                report(error.name === 'InferenceError' ? error.code : 'inference_failed');
                throw error;
              }
            },
          });
        } catch (error) {
          if (once) throw error;
          report(error.message);
        }
      } else if (once) {
        throw Error('site_heartbeat_failed');
      }
      if (!once && !handled) {
        await delay(pollMs, undefined, { signal }).catch(error => {
          if (!signal?.aborted) throw error;
        });
      }
    } while (!once);
  } finally {
    if (timer) clearInterval(timer);
    await activeHeartbeat;
    if (!once && available) {
      await cloud('heartbeat', { ready: false, ...capabilities }).catch(() => {});
    }
  }
}
