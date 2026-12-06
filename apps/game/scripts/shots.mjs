// Drives the single-file build in headless Chromium: new game, a week, to the end of the regular season, standings,
// schedule, a box score, the back button, the playoffs to the end; then three hosted variants (Worker throwing, storage
// throwing, inside <iframe sandbox="allow-scripts">), each new game to a pasted-save round trip. Saves screenshots
// at 1280 and 390 wide (night edition, dark only) and log.json (console errors, network requests, timings).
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
  await p.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; window.scrollTo(0, 0); });
  await p.waitForTimeout(150);
  await p.screenshot({ path: join(out, `${name}-${width}.png`), fullPage: true });
};
const both = async (p, name) => { await shot(p, name, 1280); await shot(p, name, 390); await p.setViewportSize({ width: 1280, height: 900 }); };
const idle = (p) => p.waitForFunction(() => !document.querySelector('.topbar')?.classList.contains('busy'));
async function sim(p, stop) {
  await p.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; window.scrollTo(0, 0); });
  const t0 = Date.now();
  await p.click(`.sim button[data-stop="${stop}"]`);
  await p.waitForFunction(() => document.querySelector('.topbar')?.classList.contains('busy') === false && document.querySelector('.status')?.textContent !== '', null, { timeout: 120_000 });
  const ms = Date.now() - t0;
  const status = await p.textContent('.status');
  return { ms, status };
}


// The owner's pages, on a page or a frame: scratch a fourth-liner from the roster; take the forwards from the coach and
// swap the first- and fourth-line centres; pick the scratched man into a line (refused, old line kept); tactics; stats
// sorted and filtered; a player page. Returns what it saw.
const go = async (f, hash, sel) => { await f.click(`a[href="${hash}"]`); await f.waitForSelector(sel); };
async function ownerPages(f, shots) {
  const t = {};
  await go(f, '#/roster', 'button[data-scratch]');
  if (shots) await shots('13-roster');
  const victim = await f.evaluate(() => {
    const rows = [...document.querySelectorAll('.page-roster tbody tr')];
    const r = rows.find((x) => /Line 4 (LW|RW)/.test(x.textContent)) ?? rows.find((x) => x.querySelector('button[data-scratch]'));
    const b = r.querySelector('button[data-scratch]');
    return { id: b.dataset.scratch, name: r.querySelector('a.plink').textContent };
  });
  await f.click(`button[data-scratch="${victim.id}"]`);
  await f.waitForFunction((id) => document.querySelector(`button[data-scratch="${id}"]`)?.textContent === 'Dress', victim.id);
  t.scratch = { ...victim, rowStatus: await f.evaluate((id) => document.querySelector(`button[data-scratch="${id}"]`).closest('tr').querySelector('.st').textContent, victim.id) };

  await go(f, '#/lines', '[data-coach="forwards"]');
  if (shots) await shots('14-lines-coach');
  await f.click('[data-coach="forwards"]');
  await f.waitForFunction(() => !document.querySelector('select[data-group="forwards"]').disabled);
  const slot = (u, k) => `select[data-group="forwards"][data-unit="${u}"][data-slot="${k}"]`;
  const c1 = await f.$eval(slot(0, 1), (e) => e.value), c4 = await f.$eval(slot(3, 1), (e) => e.value);
  await f.selectOption(slot(0, 1), c4);
  await f.waitForFunction(([a, b]) => document.querySelector(a)?.value === b, [slot(3, 1), c1]);
  t.swap = { firstLineCentreNow: await f.$eval(slot(0, 1), (e) => e.value), fourthLineCentreNow: await f.$eval(slot(3, 1), (e) => e.value), promoted: c4, demoted: c1 };
  await f.selectOption(slot(1, 1), victim.id);
  await f.waitForSelector('.alert:not([hidden])');
  t.refused = await f.textContent('.alert');
  t.refusedKeptOld = (await f.$eval(slot(1, 1), (e) => e.value)) !== victim.id;
  if (shots) await shots('15-lines-refused');
  // A defenceman at forward: allowed, and marked on the page and in the status. Put back after.
  const rw4 = await f.$eval(slot(3, 2), (e) => e.value);
  const d = await f.$eval(slot(3, 2), (e) => e.querySelector('optgroup[label^="Out of position"] option').value);
  await f.selectOption(slot(3, 2), d);
  await f.waitForSelector('.slot.off .oop');
  t.outOfPosition = { mark: await f.textContent('.slot.off .oop'), status: await f.textContent('.status'), groups: await f.$eval(slot(3, 2), (e) => [...e.querySelectorAll('optgroup')].map((g) => g.label)) };
  if (shots) await shots('15b-lines-out-of-position');
  await f.selectOption(slot(3, 2), rw4);
  await f.waitForFunction(() => document.querySelector('.slot.off .oop') === null);

  await go(f, '#/tactics', '.tactic input');
  await f.click('input[name="t-forecheck"][value="aggressive"]');
  await f.waitForFunction(() => document.querySelector('input[name="t-forecheck"][value="aggressive"]')?.checked && /Counts from the next game/.test(document.querySelector('.status').textContent));
  t.tactics = await f.$$eval('.tactic', (x) => x.map((e) => `${e.querySelector('legend').textContent}: ${[...e.querySelectorAll('.choice')].map((c) => c.textContent).join(' | ')}`));
  if (shots) await shots('16-tactics');

  // A short bench: the warning, then everyone dressed again.
  await go(f, '#/roster', 'button[data-scratch]');
  // Out of 26 skaters (one already scratched), scratch until 16 are left: the coach cannot fill 18.
  const out = await f.$eval('.page-roster table', (table) => {
    const can = [...table.querySelectorAll('tbody tr')].map((r) => r.querySelector('button[data-scratch]')).filter((b) => b?.textContent === 'Scratch');
    const left = can.length;
    return can.slice(-(left - 16)).map((b) => b.dataset.scratch);
  });
  for (const id of out) {
    await f.click(`button[data-scratch="${id}"]`);
    await f.waitForFunction((x) => document.querySelector(`button[data-scratch="${x}"]`)?.textContent === 'Dress', id);
  }
  t.shortBench = { status: await f.textContent('.status'), dressed: await f.textContent('.dressed') };
  if (shots) await shots('13b-roster-short-bench');
  for (const id of out) {
    await f.click(`button[data-scratch="${id}"]`);
    await f.waitForFunction((x) => document.querySelector(`button[data-scratch="${x}"]`)?.textContent === 'Scratch', id);
  }
  return t;
}

