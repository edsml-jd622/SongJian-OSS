import { randomBytes, timingSafeEqual } from 'node:crypto';
import { hashPassword, verifyPassword, validPassword } from './password-hash.mjs';
import { spaceForIdentity } from './space-context.mjs';

import {manageMembers} from './member-controls.mjs';
import {inviteSlots} from './invite-spaces.mjs';

async function invitations(request,env,spaces,now) {
 const db=env.AUTH_DB, slots=inviteSlots(env);
 const register=new URL(request.url).pathname==='/auth/register';
 if(!register && (await sessionFor(request,env,spaces,now))?.space_id!=='owner') return json({error:'仅站主可以管理邀请码。'},403);
 if(register){
  const data=await body(request);
  await limit(db,'invite-ip:'+(request.headers.get('cf-connecting-ip')??'unknown'),10,600000,now);
  const code=typeof data.code==='string'?data.code.trim():'';
  const invalid=()=>json({error:'邀请码无效、已使用或已过期，请联系站主。'},400);
  if(!shape(data,['code']) || !TOKEN.test(code) || !slots.length) return invalid();
  const hash=await sha(code);
  const row=await db.prepare('SELECT space_id FROM space_invitations WHERE code_hash=? AND revoked_at IS NULL AND claimed_at IS NULL AND expires_at>?').bind(hash,now).first();
  if(!slots.some(s=>s.id===row?.space_id)) return invalid();
  const raw=token();
  // Normal email flows only accept /space paths. The code never enters a URL.
  await db.prepare("INSERT INTO auth_flows(token_hash,intent,return_path,expires_at) VALUES(?,'password',?,?)").bind(await sha(raw),'invite:'+hash,now+FLOW_MS).run();
  return json({location:'/signin?state='+raw},200,[cookie(request,env,FLOW,raw,FLOW_MS/1000)]);
 }
 if(!slots.length) return json({error:'尚未配置可邀请的独立空间。'},409);
 const rows=(await db.prepare('SELECT id,expires_at,space_id FROM space_invitations WHERE revoked_at IS NULL AND claimed_at IS NULL AND expires_at>?').bind(now).all()).results;
 const claimed=new Set((await db.prepare("SELECT space_id FROM space_invitations WHERE claimed_at IS NOT NULL").all()).results.map(r=>r.space_id));
 const free=slots.filter(slot=>!claimed.has(slot.id)&&!spaces.some(s=>s.id===slot.id)&&!rows.some(r=>r.space_id===slot.id));
 const available=Math.max(0,Math.min(free.length,65-spaces.length-rows.length));
 if(request.method==='GET') return json({available,pending:rows.map(({id,expires_at})=>({id,expires_at}))});
 const data=await body(request);
 if(shape(data,['revoke']) && typeof data.revoke==='string'){
  const result=await db.prepare('UPDATE space_invitations SET revoked_at=? WHERE id=? AND revoked_at IS NULL AND claimed_at IS NULL').bind(now,data.revoke).run();
  return result.meta.changes?json({ok:true}):json({error:'邀请状态已改变，请刷新。'},409);
 }
 if(!shape(data,['create']) || data.create!==true) return json({error:'请求格式无效。'},400);
 if(!available) return json({error:'暂无空闲空间。'},409);
 const id=crypto.randomUUID(),code=token(),expires=now+7*86400000;
 const result=await db.batch([
  db.prepare('DELETE FROM space_invitations WHERE claimed_at IS NULL AND (revoked_at IS NOT NULL OR expires_at<=?)').bind(now),
  db.prepare('INSERT OR IGNORE INTO space_invitations(space_id,id,code_hash,expires_at) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM auth_accounts WHERE space_id=?)').bind(free[0].id,id,await sha(code),expires,free[0].id)
 ]);
 return result[1].meta.changes?json({code,id,expires}):json({error:'名额已占用，请刷新。'},409);
}

