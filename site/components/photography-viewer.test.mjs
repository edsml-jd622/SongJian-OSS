import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the component's actual event handlers and effect cleanup with browser
// capabilities varied independently. Photos and browser state are synthetic.
const source = ts.transpileModule(readFileSync(new URL('./photography-viewer.tsx', import.meta.url), 'utf8'), {
 compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function mount({ mobile = true, exit } = {}) {
 const refs = [], effects = [], updates = [], calls = [];
 const doc = { activeElement: null, fullscreenElement: null, exitFullscreen: exit,
  body: { style: { position: '', top: '', width: '' } }, documentElement: { style: { overflow: '' } },
  addEventListener() {}, removeEventListener() {} };
 const location = { href: 'https://example.test/series/demo?keep=yes' };
 const history = { state: {}, replaceState(_state, _title, url) { location.href = String(url); } };
 const jsx = (type, props) => ({ type, props });
 const exports = {};
 vm.runInNewContext(source, { exports, URL, HTMLElement: class {}, document: doc, location, history,
  window: { scrollY: 123, scrollTo: (...args) => calls.push(['scroll', ...args]),
   matchMedia: () => ({ matches: mobile, addEventListener() {}, removeEventListener() {} }) },
  require(name) {
   if (name === 'react') return { useRef(value) { const ref = { current: value }; refs.push(ref); return ref; },
    useState(value) { return [value, next => updates.push(next)]; }, useEffect(fn) { effects.push(fn); } };
   if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
   return { default: name };
  } });
 const tree = exports.default({ photos: [{ id: 'test-photo', url: '/synthetic.jpg', title: 'Test', date: '2026-10-25' }],
  index: 0, onIndex() {}, onClose: () => calls.push(['closed']) });
 refs[0].current = { showModal() {}, close: () => calls.push(['dialog-close']) };
 refs[1].current = {};
 const cleanups = effects.map(fn => fn());
 const toolbar = tree.props.children.props.children[0];
 const close = toolbar.props.children[1].props.children.at(-1).props.onClick;
 return { doc, refs, calls, updates, location, tree, close, unmount() {
  for (const ref of refs) ref.current = null;
  for (const cleanup of cleanups) cleanup?.();
 } };
}
test('mobile without fullscreen API closes and restores scrolling after refs detach', async () => {
 const app = mount();
 await app.close();
 app.tree.props.onClose();
 assert.equal(new URL(app.location.href).searchParams.has('photo'), false);
 assert.equal(new URL(app.location.href).searchParams.get('keep'), 'yes');
 app.unmount();
 assert.equal(app.doc.body.style.position, '');
 assert.equal(app.doc.documentElement.style.overflow, '');
 assert.deepEqual(app.calls, [['dialog-close'], ['closed'], ['scroll', 0, 123]]);
});
test('native fullscreen exit completes before dialog close; repeated taps close once', async () => {
 let finish;
 const app = mount({ exit: () => new Promise(resolve => { finish = resolve; }) });
 app.doc.fullscreenElement = app.refs[1].current;
 const pending = app.close();
 await app.close();
 assert.deepEqual(app.calls, []);
 app.doc.fullscreenElement = null;
 finish(); await pending;
 assert.deepEqual(app.calls, [['dialog-close']]);
 app.unmount();
});
test('fullscreen rejection still permits closing', async () => {
 const app = mount({ exit: () => Promise.reject(new Error('unsupported')) });
 app.doc.fullscreenElement = app.refs[1].current;
 await app.close();
 assert.deepEqual(app.calls, [['dialog-close']]);
 app.doc.fullscreenElement = null;
 app.unmount();
});
test('an unrelated fullscreen element is never exited by viewer cleanup', () => {
 let exits = 0;
 const app = mount({ exit: async () => { exits++; } });
 app.doc.fullscreenElement = {};
 app.unmount();
 assert.equal(exits, 0);
});
test('mobile retains display image; desktop enables original loading', () => {
 const mobile = mount(), desktop = mount({ mobile: false });
 assert.equal(mobile.updates[0], false);
 assert.equal(desktop.updates[0], true);
 mobile.unmount(); desktop.unmount();
});