/** Plays `n` of the user's games, then reads the even-strength TOI of two men from the club's last `n` box scores. */
async function lineTakesEffect(f, n, promoted, demoted) {
  for (let i = 0; i < n; i++) await sim(f, 'nextUserGame');
  await go(f, '#/schedule', '.month-name');
  await f.click('.tabs a[href="#/schedule/club"]');
  await f.waitForSelector('.page-schedule table');
  const links = await f.$$eval('.page-schedule table a[href^="#/game/"]', (a) => a.map((x) => x.getAttribute('href')));
  const es = { promoted: [], demoted: [] };
  for (const href of links.slice(-n)) {
    await f.click(`a[href="${href}"]`);
    await f.waitForSelector('.box-head');
    const read = (id) => f.evaluate((pid) => {
      const a = document.querySelector(`table a.plink[href="#/player/${pid}"]`);
      if (!a) return null;
      const cells = [...a.closest('tr').children].map((td) => td.textContent);
      const sec = (x) => { const [m, s2] = x.split(':').map(Number); return m * 60 + (s2 || 0); };
      return (sec(cells.at(-1)) - sec(cells.at(-2)) - sec(cells.at(-3))) / 60;
    }, id);
    es.promoted.push(await read(promoted));
    es.demoted.push(await read(demoted));
    await f.click('.back a');
    await f.waitForSelector('.page-schedule');
    await f.click('.tabs a[href="#/schedule/club"]');
    await f.waitForSelector('.page-schedule table');
  }
  const mean = (xs) => xs.filter((x) => x !== null).reduce((a, b) => a + b, 0) / Math.max(1, xs.filter((x) => x !== null).length);
  return { evenStrengthMinutes: { promoted: +mean(es.promoted).toFixed(1), demoted: +mean(es.demoted).toFixed(1) }, games: n };
}

