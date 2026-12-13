import { cleanAttachmentHolds } from '../lib/assistant-attachment-holds';
import {cleanAssistantJobs} from '../lib/private-assistant-queue';
import {cleanPhotoStyleJobs} from '../lib/photo-style-queue';
import original from './sites-worker';
import {runPhotoAutoRelease} from '../lib/photo-auto-release';
import { contactService, mutationChannels, recoverNotifications } from '../lib/task-notify-core.mjs';
import {runWithExecutionContext} from 'vinext/shims/request-context';
import type { ConnectorBinding } from '../lib/connector-contract.mjs';
import { accessConfiguration, accessToken, sanitizedRequest, safeReturnPath, verifyAccessToken } from '../lib/standalone-access.mjs';
import {runRoutine} from '../lib/assistant-routines';
import { controls,enabledSpaces,cleanupSpaces } from '../lib/member-controls.mjs';
import { activeSpaces } from '../lib/invite-spaces.mjs';
import { routeSpaceRequest } from '../lib/space-routing.mjs';
import { mobileHost } from '../lib/open-gym-mobile-host.mjs';
import { websiteAuthEnabled, localHttpAllowed, handleWebsiteAuth, websiteIdentity, clearWebsiteSession, cleanWebsiteAuth } from '../lib/website-auth.mjs';
export {DirectVoice} from '../lib/direct-voice';
export { PasswordHasher } from '../lib/password-hasher';

export default {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const config = accessConfiguration(env);
    const accessIdentity = await verifyAccessToken(accessToken(request), config);
    const url = new URL(request.url);
    if (websiteAuthEnabled(env) && url.protocol !== 'https:' && !localHttpAllowed(url, env) && /^\/(?:login|auth(?:\/|$)|account(?:\/|$)|space(?:\/|$)|signin|signout)/.test(url.pathname)) {
      if (!['GET','HEAD'].includes(request.method)) return new Response('登录必须使用HTTPS。', { status: 400, headers: { 'Cache-Control': 'private, no-store' } });
      url.protocol = 'https:';
      return new Response(null, { status: 308, headers: { Location: url.href, 'Cache-Control': 'private, no-store' } });
    }
    let spaces;
    try { spaces = await activeSpaces(env); }
    catch { return new Response('私人空间配置暂不可用。', { status: 503, headers: { 'Cache-Control': 'private, no-store' } }); }
    const allSpaces=spaces;
    const states=await controls(env);
    spaces=enabledSpaces(spaces,states);
    const mobileResponse = await mobileHost(request, env, spaces);
    if (mobileResponse) return mobileResponse;
    const authResponse = await handleWebsiteAuth(request, env, url.pathname==='/auth/members'?allSpaces:spaces, accessIdentity);
    if (authResponse) return authResponse;
    let identity;
    try { identity = websiteAuthEnabled(env) ? await websiteIdentity(request, env, spaces) : accessIdentity; }
    catch { return new Response('登录服务暂不可用，请稍后重试。', { status: 503, headers: { 'Cache-Control': 'private, no-store' } }); }
    if (websiteAuthEnabled(env) && !identity && (url.pathname === '/space' || url.pathname.startsWith('/space/') || url.pathname === '/account/password')) {
      const returnTo = url.pathname === '/account/password' ? '/space' : url.pathname + url.search;
      return new Response(null, { status: 302, headers: { Location: '/login?return_to=' + encodeURIComponent(returnTo), 'Cache-Control': 'private, no-store' } });
    }
    if (url.pathname === '/signin') {
      // Protect this route and /space* with an Access app allowing the owner only.
      // Access performs the actual sign-in; no local mock identity is enabled.
      if (!identity) return new Response('私人空间登录尚未配置完成。', { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
      return new Response(null, { status: 302, headers: { Location: safeReturnPath(url.searchParams.get('return_to')), 'Cache-Control': 'private, no-store' } });
    }
    if (url.pathname === '/signout') {
      if (!['GET', 'POST'].includes(request.method) || (request.method === 'POST' && request.headers.get('origin') !== url.origin)) return new Response('Forbidden', { status: 403 });
      const headers = new Headers({ Location: config ? '/cdn-cgi/access/logout' : '/', 'Cache-Control': 'private, no-store' });
      if (websiteAuthEnabled(env)) for (const cookie of await clearWebsiteSession(request, env)) headers.append('Set-Cookie', cookie);
      return new Response(null, { status: 302, headers });
    }
    if (url.pathname === '/callback') return new Response('Not found', { status: 404 });
    if(identity&&url.pathname.startsWith('/api/private-assistant')){
     const member=spaces.find((s:{email:string})=>s.email===identity.email);
     if(member&&states.get(member.id)?.ai===0)return Response.json({error:'站主已暂停此空间的助手权限。'},{status:403});
    }
    let response = await routeSpaceRequest(sanitizedRequest(request, identity), env, spaces, identity,
      (scopedRequest: Request) => runWithExecutionContext(ctx,()=>original.fetch(scopedRequest, env, ctx)));
    if (url.pathname.startsWith('/share/') || url.pathname.startsWith('/api/shared-days/')) {
      const headers=new Headers(response.headers);
      headers.set('Cache-Control','private, no-store');headers.set('Referrer-Policy','no-referrer');headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
      response=new Response(response.body,{status:response.status,statusText:response.statusText,headers});
    }
    if (websiteAuthEnabled(env) && url.protocol === 'https:') response.headers.set('Strict-Transport-Security', 'max-age=31536000');
    if (request.method === 'POST' && url.pathname === '/api/private-assistant' && response.status === 202) ctx.waitUntil(contactService(env, 'ai'));
    for (const channel of mutationChannels(request.method, url.pathname, response.status)) ctx.waitUntil(contactService(env, channel));
    return response;
  },
  async scheduled(_event: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    const all=await activeSpaces(env),states=await controls(env);
    const spaces:typeof all=enabledSpaces(all,states);
    ctx.waitUntil(cleanupSpaces(env,all,states));
    if(env.WEBSITE_AUTH_ENABLED==='1')ctx.waitUntil(Promise.all(spaces.filter(s=>states.get(s.id)?.ai!==0).map(s=>runRoutine(s.db,new Date(),env.SONGJIAN_SITE_URL))));
    // Recovery reads every isolated queue; it never copies records across them.
    ctx.waitUntil(Promise.all(spaces.map(space => recoverNotifications({ ...env, DB: space.db }))));
    ctx.waitUntil(Promise.all(spaces.map(async space => {
      if(space.bucket)await cleanAttachmentHolds(space.db,space.bucket);
      await cleanAssistantJobs(space.db);
      const queued = await space.db.prepare("SELECT 1 FROM private_assistant_jobs WHERE state='queued' LIMIT 1").first();
      if (queued) await contactService(env, 'ai');
    })));
    ctx.waitUntil(cleanWebsiteAuth(env));
    if(env.BUCKET)ctx.waitUntil(cleanPhotoStyleJobs(env.BUCKET));
    // Owner-only photo archive; friends never share the local photo secret.
    ctx.waitUntil(runPhotoAutoRelease(env).catch(()=>{}));
  },
};
