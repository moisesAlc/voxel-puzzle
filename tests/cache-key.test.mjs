import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {root, modules, checkIndex} from '../scripts/cache-key.mjs';

const read = f => readFileSync(path.join(root, f), 'utf8');

test('index.html carries the current cache key', () => {
  const {key, current} = checkIndex();
  assert.ok(current, 'index.html cache key is out of date; run: npm run cache-key');
  assert.match(key, /^[0-9a-f]{10}$/);
});

test('import map versions every src module with one key', () => {
  const {key} = checkIndex();
  const html = read('index.html');
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  for (const m of modules()) assert.equal(map[m], m + '?v=' + key, m);
  assert.ok(map.three, 'three stays mapped');
  assert.ok(html.includes('src="game.js?v=' + key + '"'));
});

test('sources import each other without their own cache keys', () => {
  // A key in a source import would bypass the import map and load a second copy.
  const spec = /(['"])\.{1,2}\/[^'"?]+?\.m?js\?v=/;
  for (const f of ['./game.js', ...modules()]) assert.ok(!spec.test(read(f)), f);
});
