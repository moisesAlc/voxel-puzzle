// One cache key for every module the browser loads, kept in index.html only.
//
// The JS sources import each other without query strings. index.html holds:
//   - <script src="game.js?v=KEY">
//   - an import map entry "./src/X.mjs": "./src/X.mjs?v=KEY" for every module,
//     so every import of X, from any file, resolves to one versioned URL and
//     one module instance.
// KEY is a hash of game.js and src/*.mjs, so it changes whenever the code does.
//
// Module workers ignore the page's import map. game.js passes the key in the
// worker URL and the worker imports lab-cube.mjs with it; lab-cube's own
// imports inside the worker are not versioned.
//
// Why: GitHub Pages caches files for ~10 minutes, and a module imported with
// two different query strings is loaded twice, as two separate instances.
//
//   node scripts/cache-key.mjs          update index.html (npm run cache-key)
//   node scripts/cache-key.mjs --check  exit 1 if index.html is out of date
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(path.join(root, f), 'utf8');
const IMPORT_MAP = /<script type="importmap">([\s\S]*?)<\/script>/;
const ENTRY = /(<script type="module" src="game\.js)(\?v=[^"]*)?(")/;

export function modules() {
  return readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.mjs')).sort().map(f => './src/' + f);
}

export function computeKey() {
  const hash = createHash('sha256');
  for (const f of ['./game.js', ...modules()]) hash.update(f + '\0' + read(f) + '\0');
  return hash.digest('hex').slice(0, 10);
}

export function renderIndex(html = read('index.html'), key = computeKey()) {
  const match = html.match(IMPORT_MAP);
  if (!match || !ENTRY.test(html)) throw Error('index.html: import map or game.js script not found');
  const imports = {};
  // Keep external entries (three), replace every local one.
  for (const [k, v] of Object.entries(JSON.parse(match[1]).imports || {})) if (!k.startsWith('./')) imports[k] = v;
  for (const m of modules()) imports[m] = m + '?v=' + key;
  return html
    .replace(IMPORT_MAP, '<script type="importmap">' + JSON.stringify({imports}) + '</script>')
    .replace(ENTRY, '$1?v=' + key + '$3');
}

export function checkIndex() {
  const key = computeKey(), html = read('index.html');
  return {key, current: renderIndex(html, key) === html};
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const {key, current} = checkIndex();
  if (process.argv.includes('--check')) {
    if (!current) { console.error('index.html cache key is out of date. Run: npm run cache-key'); process.exit(1); }
    console.log('Cache key ok: ' + key);
  } else if (current) console.log('Cache key ' + key + ', already current');
  else { writeFileSync(path.join(root, 'index.html'), renderIndex()); console.log('Cache key ' + key + ', index.html updated'); }
}
