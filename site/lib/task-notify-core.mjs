export const taskChannels = ['ai', 'photo', 'video', 'ocr'];
export function notificationConfig(env) {
  if (!env.TASK_NOTIFY_ORIGIN && !env.TASK_NOTIFY_SECRET) return null;
  const url = new URL(env.TASK_NOTIFY_ORIGIN);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.port || !/^[A-Za-z0-9_-]{43}$/.test(env.TASK_NOTIFY_SECRET ?? '')) throw Error('Invalid task notification configuration');
  return { origin: url.origin, secret: env.TASK_NOTIFY_SECRET };
}
export async function signedNotification(config, channel, action = 'wake') {
  if (!taskChannels.includes(channel) || !['wake', 'probe'].includes(action)) throw Error('Invalid task notification');
  const path = '/notify/' + channel;
  const body = JSON.stringify({ action, timestamp: Date.now(), nonce: crypto.randomUUID() });
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(config.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(path + '\n' + body));
  return new Request(config.origin + path, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Task-Signature': Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('') }, body, signal: AbortSignal.timeout(3000) });
}
export async function contactService(env, channel, action = 'wake', fetcher = fetch) {
  try {
    const config = notificationConfig(env); if (!config) return null;
    const response = await fetcher(await signedNotification(config, channel, action));
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'application/json') { await response.body?.cancel(); return { ok: false, ready: false }; }
    // Bound even an authenticated upstream's response; never follow redirects.
    const reader = response.body?.getReader(); if (!reader) return { ok: false, ready: false };
    let size = 0; const chunks = [];
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 2048) throw Error('Invalid notification response'); chunks.push(value); } }
    finally { await reader.cancel().catch(() => {}); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return { ok: data.ok === true, ready: data.ok === true && data.ready === true, capabilities: data.ok === true ? data.capabilities ?? {} : {} };
  } catch { return { ok: false, ready: false }; }
}

// Runs after the authenticated route has successfully persisted its mutation.
export function mutationChannels(method, path, status) {
  if (status < 200 || status >= 300) return [];
  if (method === 'POST') {
    if (path === '/api/food-labels') return ['ocr','ai'];
    if (path === '/api/nutrition-coach') return ['ai'];
    if (path === '/api/training/ai' || /^\/api\/jobs(?:\/[^/]+)?$/.test(path)) return ['ai', 'photo'];
    if (path === '/api/meals') return ['ai', 'photo'];
    if (path === '/api/records' || path === '/api/photography/photos' || path === '/api/photo-storage/config') return ['photo'];
    if (path === '/api/photography/videos' || /^\/api\/photography\/video-uploads\/[^/]+$/.test(path)) return ['video'];
  }
  if (method === 'PATCH' && path === '/api/photo-storage/config') return ['photo'];
  return [];
}

// Tasks stay in their existing durable queues. A failed notification never
// cancels a task; the five-minute sweep retries only queues with runnable work.
export const recoveryQueries = {
  ai: "SELECT 1 FROM analysis_jobs WHERE (state='queued' AND attempts<3) OR (state='processing' AND lease_until<?) UNION ALL SELECT 1 FROM food_label_jobs WHERE state='ai_queued' AND expires_at>? AND attempts=0 UNION ALL SELECT 1 FROM exercise_jobs WHERE (state='queued' AND attempts<3) OR (state='processing' AND lease_until<?) UNION ALL SELECT 1 FROM nutrition_coach_jobs WHERE (state='queued' OR (state='processing' AND lease_until<?)) AND attempts<2 AND expires_at>? LIMIT 1",
  ocr: "SELECT 1 FROM food_label_jobs WHERE ((state='queued' AND attempts<2) OR (state='processing' AND lease_until<=?)) AND expires_at>? LIMIT 1",
  video: "SELECT 1 FROM photography_video_jobs WHERE (state='queued' AND attempts<3) OR (state='processing' AND lease_until<?) LIMIT 1",
  photo: "SELECT 1 FROM files f WHERE f.cloud_original=1 AND f.archived_at IS NULL AND EXISTS(SELECT 1 FROM photo_storage WHERE id='local' AND archive_enabled=1) AND EXISTS(SELECT 1 FROM records r WHERE r.image_id=f.id) LIMIT 1",
};
export async function recoverNotifications(env, fetcher = fetch, now = Date.now()) {
  if (!notificationConfig(env) || !env.DB) return;
  await Promise.all(taskChannels.map(async channel => {
    const args = channel === 'ai' ? [now, now, now, now, now] : channel === 'ocr' ? [now, now] : channel === 'video' ? [now] : [];
    const query = env.DB.prepare(recoveryQueries[channel]);
    if (await (args.length ? query.bind(...args) : query).first()) await contactService(env, channel, 'wake', fetcher);
  }));
}
