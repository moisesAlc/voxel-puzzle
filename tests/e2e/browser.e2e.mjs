// Browser smoke test: the real page in headless Chromium with software WebGL
// (SwiftShader). Catches what the unit tests cannot: a module graph that
// fails to link, a blank scene, a broken Lab worker, stale cache keys.
//
//   npm install --no-save playwright@1.56.1 three@0.180.0
//   npx playwright install chromium     (or set CHROME_PATH to a local Chrome)
//   npm run test:e2e
//
// Three.js is served from node_modules in place of the jsDelivr CDN, so the
// test does not depend on the network.
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {chromium} from 'playwright';
import {root, checkIndex} from '../../scripts/cache-key.mjs';

const threeRoot = path.resolve(path.dirname(createRequire(import.meta.url).resolve('three')), '..');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.css': 'text/css'};

let server, base, browser;

before(async () => {
  server = createServer(async (req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep) || rel.split('/').some(p => p.startsWith('.'))) { res.writeHead(403); return res.end(); }
    try {
      const body = await readFile(file);
      res.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'});
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port + '/';
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
});

after(async () => { await browser?.close(); await new Promise(r => server?.close(r) ?? r()); });

// Fresh page (empty localStorage), phone-sized, with CDN routed locally and
// every page error collected.
async function openGame() {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
  await context.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace('/npm/three@0.180.0/', '');
    try { await route.fulfill({body: await readFile(path.join(threeRoot, rel)), contentType: 'text/javascript'}); }
    catch { await route.fulfill({status: 404}); }
  });
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  // Chrome logs a vibrate() before the first tap as an error; it is harmless.
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('navigator.vibrate')) errors.push('console: ' + m.text()); });
  page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));
  page.on('request', r => requests.push(new URL(r.url())));
  await page.goto(base);
  return {context, page, errors, requests};
}

// Share of scene pixels that differ from the page background. The canvas is
// transparent and the background is a vertical gradient, so each pixel is
// compared with the left edge of its own row.
async function drawnShare(page) {
  const png = (await page.locator('#scene').screenshot()).toString('base64');
  return page.evaluate(async data => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const {data: px, width, height} = g.getImageData(0, 0, c.width, c.height);
    let differ = 0;
    for (let y = 0; y < height; y++) {
      const r = y * width * 4;
      for (let x = 0; x < width; x++) {
        const i = r + x * 4;
        if (Math.abs(px[i] - px[r]) + Math.abs(px[i + 1] - px[r + 1]) + Math.abs(px[i + 2] - px[r + 2]) > 60) differ++;
      }
    }
    return differ / (width * height);
  }, png);
}

// Screenshot at the end of each test, kept as a CI artifact.
const shots = path.join(root, 'e2e-results');
async function snap(page, name) { await mkdir(shots, {recursive: true}); await page.screenshot({path: path.join(shots, name + '.png')}).catch(() => {}); }

const scoreOf = async page => Number((await page.textContent('#score')).split('/')[0]);

test('campaign renders with WebGL and no errors', async () => {
  const {context, page, errors} = await openGame();
  try {
    await page.waitForSelector('#scene canvas', {timeout: 30000});
    await page.waitForFunction(() => document.querySelectorAll('#queue button').length > 0, null, {timeout: 30000});
    assert.equal(await page.locator('#scene [role=alert]').count(), 0, 'WebGL fallback message shown');
    assert.equal(await page.locator('#slots > *').count(), 5);
    assert.match(await page.textContent('#score'), /^0 \/ \d+ cubos$/);
    const drawn = await drawnShare(page);
    assert.ok(drawn > 0.05, 'scene looks empty: ' + (drawn * 100).toFixed(1) + '% of pixels differ from the background');
    await page.waitForTimeout(500);
    assert.deepEqual(errors, []);
  } finally { await snap(page, 'campaign'); await context.close(); }
});

test('modules load once each, through the import map key', async () => {
  const {context, page, errors, requests} = await openGame();
  try {
    await page.waitForFunction(() => document.querySelectorAll('#queue button').length > 0, null, {timeout: 30000});
    const {key} = checkIndex();
    const local = requests.filter(u => u.origin + '/' === base && /\.m?js$/.test(u.pathname));
    assert.ok(local.some(u => u.pathname === '/game.js' && u.search === '?v=' + key), 'game.js loaded with current key');
    const src = local.filter(u => u.pathname.startsWith('/src/'));
    assert.ok(src.length > 5, 'src modules requested');
    for (const u of src) assert.equal(u.search, '?v=' + key, u.pathname + ' loaded without the key');
    const paths = src.map(u => u.pathname);
    assert.equal(new Set(paths).size, paths.length, 'a module was loaded twice');
    assert.deepEqual(errors, []);
  } finally { await snap(page, 'modules'); await context.close(); }
});

test('selecting a collector collects cubes', async () => {
  const {context, page, errors} = await openGame();
  try {
    await page.waitForFunction(() => document.querySelectorAll('#queue button').length > 0, null, {timeout: 30000});
    await page.click('#rotate'); // the training's first step asks for a rotation
    const collector = page.locator('#queue button:not([disabled])').first();
    await collector.waitFor({timeout: 10000});
    await collector.click();
    await page.waitForFunction(() => Number(document.querySelector('#score').textContent.split('/')[0]) > 0, null, {timeout: 20000});
    assert.ok(await scoreOf(page) > 0);
    assert.deepEqual(errors, []);
  } finally { await snap(page, 'collect'); await context.close(); }
});

test('Lab generates a certified cube in the worker', {timeout: 180000}, async () => {
  const {context, page, errors} = await openGame();
  try {
    await page.waitForFunction(() => document.querySelectorAll('#queue button').length > 0, null, {timeout: 30000});
    await page.click('#nav-open');
    await page.click('#lab-open');
    await page.selectOption('#lab-model', 'cube');
    await page.selectOption('#lab-generator', 'p02');
    await page.fill('#lab-seed', '1');
    await page.click('#lab-start');
    await page.waitForFunction(() => !document.querySelector('#lab-dialog').open || document.querySelector('#lab-error').textContent,
      null, {timeout: 150000});
    assert.equal(await page.textContent('#lab-error'), '');
    assert.match(await page.textContent('#level-label'), /Cubo/);
    assert.match(await page.textContent('#score'), /^0 \/ \d+ cubos$/);
    assert.deepEqual(errors, []);
  } finally { await snap(page, 'lab'); await context.close(); }
});
