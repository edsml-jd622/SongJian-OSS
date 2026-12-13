// SPDX-License-Identifier: AGPL-3.0-or-later
// Execute before importing the application: no account's saved state may be read
// until SongJian has confirmed the account this tab was opened for.
import './songjian-theme.css';
const scope = new URL(location.href).searchParams.get('space');
if (!scope || !/^(owner|[a-z][a-z0-9-]{2,31})$/.test(scope)) throw Error('请从松间健身页面打开训练。');
const originalFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (url.origin !== location.origin) return originalFetch(input, init);
  // Upstream resolves its API relative to the app shell. Keep all requests on
  // the existing authenticated, space-routed /api surface.
  if (url.pathname.startsWith('/open-gym/api/')) url.pathname = '/api/open-gym/' + url.pathname.slice('/open-gym/api/'.length);
  if (!url.pathname.startsWith('/api/open-gym/')) return originalFetch(input, init);
  const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set('X-Private-Space', scope);
  return originalFetch(input instanceof Request ? new Request(url, input) : url, { ...init, headers });
};
const me = await fetch('/api/open-gym/me', { cache: 'no-store' });
if (!me.ok) throw Error('登录账号已改变或登录已过期，请返回松间重新登录。');
const identity = await me.json();
if (identity.user?.id !== scope) throw Error('训练空间不匹配，请刷新松间。');
// Upstream uses XHR for upload progress; it needs the same account guard as fetch.
const xhrOpen=XMLHttpRequest.prototype.open,xhrSend=XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open=function(method,url,...args){
 const target=new URL(url,location.href);
 if(target.origin===location.origin&&target.pathname.startsWith('/open-gym/api/'))target.pathname='/api/open-gym/'+target.pathname.slice('/open-gym/api/'.length);
 this.songjianScoped=target.origin===location.origin&&target.pathname.startsWith('/api/open-gym/');
 return xhrOpen.call(this,method,target.href,...args);
};
XMLHttpRequest.prototype.send=function(body){if(this.songjianScoped)this.setRequestHeader('X-Private-Space',scope);return xhrSend.call(this,body);};
const storage = window.localStorage, prefix = 'songjian:open-gym:' + scope + ':';
const keys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(k => k?.startsWith(prefix));
const isolated = {
  getItem: k => storage.getItem(prefix + k), setItem: (k, v) => storage.setItem(prefix + k, v),
  removeItem: k => storage.removeItem(prefix + k), clear: () => keys().forEach(k => storage.removeItem(k)),
  key: i => keys()[i]?.slice(prefix.length) ?? null, get length() { return keys().length; },
};
Object.defineProperty(window, 'localStorage', { configurable: true, value: isolated });
window.addEventListener('storage',event=>{
 if(event.songjianScoped)return;
 event.stopImmediatePropagation();if(!event.key?.startsWith(prefix))return;
 const projected=new Event('storage');Object.defineProperties(projected,{songjianScoped:{value:true},key:{value:event.key.slice(prefix.length)},newValue:{value:event.newValue},oldValue:{value:event.oldValue},storageArea:{value:isolated}});window.dispatchEvent(projected);
},true);
const idb = window.indexedDB;
Object.defineProperty(window, 'indexedDB', { configurable: true, value: new Proxy(idb, {
  get(target, key) {
    if (key === 'open' || key === 'deleteDatabase') return (name, ...args) => target[key](prefix + name, ...args);
    const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value;
  },
}) });
// Upstream's browser defaults are English; newly created SongJian profiles use Chinese.
if (!localStorage.getItem('gym_state_v1')) localStorage.setItem('gym_state_v1', JSON.stringify({ lang: 'zh', theme: 'light', modules: { health: false, watch: false, coach: false } }));
// Source and unchanged attribution remain in Settings → About and the host toolbar.
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== parent) return;
  if (event.data?.type === 'songjian-open-gym-create') window.dispatchEvent(new Event('songjian-create'));
  if (event.data?.type === 'songjian-open-gym-open'&&typeof event.data.id==='string')window.dispatchEvent(new CustomEvent('songjian-open-workout',{detail:event.data.id}));
});
await import('./upstream/frontend/src/main.jsx');
const {useStore}=await import('./upstream/frontend/src/store/useStore.js');
const {startFlow,workoutDetailSheet}=await import('./upstream/frontend/src/sheets.jsx');
window.addEventListener('songjian-create',()=>{if(useStore.getState().S.active)location.hash='/workout';else startFlow([]);});
window.addEventListener('songjian-open-workout',event=>{const w=useStore.getState().S.workouts.find(w=>w.id===event.detail);if(w)workoutDetailSheet(w);else location.hash='/history';});
let prior=useStore.getState().sync?.lastSynced;
useStore.subscribe(state=>{if(state.sync?.lastSynced!==prior){prior=state.sync?.lastSynced;parent.postMessage({type:'songjian-open-gym-synced'},location.origin);}});
if(!useStore.getState().ready)await new Promise(resolve=>{const unsubscribe=useStore.subscribe(state=>{if(state.ready){unsubscribe();resolve();}});});
if(useStore.getState().user?.id!==scope)throw Error('训练登录未完成，请刷新松间。');
parent.postMessage({ type: 'songjian-open-gym-ready' }, location.origin);

// The parent can read and edit just the current user's rest timer.
function reportRest(){
 const {user,S}=useStore.getState();
 if(user?.id===scope)parent.postMessage({type:'sj-rest-state',scope,seconds:S.restSec},location.origin);
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==parent||event.data?.scope!==scope)return;
 const {type,seconds,expected}=event.data;
 if(type==='sj-rest-read')return reportRest();
 if(type!=='sj-rest-update'||!Number.isInteger(seconds)||seconds<0||seconds>900)return;
 const store=useStore.getState();
 if(store.user?.id!==scope||!store.ready)return;
 if(store.S.restSec===expected)store.update(s=>{s.restSec=seconds});
 reportRest();
});
useStore.subscribe((state,prev)=>{if(state.S.restSec!==prev.S.restSec)reportRest()});
reportRest();
