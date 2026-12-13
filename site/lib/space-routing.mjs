import { runWithSpace, ownerOnlyPath, ownerSpace, spaceForIdentity } from './space-context.mjs';

const json = (error, status) => Response.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store' } });
const digest = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
let claimCursor = 0;

async function uniqueMatch(spaces, query, args) {
  // Fail closed on duplicate credentials/IDs rather than choosing another user.
  const matches = [];
  for (const space of spaces) if (await space.db.prepare(query).bind(...args).first()) matches.push(space);
  return matches.length === 1 ? matches[0] : null;
}

async function bodyJson(request) {
  if (Number(request.headers.get('content-length')) > 150000) return null;
  const reader = request.clone().body?.getReader(); if (!reader) return null;
  let size = 0; const chunks = [];
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 150000) return null; chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; } finally {
    // This is a tee of the original body. Awaiting cancellation of an oversized
    // clone can wait forever for the untouched original branch to be consumed.
    void reader.cancel().catch(() => {});
  }
}

export async function routeSpaceRequest(request, env, spaces, identity, invoke) {
  const path = new URL(request.url).pathname;
  const owner = ownerSpace(env), member = spaceForIdentity(spaces, identity);
  const call = (space, req = request) => runWithSpace(space, () => invoke(req));
  const tabSpace = request.headers.get('X-Private-Space');
  if (member && tabSpace && tabSpace !== member.id) return json('登录账号已改变，请刷新页面后继续。', 409);

  // These surfaces always use the original bindings AND the original owner gate.
  if (ownerOnlyPath(path)) {
    const publicVideo = ['GET', 'HEAD'].includes(request.method) && /^\/api\/photography\/videos\/[a-f0-9-]+(?:\/poster)?$/.test(path);
    if (member && !member.owner && !path.includes('/bridge/') && !publicVideo) return json('仅站主可管理摄影主页和服务器存储。', 403);
    return call(owner);
  }

  // Public photography remains the owner's site even for a signed-in friend.
  if (!path.startsWith('/space') && !path.startsWith('/api/') && !path.startsWith('/share/')) return call(owner);
  if (/^\/api\/health\/(?:native\/v1\/|columns\/)?probe(?:\/|$)/.test(path)) return call(owner);

  if (path === '/api/photo-editor/worker') return call(owner);

  const bridge = path.match(/^\/api\/(bridge|food-label-bridge)\/([^/]+)$/);
  if (bridge) {
    const [, channel, action] = bridge;
    const expected = channel === 'bridge' ? env.BRIDGE_TOKEN_SHA256 : env.FOOD_LABEL_TOKEN_SHA256;
    const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!expected || !token || await digest(token) !== expected) return call(owner); // Existing route returns its precise auth error.
    const data = await bodyJson(request); if (!data) return json('请求格式无效。', 400);
    const table = channel === 'food-label-bridge' || action.startsWith('label-') ? 'food_label_jobs' : action.startsWith('exercise-') ? 'exercise_jobs' : action.startsWith('assistant-') ? 'private_assistant_jobs' : action.startsWith('coach-') ? 'nutrition_coach_jobs' : 'analysis_jobs';
    const lease = table === 'exercise_jobs' ? 'lease' : 'lease_token';
    if (action === 'heartbeat' && data.id === undefined && data.leaseToken === undefined) {
      for (const space of spaces) { const response = await call(space, request.clone()); if (!response.ok) return response; }
      return Response.json({ ok: true, ...(channel === 'bridge' ? { nutritionCoachVersion:1,exerciseVersion: 1,foodLabelVersion:1,privateAssistantVersion:1,privateAssistantStreaming:1 } : {}) });
    }
    if (action === 'claim' || action === 'exercise-claim' || action === 'label-claim' || action === 'coach-claim' || action === 'assistant-claim') {
      const start = claimCursor++ % spaces.length;
      for (let offset = 0; offset < spaces.length; offset++) {
        const response = await call(spaces[(start + offset) % spaces.length], request.clone());
        if (!response.ok) return response;
        const result = await response.clone().json();
        if (result.job) {
          if(channel==='bridge')return Response.json({...result,space:spaces[(start+offset)%spaces.length].id},{headers:{'Cache-Control':'no-store'}});
          return response;
        }
      }
      return Response.json({ job: null });
    }
    if (typeof data.id !== 'string' || typeof data.leaseToken !== 'string') return json('任务凭据无效。', 400);
    const space = await uniqueMatch(spaces, `SELECT id FROM ${table} WHERE id=? AND ${lease}=?`, [data.id, data.leaseToken]);
    return space ? call(space) : json('任务不存在或租约已失效。', 409);
  }

  // Upload routes authenticate with a device token rather than a browser login.
  // Probe routes remain synthetic and never read a member's records.
  if (/^\/api\/health\/(sync|native\/v1\/sync|columns\/v1\/[^/]+)$/.test(path)) {
    const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!token) return call(owner);
    const space = await uniqueMatch(spaces, 'SELECT id FROM health_devices WHERE token_hash=? AND revoked=0', [await digest(token)]);
    return space ? call(space) : json('健康令牌无效或已撤销。', 401);
  }

  const share = path.match(/^\/(?:share|api\/shared-days)\/([A-Za-z0-9_-]{43})(?:\/|$)/);
  if (share) {
    const space = await uniqueMatch(spaces, 'SELECT id FROM daily_shares WHERE id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)', [share[1], new Date().toISOString()]);
    return space ? call(space) : new Response('Not found', { status: 404 });
  }
  if (path.startsWith('/share/') || path.startsWith('/api/shared-days/')) return new Response('Not found', { status: 404 });

  // Signed-out clients may read only explicitly published owner photography.
  // Member image IDs always resolve exclusively in that member's bucket.
  if (path.startsWith('/api/images/')) {
    const id = path.slice('/api/images/'.length);
    if (member && !member.owner && await owner.db.prepare("SELECT r.id FROM records r,photography_settings p,json_each(p.value,'$.series') a,json_each(a.value,'$.photoIds') photo WHERE p.id='main' AND r.image_id=? AND r.kind='photo' AND r.published=1 AND json_extract(a.value,'$.published')=1 AND photo.value=r.id LIMIT 1").bind(id).first()) return call(owner);
    return call(member ?? owner);
  }
  if (!member) return json('此账号没有私人空间访问权限。', 403);
  if (path.startsWith('/api/') && !['GET', 'HEAD'].includes(request.method) && !member.owner && tabSpace !== member.id) return json('请从自己的私人空间刷新页面后重试。', 409);
  return call(member);
}
