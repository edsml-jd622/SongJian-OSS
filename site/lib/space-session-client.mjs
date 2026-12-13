const installed = new WeakMap();
export function installSpaceFetch(browser, id) {
 const existing = installed.get(browser);
 if (existing) {
  if (existing.id !== id) { existing.blocked = true; browser.location.reload(); }
  return;
 }
 const state = { id, blocked: false }, original = browser.fetch.bind(browser);
 installed.set(browser, state);
 browser.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), browser.location.href);
  if (url.origin !== browser.location.origin || !url.pathname.startsWith('/api/')) return original(input, init);
  if (state.blocked) return Promise.reject(Error('登录账号已改变，请刷新页面。'));
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set('X-Private-Space', id);
  return original(input, { ...init, headers });
 };
}
