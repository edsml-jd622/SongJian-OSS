// SPDX-License-Identifier: AGPL-3.0-or-later
import react from './upstream/frontend/node_modules/@vitejs/plugin-react/dist/index.js';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
export default {
  root, base: '/open-gym/', publicDir: false,
  plugins: [{name:'songjian-adapt',enforce:'pre',transform(code,id){
    code=code.replaceAll('\r\n','\n');
    if(id.endsWith('/src/main.jsx'))return code.replace("if (!MOBILE && 'serviceWorker' in navigator", "if (false && !MOBILE && 'serviceWorker' in navigator");
    if(id.endsWith('/src/App.jsx'))return code.replace('startWatchRelay({ useStore, useUI })', 'Promise.resolve(() => {})');
    if(id.endsWith('/src/lib/api.js'))return code.replace('export function beacon(path, body) {','export function beacon(path, body) { return false;');
    if(id.endsWith('/src/views/settings-pages.js'))return code.replace("account: { title: 'Account', icon: 'personCircle'", "account: { title: 'Server & sync', icon: 'cloud' ");
    if(id.endsWith('/src/views/Settings.jsx')){
      const start=code.indexOf('    account: () => <>'),end=code.indexOf('\n    </>,\n  }',start);
      if(start<0||end<0)throw Error('Upstream account settings changed; review adaptation.');
      code=code.slice(0,start)+`    account: () => <><ServerSyncSection /><p className="dim small">此处仅管理训练数据同步。</p>`+code.slice(end);
      code=code.replace("title: user.name || t('Account'),", "title: t('Server & sync'),").replace("t('Account, devices and sync')", "'查看训练数据同步状态'");
      code=code.replace('href="https://github.com/DuarteSantos8/openGym"','href="/open-gym/source.html"').replace('href="https://github.com/DuarteSantos8/openGym/blob/main/NOTICE.md"','href="/open-gym/NOTICE.md"');
      code=code.replace("usePasskeys(!!user && !DEMO && (page === 'account'))",'usePasskeys(false)');
      return code;
    }
  }},react()],
  define: { __APP_VERSION__: JSON.stringify('1.4.4+songjian'), 'import.meta.env.VITE_DEMO': JSON.stringify('0'), 'import.meta.env.VITE_MOBILE': JSON.stringify('0') },
  resolve: { alias: { react: resolve(root, 'upstream/frontend/node_modules/react'), 'react-dom': resolve(root, 'upstream/frontend/node_modules/react-dom') } },
  build: { outDir: '../../public/open-gym', emptyOutDir: true, target: ['safari15','chrome100','firefox100','edge100'], chunkSizeWarningLimit: 1800 },
};
