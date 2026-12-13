import { env } from '@/lib/space-env';
export async function authorizeBridge(request: Request) {
 if (!env.BRIDGE_TOKEN_SHA256) return Response.json({ error: '中转电脑尚未配置。' }, { status: 503 });
 const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
 if (!token) return Response.json({ error: '中转凭据无效。' }, { status: 403 });
 const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
 const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
 let diff = hex.length ^ env.BRIDGE_TOKEN_SHA256.length; for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ (env.BRIDGE_TOKEN_SHA256.charCodeAt(i) || 0);
 return diff ? Response.json({ error: '中转凭据无效。' }, { status: 403 }) : null;
}
export async function smallBody(request: Request, maxBytes = 65536) {
 const reader = request.body?.getReader(); if (!reader) return {};
 let size = 0, body = ''; const decoder = new TextDecoder();
 try { while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > maxBytes) throw new Error('请求太大。'); body += decoder.decode(value, { stream: true }); } return JSON.parse(body + decoder.decode()); } finally { await reader.cancel().catch(() => {}); }
}
