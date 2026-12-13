// Standalone Cloudflare identity boundary. Never trust browser-supplied Sites headers.
const identityPrefix = 'oai-authenticated-user-';
const decoder = new TextDecoder();
function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw Error('Invalid encoding');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
export function accessConfiguration(env) {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM_DOMAIN || '') ||
      !/^[a-f0-9]{64}$/.test(env.ACCESS_AUD || '')) return null;
  return { issuer: 'https://' + env.ACCESS_TEAM_DOMAIN, audience: env.ACCESS_AUD };
}
export function accessToken(request) {
  const assertion = request.headers.get('cf-access-jwt-assertion');
  if (assertion) return assertion;
  const tokens = (request.headers.get('cookie') || '').split(';').map(s => s.trim())
    .filter(s => s.startsWith('CF_Authorization=')).map(s => s.slice('CF_Authorization='.length));
  return tokens.length === 1 ? tokens[0] : null;
}
// Per-isolate public-key cache; a failed refresh never accepts an unknown key.
const keyCache = new Map();
export async function verifyAccessToken(token, config, fetcher = fetch, now = Date.now()) {
  try {
    if (!config || !token || token.length > 16384) return null;
    const parts = token.split('.'); if (parts.length !== 3) return null;
    const header = JSON.parse(decoder.decode(decode(parts[0])));
    const claims = JSON.parse(decoder.decode(decode(parts[1])));
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 256 || header.crit) return null;
    const seconds = now / 1000;
    if (claims.iss !== config.issuer || !Array.isArray(claims.aud) || !claims.aud.includes(config.audience) ||
        typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= seconds ||
        typeof claims.iat !== 'number' || !Number.isFinite(claims.iat) || claims.iat > seconds + 30 ||
        (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || !Number.isFinite(claims.nbf) || claims.nbf > seconds + 30)) ||
        typeof claims.email !== 'string' || !claims.email || typeof claims.sub !== 'string' || !claims.sub || claims.type !== 'app') return null;
    let cached = keyCache.get(config.issuer);
    if (!cached || cached.expires <= now) {
      const response = await fetcher(config.issuer + '/cdn-cgi/access/certs', { redirect: 'manual', signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      const text = await response.text(); if (text.length > 131072) return null;
      const { keys } = JSON.parse(text); if (!Array.isArray(keys) || keys.length > 32) return null;
      cached = { keys, expires: now + 300000 }; keyCache.set(config.issuer, cached);
    }
    const jwk = cached.keys.find(k => k.kid === header.kid && k.kty === 'RSA' && (!k.alg || k.alg === 'RS256') && (!k.use || k.use === 'sig'));
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]))) return null;
    return { id: claims.sub, email: claims.email };
  } catch { return null; }
}
export function sanitizedRequest(request, identity) {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith(identityPrefix)) headers.delete(name);
  headers.delete('cf-access-authenticated-user-email');
  if (identity) {
    headers.set(identityPrefix + 'id', identity.id);
    headers.set(identityPrefix + 'email', identity.email);
  }
  return new Request(request, { headers });
}
export function safeReturnPath(value) {
  if (!value?.startsWith('/') || value.startsWith('//')) return '/space';
  try {
    const url = new URL(value, 'https://return.invalid');
    if (url.origin !== 'https://return.invalid' || ['/signin', '/signout', '/callback'].includes(url.pathname)) return '/space';
    return url.pathname + url.search + url.hash;
  } catch { return '/space'; }
}
