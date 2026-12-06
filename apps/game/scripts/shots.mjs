// Drives the single-file build in headless Chromium: new game, a week, to the end of the regular season, standings,
// schedule, a box score, the back button, the playoffs to the end; then three hosted variants (Worker throwing, storage
// throwing, inside <iframe sandbox="allow-scripts">), each new game to a pasted-save round trip. Saves screenshots
// at 1280 and 390 wide (home in light and dark) and log.json (console errors, network requests, timings).
// Usage: node apps/game/scripts/shots.mjs [outDir]   (build first: npm -w apps/game run build:single)
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const pageFile = resolve(here, '../dist-single/index.html');
const out = resolve(process.argv[2] ?? join(process.cwd(), 'shots-game'));
if (!existsSync(pageFile)) throw new Error(`build first: ${pageFile} is missing`);
mkdirSync(out, { recursive: true });
const url = pathToFileURL(pageFile).href;
const log = { errors: [], network: [], timings: {}, checks: {} };

const browser = await chromium.launch();
async function open(opts, init) {
  const ctx = await browser.newContext(opts);
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.errors.push(`${m.type()}: ${m.text()}`); });
  p.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  p.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('http://127.0.0.1:')) log.network.push(u); });
  return { ctx, p };
}
const shot = async (p, name, width) => {
  await p.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await p.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; });
  await p.waitForTimeout(150);
  await p.screenshot({ path: join(out, `${name}-${width}.png`), fullPage: true });
};
const both = async (p, name) => { await shot(p, name, 1280); await shot(p, name, 390); await p.setViewportSize({ width: 1280, height: 900 }); };
const idle = (p) => p.waitForFunction(() => !document.querySelector('.topbar')?.classList.contains('busy'));
async function sim(p, stop) {
  await p.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; });
  const t0 = Date.now();
  await p.click(`.sim button[data-stop="${stop}"]`);
  await p.waitForFunction(() => document.querySelector('.topbar')?.classList.contains('busy') === false && document.querySelector('.status')?.textContent !== '', null, { timeout: 120_000 });
  const ms = Date.now() - t0;
  const status = await p.textContent('.status');
  return { ms, status };
}

// 1. A fresh page (light): the new game page.
const { ctx, p } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
await p.goto(url);
await p.waitForSelector('.new-game');
log.checks.preselected = await p.$eval('input[name=club]:checked', (e) => e.value);
log.checks.title = await p.title();
await both(p, '01-new-game');

// 2. Start with Vancouver; play a week.
await p.click('#start');
await p.waitForSelector('.home-grid');
log.checks.buttonsRegular = await p.$$eval('.sim button', (b) => b.map((x) => x.textContent));
log.timings.week = await sim(p, 'week');
log.timings.nextGame = await sim(p, 'nextUserGame');
await p.waitForSelector('.home-grid');
await both(p, '02-home-light');
await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
await both(p, '03-home-dark');
await p.evaluate(() => document.documentElement.removeAttribute('data-theme'));

// 3. To the end of the regular season (timed).
log.timings.toEndOfSeason = await sim(p, 'seasonEnd');
log.checks.buttonsPlayoffs = await p.$$eval('.sim button', (b) => b.map((x) => x.textContent));
log.checks.topbar = await p.textContent('.bar');

// 4. Standings (division, wild card, league), schedule, a box score; the back button.
await p.click('.nav a[href="#/standings"]');
await p.waitForSelector('.standings');
await both(p, '04-standings-division');
await p.click('.tabs a[href="#/standings/wildcard"]');
await p.waitForSelector('.standings');
await shot(p, '05-standings-wildcard', 1280);
await p.setViewportSize({ width: 1280, height: 900 });
// Sorting by a header button from the keyboard.
await p.focus('.standings table thead th:nth-child(11) button');
await p.keyboard.press('Enter');
log.checks.sortedByGf = await p.$eval('.standings table thead th:nth-child(11)', (e) => e.getAttribute('aria-sort'));
await p.click('.nav a[href="#/schedule"]');
await p.waitForSelector('.scores');
await both(p, '06-schedule-day');
await p.click('.tabs a[href="#/schedule/club"]');
await p.waitForSelector('.page-schedule table');
await shot(p, '07-schedule-club', 1280);
await p.setViewportSize({ width: 1280, height: 900 });
const boxLink = await p.$$eval('.page-schedule table a[href^="#/game/"]', (a) => a.map((x) => x.getAttribute('href')));
await p.click(`a[href="${boxLink[boxLink.length - 1]}"]`);
await p.waitForSelector('.box-head');
log.checks.boxHash = await p.evaluate(() => location.hash);
await both(p, '08-box-score');
await p.goBack();
await p.waitForSelector('.page-schedule table');
log.checks.backButton = await p.evaluate(() => location.hash);
// A box score straight from its address (reload).
await p.goto(`${url}${log.checks.boxHash}`);
await p.waitForSelector('.box-head');
log.checks.boxReload = await p.evaluate(() => location.hash);

// 5. The playoffs: next round, then to the end.
log.timings.round = await sim(p, 'roundEnd');
log.timings.toEnd = await sim(p, 'end');
log.checks.buttonsDone = await p.$$eval('.sim button', (b) => b.map((x) => x.textContent));
log.checks.done = await p.textContent('.bar-date');
await p.click('.nav a[href="#/home"]');
await p.waitForSelector('.home-grid');
await shot(p, '09-home-season-over', 1280);
// An older, trimmed game: the first day's.
await p.goto(`${url}#/schedule/2026-10-01`);
await p.waitForSelector('.scores, .page-schedule');
const firstBox = await p.$$eval('.scores a[href^="#/game/"]', (a) => a.map((x) => [x.getAttribute('href'), x.textContent]));
log.checks.firstDayLinks = firstBox.slice(0, 3);
const trimmed = firstBox.find(([, t]) => t === 'Summary');
if (trimmed) { await p.click(`a[href="${trimmed[0]}"]`); await p.waitForSelector('.box-head'); await shot(p, '10-box-trimmed', 1280); }
await ctx.close();