async function statsChecks(f, shots) {
  const t = {};
  await go(f, '#/stats', '.stats-out table');
  await f.click('th[data-key="g"] button');
  await f.waitForFunction(() => document.querySelector('th[data-key="g"]')?.getAttribute('aria-sort') === 'descending');
  const col = (key) => f.evaluate((k) => { const th = document.querySelector(`.stats-out th[data-key="${k}"]`); const i = [...th.parentElement.children].indexOf(th); return [...document.querySelectorAll('.stats-out tbody tr')].map((tr) => tr.children[i].textContent); }, key);
  const g = (await col('g')).map(Number);
  t.sortedByGoals = g.every((x, i) => i === 0 || x <= g[i - 1]);
  t.rows = g.length;
  t.pager = await f.textContent('.pager [role=status]');
  if (shots) await shots('18-stats-skaters');
  await f.click('#st-next');
  await f.waitForFunction(() => /^51/.test(document.querySelector('.pager [role=status]').textContent));
  const g2 = (await col('g')).map(Number);
  t.page2Continues = g2[0] <= g[g.length - 1];
  await f.selectOption('#st-club', 'VAN');
  await f.selectOption('#st-pos', 'D');
  await f.waitForFunction(() => [...document.querySelectorAll('.stats-out tbody tr')].every((tr) => tr.textContent.includes('VAN')) && document.querySelectorAll('.stats-out tbody tr').length < 15);
  const pos = await col('position');
  t.vanDefence = { rows: pos.length, positions: [...new Set(pos)] };
  await f.click('.tabs a[href="#/stats/goalies"]');
  await f.waitForFunction(() => document.querySelector('.stats-out th[data-key="gaa"]'));
  await f.selectOption('#st-club', '');
  await f.waitForFunction(() => document.querySelectorAll('.stats-out tbody tr').length > 15);
  await f.click('th[data-key="gaa"] button');
  await f.waitForFunction(() => document.querySelector('th[data-key="gaa"]')?.getAttribute('aria-sort') === 'ascending');
  const gaa = (await col('gaa')).map(Number);
  t.goaliesByGaaAscending = gaa.every((x, i) => i === 0 || x >= gaa[i - 1]);
  t.minGpNote = await f.textContent('#st-min-note');
  if (shots) await shots('19-stats-goalies');
  await f.click('.stats-out a.plink');
  await f.waitForSelector('.ratings');
  t.playerPage = { name: await f.textContent('.pl-id h1'), groups: await f.$$eval('.rgroup h3', (x) => x.map((e) => e.textContent)), logRows: await f.$$eval('.page-player tbody tr', (x) => x.length), focus: await f.evaluate(() => document.activeElement?.tagName) };
  if (shots) await shots('17-player-goalie');
  return t;
}

// 1. A fresh page: the new game page.
const { ctx, p } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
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
// Play next game lands on the box score of the game just played; the day stays open on home.
await p.waitForSelector('.box-head');
log.checks.nextGameHash = await p.evaluate(() => location.hash);
await both(p, '02a-box-after-next-game');
await p.click('.nav a[href="#/home"]');
await p.waitForSelector('.home-grid');
log.checks.openDayToday = await p.$eval('.week .wd.today', (e) => e.textContent);
await both(p, '02-home');
await p.click('.nav a[href="#/schedule"]');
await p.waitForSelector('.cal-grid');
// Task 18: select a future day with a game (outlined cell, side-panel button; at 390 the row and its button), press the button.
{
  const target = await p.$eval('.cell.pickable:has(.game)', (c) => c.getAttribute('data-date'));
  await p.click(`.cell[data-date="${target}"] button.n`);
  await p.waitForSelector('.cell.sel');
  await both(p, '06c-calendar-selected');
  log.checks.selected = await p.$eval('.cal-side', (e) => e.textContent);
  await p.click('.cal-side button.primary');
  await p.waitForFunction(() => document.querySelector('.topbar')?.classList.contains('busy') === false && /Played/.test(document.querySelector('.status')?.textContent ?? ''), null, { timeout: 60_000 });
  await p.waitForSelector('.cal-grid');
  log.checks.afterSimToDate = { wanted: target, bar: await p.textContent('.bar-date'), selected: await p.$$eval('.cell.sel', (c) => c.length) };
  await both(p, '06d-calendar-after-sim');
}
await p.click('.nav a[href="#/home"]');
await p.waitForSelector('.home-grid');

