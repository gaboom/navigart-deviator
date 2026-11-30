import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryStorage, normalizeTable, KEYS } from '../src/core/store.js';

const DEV8 = [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3];
const fresh = () => { const storage = memoryStorage(); return { storage, store: createStore(storage) }; };

test('theme defaults to auto and rejects garbage', () => {
  const { storage, store } = fresh();
  assert.equal(store.getTheme(), 'auto');
  assert.ok(store.setTheme('night'));
  assert.equal(store.getTheme(), 'night');
  assert.equal(store.setTheme('purple'), false);
  assert.equal(store.getTheme(), 'night');
  storage.setItem(KEYS.theme, 'garbage');
  assert.equal(store.getTheme(), 'auto');
});

test('starts empty, saves newest first with the documented shape', () => {
  const { store } = fresh();
  assert.deepEqual(store.listTables(), []);
  const a = store.addTable({ n: 8, dev: DEV8, rounds: 'both', createdAt: '2026-11-17T21:15:08Z' });
  assert.deepEqual(Object.keys(a).sort(), ['createdAt', 'dev', 'id', 'n', 'rounds', 'title']);
  assert.equal(a.title, '');
  assert.match(a.id, /^2026-11-17-[0-9a-z]+$/);
  const b = store.addTable({ n: 6, dev: [0, 1, 0, -1, 0.5, 0], rounds: 'stbd', createdAt: '2026-11-18T08:00:00Z' });
  assert.deepEqual(store.listTables().map(t => t.id), [b.id, a.id]);
  assert.deepEqual(store.getTable(a.id), a);
  assert.equal(store.getTable('nope'), null);
});

test('ids stay unique even when saved in the same millisecond', () => {
  const { store } = fresh();
  const ids = Array.from({ length: 25 }, () => store.addTable({ n: 8, dev: DEV8, createdAt: '2026-11-17T21:15:08Z' }).id);
  assert.equal(new Set(ids).size, 25);
});

test('deviations are stored at 0.5° precision; invalid tables are rejected', () => {
  const { store } = fresh();
  const t = store.addTable({ n: 6, dev: [0.26, -0.26, 1.2, 0, 0, 0] });
  assert.deepEqual(t.dev, [0.5, -0.5, 1, 0, 0, 0]);
  assert.throws(() => store.addTable({ n: 7, dev: [0, 0, 0, 0, 0, 0, 0] }), RangeError);
  assert.throws(() => store.addTable({ n: 8, dev: [1, 2] }), RangeError);
  assert.throws(() => store.addTable({ n: 8, dev: DEV8.map((v, i) => (i ? v : NaN)) }), RangeError);
  assert.throws(() => store.addTable({ n: 8, dev: DEV8, createdAt: 'yesterday' }), RangeError);
  assert.throws(() => store.addTable({ n: 4, dev: [0, 0, 0, 0] }), RangeError); // 4x and 10x are not offered
});

test('rename trims, delete removes, both report misses', () => {
  const { store } = fresh();
  const t = store.addTable({ n: 8, dev: DEV8 });
  assert.equal(store.renameTable(t.id, '  Kittiwake · Main navigation compass  ').title, 'Kittiwake · Main navigation compass');
  assert.equal(store.getTable(t.id).title, 'Kittiwake · Main navigation compass');
  assert.equal(store.renameTable(t.id, '').title, '');
  assert.equal(store.renameTable('nope', 'x'), null);
  assert.equal(store.deleteTable('nope'), false);
  assert.equal(store.deleteTable(t.id), true);
  assert.deepEqual(store.listTables(), []);
});

test('importTable adds once and recognises duplicates', () => {
  const { store } = fresh();
  const shared = { title: 'Seagull', n: 8, dev: DEV8, createdAt: '2026-10-09T14:22:00Z' };
  const first = store.importTable(shared);
  assert.equal(first.duplicate, false);
  assert.equal(first.table.title, 'Seagull');
  const again = store.importTable({ ...shared, createdAt: '2026-10-09T00:00:00Z' });
  assert.equal(again.duplicate, true);
  assert.equal(again.table.id, first.table.id);
  assert.equal(store.listTables().length, 1);
  assert.equal(store.importTable({ ...shared, title: 'Other' }).duplicate, false);
  assert.equal(store.listTables().length, 2);
  assert.equal(store.importTable({ n: 10, dev: new Array(10).fill(0) }), null);
});

test('corrupt storage degrades to defaults instead of throwing', () => {
  const { storage, store } = fresh();
  storage.setItem(KEYS.tables, '{not json');
  assert.deepEqual(store.listTables(), []);
  storage.setItem(KEYS.tables, '"a string"');
  assert.deepEqual(store.listTables(), []);
  const good = { id: 'x', title: '', createdAt: '2026-11-17T21:15:08Z', n: 6, rounds: 'both', dev: [0, 0, 0, 0, 0, 0] };
  storage.setItem(KEYS.tables, JSON.stringify([good, { id: 'bad', n: 8, dev: [1] }, null, 42]));
  assert.deepEqual(store.listTables().map(t => t.id), ['x']);
  storage.setItem(KEYS.active, '[[[');
  assert.equal(store.getActive(), null);
  storage.setItem(KEYS.nav, JSON.stringify({ screen: 'saved' })); // no version envelope
  assert.equal(store.getNav(), null);
});

test('normalizeTable defaults missing rounds and trims titles', () => {
  const t = normalizeTable({ id: 'a', title: '  hi ', createdAt: '2026-11-17T21:15:08Z', n: 6, dev: [0, 0, 0, 0, 0, 0] });
  assert.equal(t.rounds, 'both');
  assert.equal(t.title, 'hi');
  assert.equal(normalizeTable(null), null);
});

test('active session and nav are versioned envelopes', () => {
  const { store } = fresh();
  assert.equal(store.getActive(), null);
  store.setActive({ screen: 'measure', k: 3 });
  assert.deepEqual(store.getActive(), { screen: 'measure', k: 3, v: 1 });
  store.setActive(null);
  assert.equal(store.getActive(), null);
  store.setNav({ screen: 'deviation', id: 'abc', from: 'saved' });
  assert.deepEqual(store.getNav(), { screen: 'deviation', id: 'abc', from: 'saved', v: 1 });
  assert.throws(() => store.setActive('nope'), TypeError);
  assert.throws(() => store.setNav([1, 2]), TypeError);
});

test('eraseAll removes only deviator.* keys', () => {
  const { storage, store } = fresh();
  store.setTheme('night');
  store.addTable({ n: 8, dev: DEV8 });
  store.setActive({ screen: 'setup' });
  store.setNav({ screen: 'saved' });
  storage.setItem('other.app', 'keep me');
  assert.equal(store.eraseAll(), 4);
  assert.equal(storage.getItem('other.app'), 'keep me');
  assert.equal(storage.length, 1);
  assert.deepEqual(store.listTables(), []);
  assert.equal(store.getTheme(), 'auto');
});

test('a throwing or full storage never throws; writeOk reports it', () => {
  const broken = {
    length: 0, key: () => null,
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('denied'); }
  };
  const store = createStore(broken);
  assert.equal(store.getTheme(), 'auto');
  assert.deepEqual(store.listTables(), []);
  assert.equal(store.getActive(), null);
  assert.equal(store.setTheme('night'), false);
  assert.equal(store.writeOk, false);
  const t = store.addTable({ n: 8, dev: DEV8 }); // still returns the table so the UI can proceed
  assert.equal(t.n, 8);
  assert.equal(store.writeOk, false);
  assert.equal(store.eraseAll(), 0);
});
