import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterRecords } from './record-search.ts';
const base = { section: 'overview', status: '全部', query: '', from: '', to: '', kind: '', order: 'newest' };
const record = (id, kind, date, detail, title = '记录') => ({ id, kind, date, title, status: '已完成', detail: JSON.stringify(detail), createdAt: date, published: 0, imageId: null });
const records = [record('a', 'meal', '2026-10-19', { notes: '熟重 150g', analysis: { foods: [{ name: '鸡胸肉' }] } }), record('b', 'photo', '2026-10-20', { category: '旅行', tags: ['秋天'] }, 'Lake ＡＢＣ'), record('c', 'book', '2026-10-18', { notes: '读书' }), record('d', 'movie', '2026-10-17', {})];
test('search combines words across food names and notes, with normalized case/width', () => {
 assert.deepEqual(filterRecords(records, { ...base, query: '鸡胸肉 150g' }).map(r => r.id), ['a']);
 assert.deepEqual(filterRecords(records, { ...base, query: '  lake abc 秋天 ' }).map(r => r.id), ['b']);
 assert.deepEqual(filterRecords(records, { ...base, query: '不存在' }), []);
});
test('section, status, kind and inclusive dates compose without changing input', () => {
 assert.deepEqual(filterRecords(records, { ...base, section: 'library', from: '2026-10-17', to: '2026-10-18' }).map(r => r.id), ['c', 'd']);
 assert.deepEqual(filterRecords(records, { ...base, section: 'library', kind: 'movie' }).map(r => r.id), ['d']);
 assert.deepEqual(filterRecords(records, { ...base, status: '计划中' }), []);
 assert.deepEqual(filterRecords(records, { ...base, section: 'photo', query: '旅行' }).map(r => r.id), ['b']);
 assert.deepEqual(filterRecords(records, { ...base, from: '2026-10-20', to: '2026-10-19' }), []);
 assert.deepEqual(records.map(r => r.id), ['a', 'b', 'c', 'd']);
});
test('date ordering and stable tie breaks survive empty queries and legacy details', () => {
 assert.deepEqual(filterRecords(records, { ...base, order: 'oldest' }).map(r => r.id), ['d', 'c', 'a', 'b']);
 assert.equal(filterRecords([{ ...records[0], detail: 'invalid' }], { ...base, query: '记录' }).length, 1);
});