async function redeem(env,spaces,email,hash,now){
 if(!email || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || spaceForIdentity(spaces,{email})) return null;
 const db=env.AUTH_DB,nonce=token();
 const row=await db.prepare('SELECT space_id FROM space_invitations WHERE code_hash=? AND email IS NULL').bind(hash).first();
 if(!inviteSlots(env).some(s=>s.id===row?.space_id) || spaces.some(s=>s.id===row.space_id)) return null;
 // The nonce ties the insert to this exact claim in the same D1 transaction.
 const result=await db.batch([
  db.prepare('UPDATE space_invitations SET claimed_at=?,claim_nonce=?,email=? WHERE code_hash=? AND email IS NULL AND expires_at>? AND revoked_at IS NULL AND claimed_at IS NULL AND NOT EXISTS(SELECT 1 FROM auth_accounts WHERE email=? OR space_id=?)').bind(now,nonce,email,hash,now,email,row.space_id),
  db.prepare('INSERT INTO auth_accounts(space_id,email,email_verified_at,created_at) SELECT space_id,email,?,? FROM space_invitations WHERE claim_nonce=?').bind(now,now,nonce)
 ]);
 return result[1].meta.changes?{id:row.space_id,email}:null;
}

const SESSION = 'session', FLOW = 'flow', GRANT = 'verify';
const SESSION_MS = 7 * 86400000, FLOW_MS = 10 * 60000, GRANT_MS = 5 * 60000;
const PASSWORD_SESSION_MS = 12 * 3600000, REMEMBER_MS = 30 * 86400000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const sha = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
const token = () => randomBytes(32).toString('base64url');
export const websiteAuthEnabled = env => env.WEBSITE_AUTH_ENABLED === '1';
export const localHttpAllowed = (url, env) => env.SONGJIAN_LOCAL_HTTP === '1' &&
 url.protocol === 'http:' && url.origin === env.SONGJIAN_SITE_URL &&
 ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
// Lax supports the top-level return from the email provider. All state-changing
// endpoints additionally require same-origin JSON, and proofs bind to a session.
const cookieName = (name, local) => (local ? 'sj-local-' : '__Host-sj-') + name;
function cookie(request, env, name, value, seconds, sameSite = 'Lax') {
 const local = localHttpAllowed(new URL(request.url), env);
 return `${cookieName(name, local)}=${value}; Path=/;${local ? "" : " Secure;"} HttpOnly; SameSite=${sameSite}${seconds === undefined ? '' : '; Max-Age=' + seconds}`; }