// 6. Hosted variants: in each, new game → Play next game → To end of season → standings → a box score → the save as
// text → load it back from pasted text, with no page errors.
async function flow(f, label, shotPage) {
  const t = {};
  const errors0 = log.errors.length;
  await f.waitForSelector('#start', { timeout: 30_000 });
  t.engine = await f.evaluate(() => (document.querySelector('.notice.engine')?.hidden === false ? 'in-thread fallback' : 'worker'));
  t.storageNotice = await f.evaluate(() => { const n = [...document.querySelectorAll('.notice:not(.engine)')].find((x) => !x.hidden); return n ? n.textContent : null; });
  await f.click('#start');
  await f.waitForSelector('.home-grid');
  t.nextGame = await sim(f, 'nextUserGame');
  t.toEndOfSeason = await sim(f, 'seasonEnd');
  await f.click('.nav a[href="#/standings"]');
  await f.waitForSelector('.standings table');
  await f.click('.nav a[href="#/schedule"]');
  await f.waitForSelector('.scores a[href^="#/game/"]');
  await f.click('.scores a[href^="#/game/"]');
  await f.waitForSelector('.box-head');
  const before = await f.evaluate(() => document.querySelector('.brand-rec')?.textContent);
  await f.click('.nav a[href="#/saves"]');
  await f.waitForSelector('#show-save');
  t.ways = await f.textContent('.ways');
  await f.click('#show-save');
  await f.waitForFunction(() => document.querySelector('#save-text')?.value.length > 0);
  const text = await f.evaluate(() => document.querySelector('#save-text').value);
  t.saveTextKB = Math.round(text.length / 1024);
  t.compressed = text.startsWith('hgm1:');
  await f.click('button:text("Copy")');
  await f.waitForTimeout(100);
  t.copyNote = await f.textContent('#save-text ~ p');
  if (shotPage) await shotPage();
  // A fresh game, then the pasted save.
  await f.click('a[href="#/new"]');
  await f.waitForSelector('#start');
  await f.click('input[name=club][value=TOR]');
  await f.click('#start');
  await f.waitForSelector('.home-grid');
  await f.click('.nav a[href="#/saves"]');
  await f.waitForSelector('#load-text');
  await f.fill('#load-text', text);
  await f.click('#load-pasted');
  await f.waitForSelector('.home-grid');
  const after = await f.evaluate(() => document.querySelector('.brand-rec')?.textContent);
  t.roundTrip = before === after && (await f.textContent('.brand')).includes('VAN') ? 'same club and record' : `DIFFERENT: ${before} / ${after}`;
  t.pageErrors = log.errors.slice(errors0);
  log.variants[label] = t;
}
log.variants = {};

// Worker throwing on construction.
{
  const v = await open({ viewport: { width: 1280, height: 900 } }, () => { window.Worker = function () { throw new Error('Worker blocked by policy'); }; });
  await v.p.goto(url);
  await flow(v.p, 'workerThrows');
  await v.ctx.close();
}
// Storage throwing on every access.
{
  const v = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }, () => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new Error('blocked'); } });
    try { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); } catch { /* ignore */ }
  });
  await v.p.goto(url);
  await flow(v.p, 'storageThrows', async () => { await v.p.screenshot({ path: join(out, '11-saves-storage-blocked-390-dark.png'), fullPage: true }); });
  await v.ctx.close();
}
// Inside <iframe sandbox="allow-scripts">: opaque origin, no forms, no downloads, no storage. Over http (as a host
// would serve it) and from file:// (where the frame may not even change its own address).
async function sandboxed(label, hostUrl, pageUrl, shotName) {
  const host = `<!doctype html><meta charset="utf-8"><title>Sandbox host</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" src="${pageUrl}"></iframe>`;
  const v = await open({ viewport: { width: 1280, height: 900 } });
  if (hostUrl === null) {
    const file = join(out, '_sandbox-host.html');
    writeFileSync(file, host);
    await v.p.goto(pathToFileURL(file).href);
  } else {
    hostHtml = host;
    await v.p.goto(hostUrl);
  }
  await v.p.waitForTimeout(300);
  const f = v.p.frames().find((x) => x !== v.p.mainFrame());
  await flow(f, label, shotName ? async () => { await v.p.screenshot({ path: join(out, shotName) }); } : undefined);
  log.variants[label].origin = await f.evaluate(() => self.origin);
  await v.ctx.close();
}
let hostHtml = '';
const { createServer } = await import('node:http');
const { readFileSync, rmSync } = await import('node:fs');
const server = createServer((req, res) => {
  if (req.url === '/host.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(hostHtml); return; }
  if (req.url === '/' || req.url === '/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(pageFile)); return; }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
await sandboxed('sandboxedIframeHttp', `${base}/host.html`, `${base}/index.html`, '12-saves-sandboxed-iframe-1280.png');
server.close();
await sandboxed('sandboxedIframeFile', null, url);
rmSync(join(out, '_sandbox-host.html'), { force: true });

await browser.close();
writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
