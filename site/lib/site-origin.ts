import { env } from './space-env';
import { localHttpAllowed } from './website-auth.mjs';

export function siteOrigin() {
  const url = new URL(env.SONGJIAN_SITE_URL ?? 'http://127.0.0.1:8787');
  if ((url.protocol !== 'https:' && !localHttpAllowed(url, env)) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SONGJIAN_SITE_URL must be an HTTPS origin, or an explicitly enabled loopback origin');
  }
  return url.origin;
}
