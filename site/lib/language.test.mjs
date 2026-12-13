import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const english = JSON.parse(readFileSync(new URL('./language-en.json', import.meta.url), 'utf8'));
function compile(file, dependencies, globals = {}) {
 const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
 }).outputText;
 const exports = {};
 vm.runInNewContext(source, { exports, URL, URLSearchParams, ...globals, require: name => dependencies[name] ?? require(name) });
 return exports;
}
const motion = compile('../components/site-motion.ts', {}, {
 document:{documentElement:{dataset:{},toggleAttribute(){}}},window:{dispatchEvent(){}},Event,
});
const { translate, languageFromQuery, resolveLanguage, urlWithLanguage } = compile('./language.ts', { './language-en.json': { default: english } });

test('URL language overrides saved preferences and invalid values fall back safely', () => {
 assert.equal(resolveLanguage('?language=EN', 'zh-CN'), 'en');
 assert.equal(resolveLanguage('?language=ZH', 'en'), 'zh-CN');
 assert.equal(resolveLanguage('?photo=synthetic', 'en'), 'en');
 assert.equal(resolveLanguage('?language=invalid', 'en'), 'en');
 assert.equal(resolveLanguage('', null), 'zh-CN');
 assert.equal(languageFromQuery('?language=en'), 'en');
 assert.equal(languageFromQuery('?language=zh-CN'), 'zh-CN');
 assert.equal(languageFromQuery('?language=CN'), 'zh-CN');
});

test('switching language preserves route, other query values, anchors and one canonical language', () => {
 const href = 'https://example.test/space?section=photo&photo=synthetic&language=en&language=ZH#series';
 const result = new URL(urlWithLanguage(href, 'en'), 'https://example.test');
 assert.equal(result.pathname, '/space');
 assert.equal(result.searchParams.get('section'), 'photo');
 assert.equal(result.searchParams.get('photo'), 'synthetic');
 assert.equal(result.hash, '#series');
 assert.deepEqual([...result.searchParams.getAll('language')], ['EN']);
 assert.equal(urlWithLanguage('https://example.test/', 'zh-CN'), '/?language=ZH');
});

test('provider honors a shared URL with storage disabled and keeps router history state when switching', () => {
 const effects = [], updates = [], state = { router: 'synthetic-state' };
 const browser = {
  location: new URL('https://example.test/space?section=photo&language=EN#series'),
  history: { state, replaceState(nextState, _title, href) {
   assert.equal(nextState, state);
   browser.location = new URL(href, browser.location);
  } },
  addEventListener() {}, removeEventListener() {},
 };
 const React = require('react');
 const module = compile('../components/language.tsx', {
  './site-motion': motion,
  react: { ...React, useState: () => ['zh-CN', value => updates.push(value)], useCallback: fn => fn, useMemo: fn => fn(), useEffect: fn => effects.push(fn), useLayoutEffect: fn => effects.push(fn) },
  'next/navigation': { usePathname: () => browser.location.pathname, useSearchParams: () => browser.location.searchParams },
  '@/lib/language': { translate, languageFromQuery, resolveLanguage, urlWithLanguage },
 }, {
  window: browser, document: { documentElement: { lang: '' } },
  localStorage: { getItem() { throw Error('Storage disabled'); }, setItem() { throw Error('Storage disabled'); } },
 });
 const tree = module.LanguageProvider({ children: null });
 effects.forEach(fn => fn());
 assert.equal(updates.at(-1), 'en');
 tree.props.value.setLanguage('zh-CN');
 assert.equal(updates.at(-1), 'zh-CN');
 assert.equal(browser.location.searchParams.get('language'), 'ZH');
 assert.equal(browser.location.searchParams.get('section'), 'photo');
 assert.equal(browser.location.hash, '#series');
});

test('all dictionary entries are reversible at the display boundary', () => {
 for (const [source, target] of Object.entries(english)) {
  assert.equal(translate(source, 'en'), target, source);
  assert.equal(translate(source, 'zh-CN'), source, source);
 }
 assert.equal(translate('合成作品 · 我的笔记', 'en'), '合成作品 · 我的笔记');
 assert.equal(translate('Unknown external error', 'en'), 'Unknown external error');
 assert.equal(translate('constructor', 'en'), 'constructor');
});

test('declared templates preserve dynamic titles and format counts', () => {
 assert.equal(translate('查看作品：合成作品', 'en'), 'View photograph: 合成作品');
 assert.equal(translate('删除“合成记录”？此操作无法撤销。', 'en'), 'Delete “合成记录”? This cannot be undone.');
 assert.equal(translate('2 个摄影系列', 'en'), '2 photography series');
 assert.equal(translate('找到 23 条记录', 'en'), '23 records found');
 assert.equal(translate('2026年10月', 'en'), '2026 / 10');
 assert.equal(translate('100 kcal · 蛋白质 10g · 碳水 20g · 脂肪 3g', 'en'), '100 kcal · Protein 10g · Carbs 20g · Fat 3g');
});

test('localized controls preserve values, event handlers and refs', () => {
 const React = require('react');
 const language = compile('../components/language.tsx', {
  './site-motion': motion,
  react: { ...React, useContext: () => ({ language: 'en' }) }, '@/lib/language': { translate },
  'next/navigation': {},
 });
 const onChange = () => {}, ref = { current: null };
 const input = language.LocalizedControl({ as: 'input', value: '计划中', 'aria-label': '状态', placeholder: '待填写', onChange, ref });
 assert.equal(input.type, 'input');
 assert.equal(input.props.value, '计划中');
 assert.equal(input.props['aria-label'], 'Status');
 assert.equal(input.props.placeholder, 'Not entered');
 assert.equal(input.props.onChange, onChange);
 assert.equal(input.props.ref, ref);
});

test('static Chinese labels are translated and localized options keep original values', () => {
 const root = new URL('../', import.meta.url);
 for (const directory of ['app', 'components']) {
  for (const file of readdirSync(new URL(directory + '/', root), { recursive: true })) {
   if (!file.endsWith('.tsx')) continue;
   const source = readFileSync(new URL(directory + '/' + file.replaceAll('\\', '/'), root), 'utf8');
   const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
   function visit(node) {
    const label = ts.isJsxText(node) || (ts.isStringLiteral(node) && ts.isJsxAttribute(node.parent) &&
     ['placeholder','title','aria-label'].includes(node.parent.name.getText(ast)));
    if (label && /[一-龥]/.test(node.text)) {
     assert.ok(english[node.text.trim()], file + ': missing English label for ' + node.text.trim());
    }
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === 'option' && node.children.some(child => child.getText(ast).includes('UiText'))) {
     assert.ok(node.openingElement.attributes.properties.some(prop => ts.isJsxAttribute(prop) && prop.name.getText(ast) === 'value'), file + ': ' + node.getText(ast));
    }
    ts.forEachChild(node, visit);
   }
   visit(ast);
  }
 }
});
