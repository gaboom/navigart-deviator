import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeShare, parseShare, shareText, SHARE_ORIGIN } from '../src/core/share.js';

const T = { id: 'x', title: 'Seagull · Main & "nav" compass', createdAt: '2026-10-09T14:22:00Z', n: 8, rounds: 'stbd', dev: [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3] };

test('encode then parse round-trips every field, including awkward titles', () => {
  const back = parseShare(encodeShare(T));
  assert.deepEqual(back, { title: T.title, n: 8, dev: T.dev, createdAt: T.createdAt, rounds: 'stbd' });
});

test('an empty title is omitted and imports as empty', () => {
  const h = encodeShare({ ...T, title: '' });
  assert.ok(!h.includes('title='));
  assert.equal(parseShare(h).title, '');
});

test('older links without c= and r= still import', () => {
  const t = parseShare('#t=v1&title=Old&d=2026-10-09&n=6&dev=0,1,0,-1,0.5,0');
  assert.equal(t.createdAt, '2026-10-09T00:00:00Z');
  assert.equal(t.rounds, 'both');
  assert.equal(parseShare('#t=v1&d=2026-10-09&n=6&dev=0,1,0,-1,0.5,0&r=weird').rounds, 'both');
});

test('invalid or hostile hashes are rejected without throwing', () => {
  const bad = [
    '', '#', '#t=v2&d=2026-10-09&n=8&dev=0,0,0,0,0,0,0,0',
    '#t=v1&d=2026-10-09&n=4&dev=0,0,0,0', '#t=v1&d=2026-10-09&n=10&dev=0,0,0,0,0,0,0,0,0,0',
    '#t=v1&d=2026-10-09&n=8&dev=1,2,3', '#t=v1&d=2026-10-09&n=8&dev=a,b,c,d,e,f,g,h',
    '#t=v1&d=2026-10-09&n=8&dev=0,0,0,0,0,0,0,999', '#t=v1&d=2026-10-09&n=8&dev=0,0,0,0,0,0,0,Infinity',
    '#t=v1&n=8&dev=0,0,0,0,0,0,0,0', '#t=v1&d=yesterday&n=8&dev=0,0,0,0,0,0,0,0', '#t=v1&d=2026-13-45&n=8&dev=0,0,0,0,0,0,0,0',
    '#t=v1&c=not-a-time&n=8&dev=0,0,0,0,0,0,0,0'
  ];
  for (const h of bad) assert.equal(parseShare(h), null, h);
  assert.equal(parseShare(null), null);
  assert.equal(parseShare(undefined), null);
});

test('long titles are clipped', () => {
  const t = parseShare(`#t=v1&d=2026-10-09&n=6&dev=0,0,0,0,0,0&title=${'x'.repeat(500)}`);
  assert.equal(t.title.length, 120);
});

test('chat text lists every heading and ends with the import link', () => {
  const text = shareText(T, T.title);
  const lines = text.split('\n');
  assert.equal(lines.length, 1 + 8 + 1);
  assert.equal(lines[0], `${T.title} · deviation (2026-10-09)`);
  assert.equal(lines[1], '000: 2°W');          // −1.5 rounds half away from zero
  assert.equal(lines[3], '090: 4°E');
  assert.ok(lines[9].startsWith(SHARE_ORIGIN + '#t=v1'));
  assert.deepEqual(parseShare(lines[9].slice(SHARE_ORIGIN.length)).dev, T.dev);
});