// 2b. The owner's pages: roster, a scratch, lines (a swap that takes effect, a refused pick), tactics, stats, a player,
// a club page, the playoff picture.
const shots2 = async (name) => both(p, name);
log.checks.owner = await ownerPages(p, shots2);
log.checks.lineTakesEffect = await lineTakesEffect(p, 3, log.checks.owner.swap.promoted, log.checks.owner.swap.demoted);
await p.goto(`${url}#/player/${log.checks.owner.swap.promoted}`);
await p.waitForSelector('.ratings');
await both(p, '17-player');
log.checks.stats = await statsChecks(p, shots2);
await p.goto(`${url}#/club/TOR`);
await p.waitForSelector('.page-club table');
await both(p, '23-club-tor');
await p.goto(`${url}#/playoffs`);
await p.waitForSelector('.series');
log.checks.playoffPicture = await p.$$eval('.series', (x) => x.length);
await both(p, '20-playoffs-picture');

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
await p.waitForSelector('.cal-grid');
await both(p, '06-calendar-month');
// Owner comment: Stats filtered to one club numbers the rows by league place.
{
  await p.click('.nav a[href="#/stats"]');
  await p.waitForSelector('.stats-out table');
  await p.selectOption('#st-club', 'VAN');
  await p.waitForFunction(() => [...document.querySelectorAll('.stats-out tbody tr')].every((tr) => tr.textContent.includes('VAN')));
  log.checks.statsRanksVan = await p.$$eval('.stats-out tbody tr td.rank', (c) => c.map((x) => x.textContent).slice(0, 8));
  await both(p, '18b-stats-club');
  await p.selectOption('#st-club', '');
  await p.click('.nav a[href="#/schedule"]');
  await p.waitForSelector('.cal-grid');
}
await p.click('.tabs a[href="#/schedule/day"]');
await p.waitForSelector('.scores');
await both(p, '06b-calendar-day');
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
await p.click('.nav a[href="#/playoffs"]');
await p.waitForSelector('.bracket');
log.checks.bracket = { series: await p.$$eval('.bracket a.series', (x) => x.length), champion: await p.textContent('.champion').catch(() => null) };
await both(p, '21-bracket');
await p.click('.bracket a.series');
await p.waitForSelector('.page-playoffs .scores');
log.checks.seriesGames = await p.$$eval('.page-playoffs .scoreboard', (x) => x.length);
await shot(p, '22-series', 1280);
await p.setViewportSize({ width: 1280, height: 900 });
await p.click('.nav a[href="#/home"]');
await p.waitForSelector('.home-grid');
await shot(p, '09-home-season-over', 1280);
// Export to a file, start another game, load the file: the same club, record and lines.
await p.click('.nav a[href="#/saves"]');
await p.waitForSelector('#show-save');
await both(p, '24-saves');
const linesBefore = await (async () => { await p.click('.nav a[href="#/roster"]'); await p.click('a[href="#/lines"]'); await p.waitForSelector('.lines select'); return p.$$eval('select[data-group="forwards"]', (x) => x.map((e) => e.value).join(',')); })();
const recBefore = await p.textContent('.brand-rec');
await p.click('.nav a[href="#/saves"]');
await p.waitForSelector('#show-save');
const [download] = await Promise.all([p.waitForEvent('download'), p.click('button:text("Download .json")')]);
const savePath = join(out, '_save.json');
await download.saveAs(savePath);
await p.click('a[href="#/new"]');
await p.waitForSelector('#start');
await p.click('input[name=club][value=TOR]');
await p.click('#start');
await p.waitForSelector('.home-grid');
await p.click('.nav a[href="#/saves"]');
await p.waitForSelector('#import-file');
await p.setInputFiles('#import-file', savePath);
await p.waitForSelector('.home-grid');
await p.click('.nav a[href="#/roster"]'); await p.click('a[href="#/lines"]'); await p.waitForSelector('.lines select');
const linesAfter = await p.$$eval('select[data-group="forwards"]', (x) => x.map((e) => e.value).join(','));
log.checks.exportLoad = { sameRecord: recBefore === (await p.textContent('.brand-rec')), sameLines: linesBefore === linesAfter && linesAfter.split(',').some((x) => x !== ''), club: await p.textContent('.brand-name') };
// An older, trimmed game: the first day's.
await p.goto(`${url}#/schedule/2026-10-01`);
await p.waitForSelector('.scores, .page-schedule');
const firstBox = await p.$$eval('.cal-grid a.game:visible, .cal-list a[href^="#/game/"]:visible', (a) => a.map((x) => [x.getAttribute('href'), x.textContent]));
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
  t.owner = await ownerPages(f, null);
  t.lineTakesEffect = await lineTakesEffect(f, 2, t.owner.swap.promoted, t.owner.swap.demoted);
  t.stats = await statsChecks(f, null);
  t.toEndOfSeason = await sim(f, 'seasonEnd');
  t.toEndOfPlayoffs = await sim(f, 'end');
  await f.click('.nav a[href="#/playoffs"]');
  await f.waitForSelector('.bracket a.series');
  t.bracketSeries = await f.$$eval('.bracket a.series', (x) => x.length);
  await f.click('.nav a[href="#/standings"]');
  await f.waitForSelector('.standings table');
  await f.click('.nav a[href="#/schedule"]');
  await f.waitForSelector('.cal-grid a.game:visible, .cal-list a[href^="#/game/"]:visible');
  await f.click('.cal-grid a.game:visible, .cal-list a[href^="#/game/"]:visible');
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
  t.roundTrip = before === after && (await f.textContent('.brand')).includes('Canucks') ? 'same club and record' : `DIFFERENT: ${before} / ${after}`;
  await f.click('.nav a[href="#/roster"]'); await f.click('a[href="#/lines"]'); await f.waitForSelector('.lines select');
  t.linesKept = await f.$eval('select[data-group="forwards"][data-unit="0"][data-slot="1"]', (e, id) => e.value === id, t.owner.swap.promoted);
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
rmSync(join(out, '_save.json'), { force: true });

await browser.close();
writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