function readCookie(request, env, purpose) {
 const name = cookieName(purpose, localHttpAllowed(new URL(request.url), env));
 const values = (request.headers.get('cookie') ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(name + '=')).map(v => v.slice(name.length + 1));
 return values.length === 1 && TOKEN.test(values[0]) ? values[0] : null;
}
function headers(cookies = []) {
 const h = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Strict-Transport-Security': 'max-age=31536000' });
 for (const value of cookies) h.append('Set-Cookie', value);
 return h;
}
const json = (body, status = 200, cookies = []) => Response.json(body, { status, headers: headers(cookies) });
function redirect(path, cookies = []) { const h = headers(cookies); h.set('Location', path); return new Response(null, { status: 303, headers: h }); }
export function authReturnPath(value) {
 if (typeof value !== 'string' || !/^\/space(?:[/?#]|$)/.test(value) || value.includes('\\')) return '/space';
 try { const u = new URL(value, 'https://return.invalid'); return u.origin === 'https://return.invalid' ? u.pathname + u.search + u.hash : '/space'; } catch { return '/space'; }
}
async function body(request) {
 if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw Object.assign(Error('请求来源无效。'), { status: 403 });
 if (Number(request.headers.get('content-length')) > 4096) throw Object.assign(Error('请求内容过长。'), { status: 413 });
 const reader = request.body?.getReader(); if (!reader) throw Object.assign(Error('请求格式无效。'), { status: 400 });
 let size = 0; const chunks = [];
 try {
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 4096) throw Object.assign(Error('请求内容过长。'), { status: 413 }); chunks.push(value); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
  return data;
 } catch (error) { if (error.status) throw error; throw Object.assign(Error('请求格式无效。'), { status: 400 }); }
 finally { await reader.cancel().catch(() => {}); }
}
const shape = (data, allowed) => Object.keys(data).every(key => allowed.includes(key));
async function limit(db, key, max, duration, now) {
 const bucket = Math.floor(now / duration), expires = (bucket + 1) * duration;
 const row = await db.prepare('INSERT INTO auth_limits(id,bucket,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN bucket=? THEN count+1 ELSE 1 END,bucket=?,expires_at=? WHERE bucket<>? OR count<? RETURNING count').bind(await sha(key), bucket, expires, bucket, bucket, expires, bucket, max).first();
 if (!row) throw Object.assign(Error('尝试过于频繁，请稍后重试。'), { status: 429 });
}
async function loginLimits(request, db, email, now) {
 await limit(db, 'login-global', 30, 60000, now);
 await limit(db, 'login-ip:' + (request.headers.get('cf-connecting-ip') ?? 'unknown'), 20, 10 * 60000, now);
 await limit(db, 'login-email:' + email, 5, 10 * 60000, now);
}
async function issueSession(db, account, method, now, lifetime = SESSION_MS) {
 const raw = token(), hash = await sha(raw);
 await db.batch([
  db.prepare('DELETE FROM auth_sessions WHERE token_hash IN (SELECT token_hash FROM auth_sessions WHERE space_id=? ORDER BY created_at DESC LIMIT -1 OFFSET 9)').bind(account.space_id),
  db.prepare('INSERT INTO auth_sessions(token_hash,space_id,credential_version,method,created_at,expires_at) SELECT ?,space_id,credential_version,?,?,? FROM auth_accounts WHERE space_id=? AND credential_version=? AND email_verified_at>0').bind(hash, method, now, now + lifetime, account.space_id, account.credential_version),
 ]);
 const saved = await db.prepare('SELECT token_hash FROM auth_sessions WHERE token_hash=?').bind(hash).first();
 if (!saved) throw Object.assign(Error('账号状态已改变，请重新登录。'), { status: 409 });
 return { raw, hash };
}
async function sessionFor(request, env, spaces, now) {
 const raw = readCookie(request, env, SESSION); if (!raw || !env.AUTH_DB) return null;
 const hash = await sha(raw);
 const row = await env.AUTH_DB.prepare('SELECT s.space_id,s.credential_version,s.method,s.created_at,a.email FROM auth_sessions s JOIN auth_accounts a ON a.space_id=s.space_id AND a.credential_version=s.credential_version WHERE s.token_hash=? AND s.expires_at>? AND a.email_verified_at>0').bind(hash, now).first();
 if (!row) return null;
 const space = spaces.find(s => s.id === row.space_id && s.email === row.email);
 return space ? { ...row, hash, identity: { id: 'space:' + space.id, email: space.email } } : null;
}
export async function websiteIdentity(request, env, spaces, now = Date.now()) {
 const url = new URL(request.url);
 if (!websiteAuthEnabled(env) || (url.protocol !== 'https:' && !localHttpAllowed(url, env))) return null;
 return (await sessionFor(request, env, spaces, now))?.identity ?? null;
}
export async function gymWebsiteSession(request, env, spaces, now = Date.now()) {
 const url = new URL(request.url);
 if (!websiteAuthEnabled(env) || (url.protocol !== 'https:' && !localHttpAllowed(url, env))) return null;
 const session = await sessionFor(request,env,spaces,now);
 return session && session.created_at <= now ? {space:session.space_id,version:session.credential_version} : null;
}
async function proofFor(request, env, session, now) {
 const raw = readCookie(request, env, GRANT); if (!raw || !session) return null;
 const hash = await sha(raw);
 const grant = await env.AUTH_DB.prepare('SELECT token_hash FROM auth_grants WHERE token_hash=? AND session_hash=? AND space_id=? AND credential_version=? AND consumed_at IS NULL AND expires_at>?').bind(hash, session.hash, session.space_id, session.credential_version, now).first();
 return grant ? hash : null;
}
async function emailStart(request, env, now) {
 const url = new URL(request.url), intent = url.searchParams.get('intent') === 'password' ? 'password' : 'login';
 await limit(env.AUTH_DB, 'email-flow:' + (request.headers.get('cf-connecting-ip') ?? 'unknown'), 12, 60000, now);
 const raw = token();
 await env.AUTH_DB.prepare('INSERT INTO auth_flows(token_hash,intent,return_path,expires_at) VALUES(?,?,?,?)').bind(await sha(raw), intent, authReturnPath(url.searchParams.get('return_to')), now + FLOW_MS).run();
 return redirect('/signin?state=' + raw, [cookie(request, env, FLOW, raw, FLOW_MS / 1000, 'Lax')]);
}
async function emailComplete(request, env, spaces, accessIdentity, now) {
 const url = new URL(request.url), state = url.searchParams.get('state');
 if (!state) return redirect('/auth/email/start?return_to=' + encodeURIComponent(authReturnPath(url.searchParams.get('return_to'))));
 const browser = readCookie(request, env, FLOW);
 if (!accessIdentity?.email || !TOKEN.test(state) || !browser || !timingSafeEqual(Buffer.from(state), Buffer.from(browser))) return json({ error: '验证请求已失效，请重新开始邮箱验证。' }, 400);
 // Only the entry point's cryptographically verified Access identity is accepted.
 let space = spaceForIdentity(spaces, accessIdentity);
 const db = env.AUTH_DB;
 const flow = await db.prepare('UPDATE auth_flows SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL AND expires_at>? RETURNING intent,return_path').bind(now, await sha(state), now).first();
 if (!flow) return json({ error: '验证请求已失效，请重新开始邮箱验证。' }, 400, [cookie(request,env,FLOW, '', 0)]);
 if(flow.return_path.startsWith('invite:')){
  space=await redeem(env,spaces,accessIdentity?.email?.toLowerCase(),flow.return_path.slice(7),now);
  if(!space) return json({error:'请确认邀请码仍然有效，并使用尚未注册的邮箱。'},403,[cookie(request,env,FLOW,'',0)]);
 } else if(!space) return json({error:'此账号未获邀请。'},403,[cookie(request,env,FLOW,'',0)]);
 else await db.prepare('INSERT INTO auth_accounts(space_id,email,email_verified_at,created_at) VALUES(?,?,?,?) ON CONFLICT(space_id) DO NOTHING').bind(space.id, space.email, now, now).run();
 const account = await db.prepare('SELECT space_id,email,credential_version FROM auth_accounts WHERE space_id=? AND email=? AND email_verified_at>0').bind(space.id, space.email).first();
 if (!account) return json({ error: '账号配置已改变，请联系站主。' }, 409);
 const session = await issueSession(db, account, 'email', now);
 const cookies = [cookie(request, env, SESSION, session.raw, SESSION_MS / 1000), cookie(request, env, FLOW, '', 0), cookie(request, env, GRANT, '', 0)];
 if (flow.intent === 'password') {
  const proof = token();
  await db.prepare('INSERT INTO auth_grants(token_hash,session_hash,space_id,credential_version,expires_at) VALUES(?,?,?,?,?)').bind(await sha(proof), session.hash, account.space_id, account.credential_version, now + GRANT_MS).run();
  cookies.push(cookie(request, env, GRANT, proof, GRANT_MS / 1000));
  return redirect('/account/password', cookies);
 }
 return redirect(flow.return_path, cookies);
}
async function passwordLogin(request, env, spaces, now) {
 const data = await body(request);
 if (!shape(data, ['email', 'password', 'returnTo', 'remember']) || typeof data.email !== 'string' || data.email.length > 254 || typeof data.password !== 'string' || (data.remember !== undefined && typeof data.remember !== 'boolean')) return json({ error: '请填写邮箱和密码。' }, 400);
 const email = data.email.trim().toLowerCase();
 await loginLimits(request, env.AUTH_DB, email, now);
 const space = spaceForIdentity(spaces, { email });
 const account = space ? await env.AUTH_DB.prepare('SELECT space_id,email,password_hash,credential_version FROM auth_accounts WHERE space_id=? AND email=? AND email_verified_at>0').bind(space.id, email).first() : null;
 const correct = env.PASSWORD_HASHER
  ? await env.PASSWORD_HASHER.getByName('website-passwords-v1').verify(data.password, account?.password_hash ?? null)
  : await verifyPassword(data.password, account?.password_hash);
 if (!space || !account || !correct) return json({ error: '邮箱或密码不正确，或尚未验证邮箱并设置密码。' }, 401);
 const lifetime = data.remember === true ? REMEMBER_MS : PASSWORD_SESSION_MS;
 const session = await issueSession(env.AUTH_DB, account, 'password', now, lifetime);
 return json({ ok: true, location: authReturnPath(data.returnTo) }, 200, [cookie(request, env, SESSION, session.raw, data.remember === true ? lifetime / 1000 : undefined), cookie(request, env, GRANT, '', 0), cookie(request, env, FLOW, '', 0)]);
}
async function setPassword(request, env, spaces, now) {
 const data = await body(request), db = env.AUTH_DB;
 if (!shape(data, ['password', 'confirmPassword']) || data.password !== data.confirmPassword) return json({ error: '两次输入的密码不一致。' }, 400);
 const session = await sessionFor(request, env, spaces, now), proof = await proofFor(request, env, session, now);
 if (!session || !proof || session.method !== 'email') return json({ error: '请先完成邮箱验证，再设置密码。' }, 403);
 await limit(db, 'set-password:' + session.space_id, 5, 10 * 60000, now);
 if (!validPassword(data.password)) return json({ error: '密码须为15–128个字符。' }, 400);
 const stored = env.PASSWORD_HASHER
  ? await env.PASSWORD_HASHER.getByName('website-passwords-v1').hash(data.password)
  : await hashPassword(data.password);
 const raw = token(), sessionHash = await sha(raw), version = session.credential_version + 1;
 const result = await db.batch([
  db.prepare('UPDATE auth_accounts SET password_hash=?,credential_version=credential_version+1 WHERE space_id=? AND credential_version=? AND EXISTS(SELECT 1 FROM auth_grants WHERE token_hash=? AND session_hash=? AND space_id=? AND credential_version=? AND consumed_at IS NULL AND expires_at>?)').bind(stored, session.space_id, session.credential_version, proof, session.hash, session.space_id, session.credential_version, now),
  db.prepare('UPDATE auth_grants SET consumed_at=? WHERE token_hash=? AND session_hash=? AND consumed_at IS NULL AND EXISTS(SELECT 1 FROM auth_accounts WHERE space_id=? AND credential_version=? AND password_hash=?)').bind(now, proof, session.hash, session.space_id, version, stored),
  db.prepare('DELETE FROM auth_sessions WHERE space_id=? AND credential_version<? AND EXISTS(SELECT 1 FROM auth_accounts WHERE space_id=? AND credential_version=? AND password_hash=?)').bind(session.space_id, version, session.space_id, version, stored),
  db.prepare('INSERT INTO auth_sessions(token_hash,space_id,credential_version,method,created_at,expires_at) SELECT ?,space_id,credential_version,\'password\',?,? FROM auth_accounts WHERE space_id=? AND credential_version=? AND password_hash=? AND EXISTS(SELECT 1 FROM auth_grants WHERE token_hash=? AND consumed_at=?)').bind(sessionHash, now, now + SESSION_MS, session.space_id, version, stored, proof, now),
 ]);
 if (!result[0].meta.changes || !result[3].meta.changes) return json({ error: '验证状态已改变，请重新验证邮箱。' }, 409);
 return json({ ok: true, location: '/space' }, 200, [cookie(request, env, SESSION, raw, SESSION_MS / 1000), cookie(request, env, GRANT, '', 0)]);
}
export async function handleWebsiteAuth(request, env, spaces, accessIdentity, now = Date.now()) {
 if (!websiteAuthEnabled(env)) return null;
 const path = new URL(request.url).pathname;
 if (!path.startsWith('/auth/') && path !== '/signin') return null;
 const url = new URL(request.url);
 if (url.protocol !== 'https:' && !localHttpAllowed(url, env)) return json({ error: '登录必须使用HTTPS。' }, 400);
 if (!env.AUTH_DB) return json({ error: '登录功能尚未配置完成。' }, 503);
 try {
  if(path==='/auth/members'&&request.method==='POST'){
   const session=await sessionFor(request,env,spaces,now);
   if(!session||request.headers.get('X-Private-Space')!==session.space_id)return json({error:'请重新登录。'},403);
   return await manageMembers({env,session,spaces,now,json,data:await body(request)});
  }
  if ((path==='/auth/invitations' && ['GET','POST'].includes(request.method)) || (path==='/auth/register' && request.method==='POST')) return await invitations(request,env,spaces,now);
  if (path === '/auth/email/start' && request.method === 'GET') return await emailStart(request, env, now);
  if (path === '/signin' && request.method === 'GET') return await emailComplete(request, env, spaces, accessIdentity, now);
  if (path === '/auth/password/login' && request.method === 'POST') return await passwordLogin(request, env, spaces, now);
  if (path === '/auth/password/set' && request.method === 'POST') return await setPassword(request, env, spaces, now);
  if (path === '/auth/status' && request.method === 'GET') {
   const session = await sessionFor(request, env, spaces, now);
   return json({ authenticated: !!session, email: session?.identity.email ?? null, canSetPassword: !!(session && session.method === 'email' && await proofFor(request, env, session, now)) });
  }
  if (path === '/auth/logout' && request.method === 'POST') {
   const data = await body(request); if (!shape(data, [])) return json({ error: '请求格式无效。' }, 400);
   const raw = readCookie(request, env, SESSION);
   if (raw) await env.AUTH_DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await sha(raw)).run();
   return json({ ok: true, location: '/login' }, 200, [cookie(request, env, SESSION, '', 0), cookie(request, env, GRANT, '', 0), cookie(request, env, FLOW, '', 0)]);
  }
  return json({ error: '没有此登录操作。' }, 405);
 } catch (error) { return json({ error: error.status ? error.message : '登录暂时不可用，请稍后重试。' }, error.status ?? 503); }
}
export async function clearWebsiteSession(request, env) {
 const raw = readCookie(request, env, SESSION); if (raw && env.AUTH_DB) await env.AUTH_DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await sha(raw)).run();
 return [cookie(request, env, SESSION, '', 0), cookie(request, env, GRANT, '', 0), cookie(request, env, FLOW, '', 0)];
}
export async function cleanWebsiteAuth(env, now = Date.now()) {
 if (!websiteAuthEnabled(env) || !env.AUTH_DB) return;
 await env.AUTH_DB.batch(['auth_sessions', 'auth_flows', 'auth_grants', 'auth_limits'].map(table => env.AUTH_DB.prepare(`DELETE FROM ${table} WHERE expires_at<=?`).bind(now)));
}
