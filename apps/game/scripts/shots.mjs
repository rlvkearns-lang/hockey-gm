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
/** Goes to a page by the menu: the rail's link on a wide window, else the bottom bar (or the Menu page) on a narrow one. */
async function navTo(f, hash) {
  const wide = await f.evaluate(() => { const r = document.querySelector('.rail'); return r !== null && getComputedStyle(r).display !== 'none'; });
  if (wide) { await f.click(`.rail a[href="${hash}"]`); return; }
  if (await f.$(`.bbar a[href="${hash}"]`)) { await f.click(`.bbar a[href="${hash}"]`); return; }
  await f.click('.bbar a[href="#/menu"]');
  await f.click(`.menu-row[href="${hash}"]`);
}
/**
 * The summer's steps: the final lands on the lottery page (#/lottery, .page-lottery); its "Draft" button goes to the Draft page (#/draft,
 * .page-draft); the off-season page is at #/offseason. To start the next season the lottery is turned over, the picks go to the staff and the
 * draft is run to its end; then the top bar's start button is there.
 */
async function runDraft(p) {
  await p.evaluate(() => { location.hash = '#/lottery'; });
  await p.waitForSelector('.page-lottery');
  if (await p.$('[data-act="reveal-all"]')) await p.click('[data-act="reveal-all"]');
  await p.waitForSelector('[data-act="to-draft"]');
  await p.click('[data-act="to-draft"]');
  await p.waitForSelector('.page-draft');
  await p.waitForSelector('[data-act="auto"]');
  if ((await p.getAttribute('[data-act="auto"]', 'aria-pressed')) !== 'true') await p.click('[data-act="auto"]');
  await p.waitForSelector('[data-act="sim-end"]:not([disabled])');
  await p.click('[data-act="sim-end"]');
  await p.waitForSelector('.sim [data-start]', { timeout: 120_000 });
  await idle(p);
}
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
const go = async (f, hash, sel) => {
  const link = f.locator(`a[href="${hash}"]:visible`);
  if (await link.count() > 0) await link.first().click(); else await navTo(f, hash);
  await f.waitForSelector(sel);
};
/** A mouse drag from one chip to another: down, a few moves, up. `f` is a page or a frame. */
async function dragChip(f, from, to, during) {
  const pageOf = f.page ? f.page() : f;
  const m = pageOf.mouse;
  // The chips carry a numbers row now, so two lines can be further apart than a phone window is tall: a taller window for the drag.
  const vp = pageOf.viewportSize();
  if (vp !== null && vp.height < 1400) await pageOf.setViewportSize({ width: vp.width, height: 1600 });
  await f.evaluate(([x, y]) => { const a = document.querySelector(x), b = document.querySelector(y); (a.getBoundingClientRect().top < b.getBoundingClientRect().top ? a : b).scrollIntoView({ block: 'start' }); window.scrollBy(0, innerWidth > 900 ? -140 : -50); }, [from, to]);
  const a = await (await f.$(from)).boundingBox();
  await m.move(a.x + a.width / 2, a.y + a.height / 2);
  await m.down();
  await m.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 12, { steps: 3 });
  const b = await (await f.$(to)).boundingBox();
  await m.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  if (during) await during();
  await m.up();
  if (vp !== null && vp.height < 1400) await pageOf.setViewportSize(vp);
}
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
  await f.waitForFunction(() => !document.querySelector('.chip[data-group="forwards"]').disabled);
  const slot = (u, k) => `.chip[data-group="forwards"][data-unit="${u}"][data-slot="${k}"]`;
  const who = (sel) => f.$eval(sel, (e) => e.dataset.player);
  const c1 = await who(slot(0, 1)), c4 = await who(slot(3, 1));
  // Click to switch: pick up the first-line centre (accent outline), click the fourth-line centre.
  await f.click(slot(0, 1));
  t.pickedMark = await f.$eval(slot(0, 1), (e) => e.classList.contains('picked') && e.getAttribute('aria-pressed') === 'true');
  if (shots) await shots('15a-lines-picked');
  await f.click(slot(3, 1));
  await f.waitForFunction(([a, b]) => document.querySelector(a)?.dataset.player === b, [slot(3, 1), c1]);
  t.swap = { firstLineCentreNow: await who(slot(0, 1)), fourthLineCentreNow: await who(slot(3, 1)), promoted: c4, demoted: c1 };
  // Drag and drop: the two wingers swap by a mouse drag and back again.
  const w1 = await who(slot(0, 0)), w4 = await who(slot(3, 0));
  await dragChip(f, slot(0, 0), slot(3, 0));
  await f.waitForFunction(([a, b]) => document.querySelector(a)?.dataset.player === b, [slot(3, 0), w1]);
  t.drag = { swapped: (await who(slot(0, 0))) === w4 && (await who(slot(3, 0))) === w1, status: await f.textContent('.status') };
  await dragChip(f, slot(0, 0), slot(3, 0));
  await f.waitForFunction(([a, b]) => document.querySelector(a)?.dataset.player === b, [slot(0, 0), w1]);
  t.dragBack = (await who(slot(0, 0))) === w1;
  // The scratched man, picked into a line from the tray: refused, old line kept.
  await f.click(slot(1, 1));
  await f.click(`.chip[data-tray="forwards"][data-player="${victim.id}"]`);
  await f.waitForSelector('.alert:not([hidden])');
  t.refused = await f.textContent('.alert');
  t.refusedKeptOld = (await who(slot(1, 1))) !== victim.id;
  if (shots) await shots('15-lines-refused');
  // A defenceman at forward: allowed, and marked on the page and in the status. Put back after.
  await f.click('[data-coach="defence"]');
  await f.waitForFunction(() => !document.querySelector('.chip[data-group="defence"]').disabled);
  const dslot = '.chip[data-group="defence"][data-unit="2"][data-slot="1"]';
  const rw4 = await who(slot(3, 2));
  await f.click(slot(3, 2));
  await f.click(dslot);
  await f.waitForSelector('.slot.off .oop');
  t.outOfPosition = { mark: await f.textContent('.slot.off .oop'), status: await f.textContent('.status') };
  if (shots) await shots('15b-lines-out-of-position');
  await f.click(slot(3, 2));
  await f.click(dslot);
  await f.waitForFunction(() => document.querySelector('.slot.off .oop') === null);
  t.putBack = (await who(slot(3, 2))) === rw4;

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
    // The box score's link goes Home now: back to the team's schedule by its address.
    await go(f, '#/schedule', '.month-name');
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
await navTo(p, '#/home');
await p.waitForSelector('.home-grid');
log.checks.openDayToday = await p.$eval('.week .wd.today', (e) => e.textContent);
await both(p, '02-home');
await navTo(p, '#/schedule');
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
await navTo(p, '#/home');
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
await navTo(p, '#/standings');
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
await navTo(p, '#/schedule');
await p.waitForSelector('.cal-grid');
await both(p, '06-calendar-month');
// Owner comment: Stats filtered to one club numbers the rows by league place.
{
  await navTo(p, '#/stats');
  await p.waitForSelector('.stats-out table');
  await p.selectOption('#st-club', 'VAN');
  await p.waitForFunction(() => [...document.querySelectorAll('.stats-out tbody tr')].every((tr) => tr.textContent.includes('VAN')));
  log.checks.statsRanksVan = await p.$$eval('.stats-out tbody tr td.rank', (c) => c.map((x) => x.textContent).slice(0, 8));
  await both(p, '18b-stats-club');
  await p.selectOption('#st-club', '');
  await navTo(p, '#/schedule');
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
await navTo(p, '#/playoffs');
await p.waitForSelector('.bracket');
log.checks.bracket = { series: await p.$$eval('.bracket a.series', (x) => x.length), champion: await p.textContent('.champion').catch(() => null) };
await both(p, '21-bracket');
await p.click('.bracket a.series');
await p.waitForSelector('.page-playoffs .scores');
log.checks.seriesGames = await p.$$eval('.page-playoffs .scoreboard', (x) => x.length);
await shot(p, '22-series', 1280);
await p.setViewportSize({ width: 1280, height: 900 });
await navTo(p, '#/home');
await p.waitForSelector('.home-grid');
await shot(p, '09-home-season-over', 1280);
// Export to a file, start another game, load the file: the same club, record and lines.
await navTo(p, '#/saves');
await p.waitForSelector('#show-save');
await both(p, '24-saves');
const linesBefore = await (async () => { await navTo(p, '#/roster'); await navTo(p, '#/lines'); await p.waitForSelector('.lines .chip'); return p.$$eval('.chip[data-group="forwards"]', (x) => x.map((e) => e.dataset.player).join(',')); })();
const recBefore = await p.textContent('.brand-rec');
await navTo(p, '#/saves');
await p.waitForSelector('#show-save');
const [download] = await Promise.all([p.waitForEvent('download'), p.click('button:text("Download .json")')]);
const savePath = join(out, '_save.json');
await download.saveAs(savePath);
await p.click('a[href="#/new"]');
await p.waitForSelector('#start');
await p.click('input[name=club][value=TOR]');
await p.click('#start');
await p.waitForSelector('.home-grid');
await navTo(p, '#/saves');
await p.waitForSelector('#import-file');
await p.setInputFiles('#import-file', savePath);
await p.waitForSelector('.home-grid');
await navTo(p, '#/roster'); await navTo(p, '#/lines'); await p.waitForSelector('.lines .chip');
const linesAfter = await p.$$eval('.chip[data-group="forwards"]', (x) => x.map((e) => e.dataset.player).join(','));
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
  await navTo(f, '#/playoffs');
  await f.waitForSelector('.bracket a.series');
  t.bracketSeries = await f.$$eval('.bracket a.series', (x) => x.length);
  await navTo(f, '#/standings');
  await f.waitForSelector('.standings table');
  await navTo(f, '#/schedule');
  await f.waitForSelector('.cal-grid a.game:visible, .cal-list a[href^="#/game/"]:visible');
  await f.click('.cal-grid a.game:visible, .cal-list a[href^="#/game/"]:visible');
  await f.waitForSelector('.box-head');
  const before = await f.evaluate(() => document.querySelector('.brand-rec')?.textContent);
  await navTo(f, '#/saves');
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
  await navTo(f, '#/saves');
  await f.waitForSelector('#load-text');
  await f.fill('#load-text', text);
  await f.click('#load-pasted');
  await f.waitForSelector('.home-grid');
  const after = await f.evaluate(() => document.querySelector('.brand-rec')?.textContent);
  t.roundTrip = before === after && (await f.textContent('.brand')).includes('Canucks') ? 'same club and record' : `DIFFERENT: ${before} / ${after}`;
  await navTo(f, '#/roster'); await navTo(f, '#/lines'); await f.waitForSelector('.lines .chip');
  t.linesKept = await f.$eval('.chip[data-group="forwards"][data-unit="0"][data-slot="1"]', (e, id) => e.dataset.player === id, t.owner.swap.promoted);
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

// 3. The Lines page by click and by drag on a fresh game: a mouse click-swap and drag-swap at 1280, a finger tap and a
// finger long-press drag at 390 (no sideways scroll, no page scroll while dragging). Shots: lines-1280, lines-picked-1280,
// lines-390, lines-picked-390 (into LINES_SHOTS, or <out>/lines).
{
  const dir = process.env.LINES_SHOTS ?? join(out, 'lines');
  mkdirSync(dir, { recursive: true });
  const slot = (u, k) => `.chip[data-group="forwards"][data-unit="${u}"][data-slot="${k}"]`;
  const startLines = async (p) => {
    await p.goto(url);
    await p.waitForSelector('.new-game');
    await p.click('#start');
    await p.waitForSelector('.home-grid');
    await navTo(p, '#/roster');
    await navTo(p, '#/lines');
    await p.waitForSelector('[data-coach="forwards"]');
    await p.click('[data-coach="forwards"]');
    await p.waitForFunction(() => !document.querySelector('.chip[data-group="forwards"]').disabled && document.querySelector('.chip[data-group="forwards"]').dataset.player !== '');
  };
  const who = (p, sel) => p.$eval(sel, (e) => e.dataset.player);
  const pageShot = async (p, name) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(100); await p.screenshot({ path: join(dir, name), fullPage: true }); };
  const t16 = log.checks.linesByHand = {};

  // Mouse, 1280.
  {
    const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
    await startLines(pg);
    const a = await who(pg, slot(0, 1)), b = await who(pg, slot(3, 1));
    await pg.click(slot(0, 1));
    await pageShot(pg, 'lines-picked-1280.png');
    await pg.click(slot(3, 1));
    await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(0, 1), b]);
    t16.click1280 = { swapped: (await who(pg, slot(3, 1))) === a, status: await pg.textContent('.status'), alert: await pg.$eval('.alert', (e) => e.hidden) };
    await pg.click('body', { position: { x: 5, y: 5 } });
    const w1 = await who(pg, slot(0, 0)), w4 = await who(pg, slot(3, 0));
    let over = null;
    await dragChip(pg, slot(0, 0), slot(3, 0), async () => { over = await pg.$eval(slot(3, 0), (e) => e.classList.contains('drop')); });
    await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(0, 0), w4]);
    t16.drag1280 = { swapped: (await who(pg, slot(3, 0))) === w1, targetMarkedWhileDragging: over };
    // A tray man dragged onto a slot: he takes it, the man replaced is in the tray.
    const spare = await pg.$eval('.chip[data-tray="forwards"]:not(.scratched)', (e) => e.dataset.player);
    const out2 = await who(pg, slot(2, 2));
    await dragChip(pg, `.chip[data-tray="forwards"][data-player="${spare}"]`, slot(2, 2));
    await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(2, 2), spare]);
    t16.trayDrag1280 = { took: true, replacedInTray: (await pg.$(`.chip[data-tray="forwards"][data-player="${out2}"]`)) !== null };
    // Keyboard: Tab to a chip, Enter picks it up, Escape puts it down.
    await pg.focus(slot(1, 0));
    await pg.keyboard.press('Enter');
    t16.keyboard = { pickedByEnter: await pg.$eval(slot(1, 0), (e) => e.classList.contains('picked')), focusKept: await pg.evaluate(() => document.activeElement?.dataset.slot === '0') };
    await pg.keyboard.press('Escape');
    t16.keyboard.putDownByEscape = await pg.$eval(slot(1, 0), (e) => !e.classList.contains('picked'));
    await pageShot(pg, 'lines-1280.png');
    // The same page at 390.
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.waitForTimeout(150);
    await pageShot(pg, 'lines-390.png');
    t16.overflow390 = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await c.close();
  }

  // A finger, 390.
  {
    const { ctx: c, p: pg } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'dark' });
    await startLines(pg);
    const a = await who(pg, slot(0, 1)), b = await who(pg, slot(3, 1));
    await pg.tap(slot(0, 1));
    t16.tapPicked = await pg.$eval(slot(0, 1), (e) => e.classList.contains('picked'));
    await pageShot(pg, 'lines-picked-390.png');
    await pg.tap(slot(3, 1));
    await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(0, 1), b]);
    t16.tap390 = { swapped: (await who(pg, slot(3, 1))) === a, alert: await pg.$eval('.alert', (e) => e.hidden) };
    // A long press and a drag by finger (CDP touch events): the page does not scroll, the two swap.
    const cdp = await c.newCDPSession(pg);
    const w1 = await who(pg, slot(0, 0)), w2 = await who(pg, slot(1, 0));
    await pg.$eval(slot(0, 0), (e) => e.scrollIntoView({ block: 'start' }));
    const r1 = await (await pg.$(slot(0, 0))).boundingBox(), r2 = await (await pg.$(slot(1, 0))).boundingBox();
    const y0 = await pg.evaluate(() => window.scrollY);
    const pt = (r) => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
    const A = pt(r1), B = pt(r2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [A] });
    await pg.waitForTimeout(450);
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: A.x + ((B.x - A.x) * i) / 8, y: A.y + ((B.y - A.y) * i) / 8 }] });
    const dragging = await pg.evaluate(() => ({ ghost: document.querySelector('.chip-ghost') !== null, over: document.querySelector('.chip.drop') !== null }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(0, 0), w2]);
    t16.touchDrag390 = { swapped: (await who(pg, slot(1, 0))) === w1, scrolled: (await pg.evaluate(() => window.scrollY)) - y0, ...dragging };
    // A swipe over a chip is a scroll, not a drag.
    const before = await who(pg, slot(0, 0));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 600 - i * 40 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pg.waitForTimeout(300);
    t16.swipeDoesNotDrag = { noGhost: await pg.evaluate(() => document.querySelector('.chip-ghost') === null), same: (await who(pg, slot(0, 0))) === before };
    t16.overflow390touch = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await c.close();
  }
}

// 4. Locks: in a group the coach decides, move the fourth-line centre to line 1 by click (he is locked there), play
// three games, check on the Lines page that he is still there and, in the box scores, that he played more even-strength
// minutes than the man he displaced; unlock; lock marks off in a group the owner sets. Shots: lines-locked-1280/390
// (into LOCKS_SHOTS, or <out>/locks).
{
  const dir = process.env.LOCKS_SHOTS ?? join(out, 'locks');
  mkdirSync(dir, { recursive: true });
  const slot = (u, k) => `.chip[data-group="forwards"][data-unit="${u}"][data-slot="${k}"]`;
  const lockBtn = (u, k) => `button.lock[data-lock-group="forwards"][data-lock-unit="${u}"][data-lock-slot="${k}"]`;
  const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  await pg.goto(url);
  await pg.waitForSelector('.new-game');
  await pg.click('#start');
  await pg.waitForSelector('.home-grid');
  await navTo(pg, '#/roster');
  await navTo(pg, '#/lines');
  await pg.waitForSelector(slot(0, 1));
  const t17 = log.checks.locks = {};
  t17.enabledInCoachGroup = await pg.$eval(slot(0, 1), (e) => !e.disabled);
  const first = await pg.$eval(slot(0, 1), (e) => e.dataset.player), fourth = await pg.$eval(slot(3, 1), (e) => e.dataset.player);
  // The man picked first is the one moved: the fourth-line centre is locked onto line 1; the other is the coach's.
  await pg.click(slot(3, 1));
  await pg.click(slot(0, 1));
  await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(0, 1), fourth]);
  await pg.waitForFunction((s) => document.querySelector(s)?.getAttribute('aria-pressed') === 'true', lockBtn(0, 1));
  t17.otherNotLocked = await pg.$eval(lockBtn(3, 1), (e) => e.getAttribute('aria-pressed') === 'false');
  t17.lockedOnLine1 = { player: await pg.$eval(slot(0, 1), (e) => e.dataset.player) === fourth, mark: await pg.$eval(slot(0, 1), (e) => e.classList.contains('locked')), status: await pg.textContent('.status') };
  t17.statusInRow = await pg.evaluate(() => document.querySelector('.lines-bar .status') !== null && getComputedStyle(document.querySelector('.status')).position !== 'fixed');
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: join(dir, 'lines-locked-1280.png'), fullPage: true });
  t17.effect = await lineTakesEffect(pg, 3, fourth, first);
  await navTo(pg, '#/roster');
  await go(pg, '#/lines', slot(0, 1));
  t17.stillThere = (await pg.$eval(slot(0, 1), (e) => e.dataset.player)) === fourth;
  t17.noteAfterGames = await pg.$$eval('.lines .note li', (x) => x.map((e) => e.textContent));
  await pg.click(lockBtn(0, 1));
  await pg.waitForFunction((s) => document.querySelector(s)?.getAttribute('aria-pressed') === 'false', lockBtn(0, 1));
  t17.unlocked = await pg.$eval(slot(0, 1), (e) => !e.classList.contains('locked'));
  // Lock one again for the narrow shot.
  await pg.click(lockBtn(1, 0));
  await pg.waitForFunction((s) => document.querySelector(s)?.getAttribute('aria-pressed') === 'true', lockBtn(1, 0));
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.waitForTimeout(150);
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.screenshot({ path: join(dir, 'lines-locked-390.png'), fullPage: true });
  t17.overflow390 = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.click('[data-coach="forwards"]');
  await pg.waitForFunction(() => document.querySelectorAll('section[data-group="forwards"] button.lock').length === 0);
  t17.noMarksWhenOwnerSets = true;
  await c.close();
}

// 4. The summer: play to the final, the off-season page (1280 and 390), start the next season, Home, Team, a young
// player and a locked player (1280 and 390), a Lines page, then the whole second season and the off-season again.
// The sideways overflow at 390 (scrollWidth minus the window's width) must be 0 on each page.
{
  const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  const overflow = async (name) => {
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.waitForTimeout(100);
    log.checks.overflow390[name] = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await pg.setViewportSize({ width: 1280, height: 900 });
  };
  log.checks.overflow390 = {};
  const toTheFinal = async () => {
    await sim(pg, 'seasonEnd');
    await sim(pg, 'end');
    await pg.waitForSelector('.page-lottery');
  };
  const toTheOffseason = async () => {
    await pg.evaluate(() => { location.hash = '#/offseason'; });
    await pg.waitForSelector('.page-offseason');
  };
  await pg.goto(url);
  await pg.waitForSelector('.new-game');
  await pg.click('#start');
  await pg.waitForSelector('.home-grid');
  // Potential on the first season's pages.
  await navTo(pg, '#/roster');
  await pg.waitForSelector('.page-roster .pot');
  await both(pg, '30-team-potential');
  await overflow('team');
  await navTo(pg, '#/lines');
  await pg.waitForSelector('.chip-pot');
  await both(pg, '31-lines-potential');
  await overflow('lines');
  await toTheFinal();
  log.checks.afterFinal = { hash: await pg.evaluate(() => location.hash), buttons: await pg.$$eval('.sim button', (b) => b.map((x) => x.textContent)), bar: await pg.textContent('.bar-date') };
  await toTheOffseason();
  await both(pg, '32-offseason');
  await overflow('offseason');
  await navTo(pg, '#/home');
  await pg.waitForSelector('.home-grid');
  await both(pg, '33-home-offseason');
  await overflow('home-offseason');
  await navTo(pg, '#/schedule');
  await pg.waitForSelector('.cal-grid');
  await both(pg, '34-calendar-offseason');
  await overflow('calendar-offseason');
  await runDraft(pg);
  await pg.click('.sim [data-start]');
  await pg.waitForSelector('.season-tag');
  await pg.waitForFunction(() => document.querySelector('.season-tag')?.textContent === '2027-28' && !document.querySelector('.topbar').classList.contains('busy'));
  log.checks.afterStart = { hash: await pg.evaluate(() => location.hash), season: await pg.textContent('.season-tag'), record: await pg.textContent('.brand-rec'), buttons: await pg.$$eval('.sim button', (b) => b.map((x) => x.textContent)) };
  await both(pg, '35-home-next-season');
  await overflow('home-next-season');
  await navTo(pg, '#/roster');
  await pg.waitForSelector('.page-roster .pot');
  await both(pg, '36-team-next-season');
  await overflow('team-next-season');
  log.checks.trendMarks = await pg.$$eval('.page-roster td .trend', (x) => x.length);
  // A young player (open potential, a range) and a locked one, from the Team table.
  const ids = await pg.evaluate(() => [...document.querySelectorAll('.page-roster tbody tr')].map((r) => ({ href: r.querySelector('a.plink')?.getAttribute('href'), locked: r.querySelector('.pot')?.classList.contains('locked'), stars: r.querySelector('.pot')?.getAttribute('aria-label') })).filter((x) => x.href));
  const young = ids.find((x) => x.locked === false), old = ids.find((x) => x.locked === true);
  await pg.goto(`${url}${young.href}`);
  await pg.waitForSelector('.pl-id .pot');
  log.checks.youngPot = await pg.textContent('.pl-id .pot');
  await both(pg, '37-player-young');
  await overflow('player-young');
  await pg.goto(`${url}${old.href}`);
  await pg.waitForSelector('.pl-id .pot');
  log.checks.lockedPot = await pg.textContent('.pl-id .pot');
  await both(pg, '38-player-locked');
  await overflow('player-locked');
  await pg.goto(`${url}#/home`);
  await pg.waitForSelector('.home-grid');
  await toTheFinal();
  log.checks.secondFinal = { hash: await pg.evaluate(() => location.hash) };
  await toTheOffseason();
  log.checks.secondFinal.season = await pg.textContent('.page-offseason .mono-line');
  log.checks.secondFinal.start = await pg.textContent('.sim a, .sim button');
  await both(pg, '39-offseason-season-2');
  await overflow('offseason-season-2');
  await c.close();
}

// Task 8: the side rail (901px and up) and the bottom bar. Home, Roster, Lineup, Standings and a player page at 1280 and
// 390, the Menu page at 390, and Home, Roster and Standings at 1000 (the narrow end of the rail). Prints how far each
// page runs past the window sideways (must be 0), whether the rail / bottom bar is the one that shows, and whether the
// sim buttons can be reached. Shots: rail-<page>-<width>.png.
{
  const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  await pg.goto(url);
  await pg.waitForSelector('.new-game');
  await pg.click('#start');
  await pg.waitForSelector('.home-grid');
  await sim(pg, 'week');
  log.checks.rail = { overflow: {}, chrome: {} };
  const railShot = async (name, width) => {
    await pg.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await pg.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; window.scrollTo(0, 0); });
    await pg.waitForTimeout(250);
    log.checks.rail.overflow[`${name}-${width}`] = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    log.checks.rail.chrome[`${name}-${width}`] = await pg.evaluate(() => {
      const vis = (s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.width > 0; };
      const btn = document.querySelector('.sim button[data-stop="nextUserGame"]');
      const b = btn?.getBoundingClientRect();
      const hit = b ? document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) : null;
      return { rail: vis('.rail'), bbar: vis('.bbar'), simReachable: hit === btn };
    });
    await pg.screenshot({ path: join(out, `rail-${name}-${width}.png`), fullPage: true });
  };
  const pages = [['home', '#/home', '.home-grid'], ['roster', '#/roster', '.page-roster table'], ['lines', '#/lines', '.lines .chip'], ['standings', '#/standings', '.standings table']];
  for (const [name, hash, sel] of pages) {
    await pg.setViewportSize({ width: 1280, height: 900 });
    await navTo(pg, hash);
    await pg.waitForSelector(sel);
    await railShot(name, 1280);
    await railShot(name, 390);
    if (name !== 'lines') { await railShot(name, 1000); }
  }
  await pg.setViewportSize({ width: 1280, height: 900 });
  await navTo(pg, '#/roster');
  await pg.waitForSelector('.page-roster table');
  const href = await pg.$eval('.page-roster a.plink', (a) => a.getAttribute('href'));
  await pg.goto(`${url}${href}`);
  await pg.waitForSelector('.ratings');
  await railShot('player', 1280);
  await railShot('player', 390);
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.click('.bbar a[href="#/menu"]');
  await pg.waitForSelector('.page-menu .menu-row');
  await railShot('menu', 390);
  await pg.setViewportSize({ width: 1280, height: 900 });
  await c.close();
}

// Task 9: the two tickers in the top bar. Home, a box score and the Roster at 1280, 1000 and 390 with both tickers showing,
// with each minimised and with both minimised; the off-season Home at 1280 and 390. Reports the sideways overflow of each,
// whether the sim button can be reached, and the twenty posts of a played month as they appear. Shots: tk-<state>-<page>-<width>.png.
{
  const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  await pg.goto(url);
  await pg.waitForSelector('.new-game');
  await pg.click('#start');
  await pg.waitForSelector('.home-grid');
  for (let i = 0; i < 4; i++) await sim(pg, 'week');
  log.checks.tickers = { overflow: {}, reach: {}, posts: [] };
  // The posts of the month, as the band shows them one by one.
  await pg.waitForSelector('.tkr-social:not([hidden]) .tkr-post');
  const dotCount = await pg.$$eval('.tkr-dots button', (x) => x.length);
  log.checks.tickers.dots = dotCount;
  for (let i = 0; i < dotCount; i++) {
    await pg.click(`.tkr-dots button:nth-child(${i + 1})`);
    await pg.waitForTimeout(400);
    log.checks.tickers.posts.push(await pg.$eval('.tkr-text', (e) => e.parentElement.textContent));
  }
  const setHidden = async (cal, soc) => {
    for (const [what, want] of [['calendar', cal], ['social', soc]]) {
      const hide = await pg.$(`button[aria-label="Hide ${what} ticker"]:visible`);
      const show = await pg.$(`button[aria-label="Show ${what} ticker"]:visible`);
      if (want && hide) await hide.click();
      if (!want && show) await show.click();
    }
  };
  const states = [['both', false, false], ['no-cal', true, false], ['no-social', false, true], ['none', true, true]];
  const boxHref = await pg.$eval('a[href^="#/game/"]', (a) => a.getAttribute('href')).catch(() => null);
  const pages = [['home', '#/home', '.home-grid'], ['box', boxHref ?? '#/home', boxHref ? '.box-head' : '.home-grid'], ['roster', '#/roster', '.page-roster table']];
  for (const [state, cal, soc] of states) {
    await setHidden(cal, soc);
    for (const [name, hash, sel] of pages) {
      await pg.evaluate((h) => { location.hash = h; }, hash);
      await pg.waitForSelector(sel);
      for (const width of [1280, 1000, 390]) {
        await pg.setViewportSize({ width, height: width < 600 ? 844 : 900 });
        await pg.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; window.scrollTo(0, 0); });
        await pg.waitForTimeout(200);
        const key = `${state}-${name}-${width}`;
        log.checks.tickers.overflow[key] = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        log.checks.tickers.reach[key] = await pg.evaluate(() => {
          const btn = document.querySelector('.sim button[data-stop="nextUserGame"]');
          const b = btn?.getBoundingClientRect();
          const hit = b ? document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) : null;
          return hit === btn;
        });
        await pg.screenshot({ path: join(out, `tk-${state}-${name}-${width}.png`), fullPage: false });
      }
    }
  }
  await setHidden(false, false);
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.evaluate(() => { location.hash = '#/home'; });
  await sim(pg, 'seasonEnd');
  await sim(pg, 'end');
  await pg.waitForSelector('.page-lottery');
  await pg.evaluate(() => { location.hash = '#/home'; });
  await pg.waitForSelector('.home-grid');
  log.checks.tickers.offseasonLabel = await pg.$eval('.tkr-cal', (e) => e.textContent);
  for (const width of [1280, 390]) {
    await pg.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await pg.waitForTimeout(200);
    log.checks.tickers.overflow[`offseason-home-${width}`] = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await pg.screenshot({ path: join(out, `tk-offseason-home-${width}.png`), fullPage: false });
  }
  await c.close();
}

// Task 10: the Lines chips on both sides (stats, contract) at 1280 and 390, the Roster's potential colours, a young player's
// page, a box score's back link, Home with the dots. Overflow at 390 for each in log.checks.task10.
{
  const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  const t = (log.checks.task10 = { overflow390: {}, potColours: {} });
  const overflow = async (name) => {
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.waitForTimeout(150);
    t.overflow390[name] = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await pg.setViewportSize({ width: 1280, height: 900 });
  };
  await pg.goto(url);
  await pg.waitForSelector('.new-game');
  await pg.click('#start');
  await pg.waitForSelector('.home-grid');
  await sim(pg, 'week');
  await both(pg, '40-home-dots');
  await overflow('home');
  // The band's height during a slide at 390: the stage must be at least as tall as the incoming post (read in the same tick as the click).
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.waitForTimeout(200);
  t.slide390 = await pg.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const rows = [];
    const dots = [...document.querySelectorAll('.tkr-dots button')];
    for (const j of [...dots.keys()].concat([0])) {
      const stage = document.querySelector('.tkr-stage');
      const before = stage.offsetHeight;
      dots[j].click();
      const inc = stage.querySelector('.tkr-in-r, .tkr-in-l'), out = stage.querySelector('.tkr-out-l, .tkr-out-r');
      if (inc && out) rows.push({ to: j, before, stageDuring: stage.offsetHeight, incoming: inc.offsetHeight, outgoing: out.offsetHeight });
      await wait(450);
      rows.at(-1) && (rows.at(-1).after = stage.offsetHeight);
    }
    return rows;
  });
  // The same with the band squeezed to several widths, so that posts differ in height (one to three lines).
  t.slide230 = [];
  for (const w of [250, 280, 310, 340]) {
    await pg.evaluate((x) => { document.querySelector('.tkr-social').style.maxWidth = `${x}px`; }, w);
    const rows = await pg.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const rows = [];
      const dots = [...document.querySelectorAll('.tkr-dots button')];
      for (const j of [...dots.keys()].concat([0])) {
        const stage = document.querySelector('.tkr-stage');
        const before = stage.offsetHeight;
        dots[j].click();
        const inc = stage.querySelector('.tkr-in-r, .tkr-in-l'), out = stage.querySelector('.tkr-out-l, .tkr-out-r');
        if (inc && out) rows.push({ to: j, before, stageDuring: stage.offsetHeight, incoming: inc.offsetHeight, outgoing: out.offsetHeight });
        await wait(450);
      }
      return rows;
    });
    t.slide230.push(...rows.map((r) => ({ width: w, ...r })));
  }
  await pg.evaluate(() => { document.querySelector('.tkr-social').style.maxWidth = ''; });
  t.slide230ok = t.slide230.every((r) => r.stageDuring >= r.incoming && r.stageDuring >= r.outgoing);
  t.slide230taller = t.slide230.filter((r) => r.incoming > r.outgoing).length;
  t.slide390ok = t.slide390.every((r) => r.stageDuring >= r.incoming && r.stageDuring >= r.outgoing);
  t.postLines390 = await pg.$eval('.tkr-text', (e) => Math.round(e.parentElement.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
  await pg.setViewportSize({ width: 1280, height: 900 });
  await navTo(pg, '#/lines');
  await pg.waitForSelector('.chip-last');
  for (const side of ['Stats', 'Contract']) {
    await pg.click(`.chips-switch button:has-text("${side}")`);
    await both(pg, `41-lines-${side.toLowerCase()}`);
    await overflow(`lines-${side.toLowerCase()}`);
    t[`chipSample${side}`] = await pg.$$eval('.chip[data-slot]', (x) => x.slice(0, 3).map((e) => e.querySelector('.chip-row').textContent + ' | ' + e.querySelector('.chip-last').textContent));
  }
  t.chipsClipped = await pg.evaluate(() => { document.documentElement.style.width = '390px'; return [...document.querySelectorAll('.chip')].filter((e) => e.scrollWidth > e.clientWidth + 1).length; });
  await pg.click('.chips-switch button:has-text("Stats")');
  await navTo(pg, '#/roster');
  await pg.waitForSelector('.page-roster .pot');
  await both(pg, '42-roster-potential');
  await overflow('roster');
  t.potColours = await pg.$$eval('.page-roster .pot', (x) => { const o = {}; for (const e of x) { const k = ['pot-high', 'pot-medium', 'pot-low', 'locked'].find((c) => e.classList.contains(c)) ?? 'none'; o[k] = (o[k] ?? 0) + 1; } return o; });
  t.potRgb = await pg.$$eval('.page-roster .pot .on', (x) => [...new Set(x.map((e) => getComputedStyle(e).color))]);
  const young = await pg.evaluate(() => [...document.querySelectorAll('.page-roster tbody tr')].map((r) => ({ href: r.querySelector('a.plink')?.getAttribute('href'), locked: r.querySelector('.pot')?.classList.contains('locked') })).find((x) => x.href && x.locked === false)?.href);
  await pg.goto(`${url}${young}`);
  await pg.waitForSelector('.pl-id .pot');
  await both(pg, '43-player-young-colours');
  await overflow('player-young');
  t.categoryStarRgb = await pg.$$eval('.rhead .stars .on', (x) => [...new Set(x.map((e) => getComputedStyle(e).color))]);
  await pg.goto(`${url}#/home`);
  await pg.waitForSelector('.home-grid');
  const box = await pg.$eval('a[href^="#/game/"]', (a) => a.getAttribute('href')).catch(() => null);
  if (box) {
    await pg.goto(`${url}${box}`);
    await pg.waitForSelector('.box-head');
    await both(pg, '44-box-score');
    await overflow('box');
    t.backLink = await pg.$eval('.back a', (a) => `${a.getAttribute('href')} ${a.textContent}`);
  }
  await c.close();
}

// Task 11: the player card on hover at 1280 (Home's scoring panel, a Stats row near the bottom so it flips above, a box
// score, the Roster, a Lineup chip, then a drag with the card code installed) and by a held press at 390 (Home, Stats).
// Each with the card up; where the card is, whether it is inside the window, the sideways overflow with it up.
{
  const t = (log.checks.task11 = { inside: {}, flipped: null, overflow390: {}, held: {}, drag: null });
  const cardBox = (pg) => pg.evaluate(() => {
    const c = document.querySelector('.pc-card');
    if (c === null) return null;
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, text: c.textContent.slice(0, 160) };
  });
  const hoverShot = async (pg, name, sel) => {
    await pg.mouse.move(2, 2);
    await pg.waitForTimeout(250);
    await pg.hover(sel);
    await pg.waitForSelector('.pc-card', { timeout: 5000 });
    await pg.waitForTimeout(120);
    const b = await cardBox(pg);
    t.inside[name] = b;
    await pg.screenshot({ path: join(out, `45-card-${name}-1280.png`), fullPage: false });
    return b;
  };
  const { ctx: c, p: pg } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  await pg.goto(url);
  await pg.waitForSelector('.new-game');
  await pg.click('#start');
  await pg.waitForSelector('.home-grid');
  await sim(pg, 'week');
  await sim(pg, 'week');
  await hoverShot(pg, 'home', '.home-grid .nm a.plink');
  // Stats: a row near the bottom of the window, so the card does not fit below.
  await navTo(pg, '#/stats');
  await pg.waitForSelector('table.data tbody a.plink');
  await pg.evaluate(() => { const a = document.querySelectorAll('table.data tbody a.plink')[12]; const r = a.getBoundingClientRect(); window.scrollBy(0, r.top - 800); });
  await pg.waitForTimeout(150);
  const row = await pg.evaluate(() => { const a = [...document.querySelectorAll('table.data tbody a.plink')].find((x) => x.getBoundingClientRect().top > 700 && x.getBoundingClientRect().bottom < 880); a.dataset.pcRow = '1'; return a.getBoundingClientRect().top; });
  const sb = await hoverShot(pg, 'stats-bottom', 'a.plink[data-pc-row="1"]');
  t.flipped = { linkTop: Math.round(row), cardBottom: sb.y + sb.h, above: sb.y + sb.h <= row };
  // A box score.
  await pg.goto(`${url}#/home`);
  await pg.waitForSelector('.home-grid');
  const box = await pg.$eval('a[href^="#/game/"]', (a) => a.getAttribute('href'));
  await pg.goto(`${url}${box}`);
  await pg.waitForSelector('.box-head');
  await pg.waitForSelector('.goals a.plink, .three-stars a.plink');
  await hoverShot(pg, 'box', '.goals a.plink, .three-stars a.plink');
  // The Roster.
  await navTo(pg, '#/roster');
  await pg.waitForSelector('.page-roster tbody a.plink');
  await hoverShot(pg, 'roster', '.page-roster tbody tr:nth-child(4) a.plink');
  // A Lineup chip, then a drag with the card installed: the card is gone during the drag and the two men swap.
  await navTo(pg, '#/lines');
  await pg.waitForSelector('[data-coach="forwards"]');
  await pg.click('[data-coach="forwards"]');
  await pg.waitForFunction(() => !document.querySelector('.chip[data-group="forwards"]').disabled && document.querySelector('.chip[data-group="forwards"]').dataset.player !== '');
  const slot = (u, k) => `.chip[data-group="forwards"][data-unit="${u}"][data-slot="${k}"]`;
  await hoverShot(pg, 'lines-chip', slot(0, 0));
  // The card's name is a link: hover it (shot), click it: his page opens and no chip was picked up.
  await pg.hover('.pc-card a.pc-name-link');
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: join(out, '46-card-name-link-hover-1280.png'), fullPage: false });
  t.nameLink = { underline: await pg.$eval('.pc-card a.pc-name-link', (e) => getComputedStyle(e).textDecorationLine), pickedBefore: (await pg.$('.chip.picked')) !== null };
  await pg.click('.pc-card a.pc-name-link');
  await pg.waitForSelector('.pl-id');
  t.nameLink.opened = (await pg.evaluate(() => location.hash)).startsWith('#/player/');
  t.nameLink.cardGone = (await pg.$('.pc-card')) === null;
  await navTo(pg, '#/lines');
  await pg.waitForSelector('.lines .chip[data-slot]');
  t.nameLink.pickedAfter = (await pg.$('.chip.picked')) !== null;
  const w1 = await pg.$eval(slot(0, 0), (e) => e.dataset.player), w4 = await pg.$eval(slot(3, 0), (e) => e.dataset.player);
  await pg.mouse.move(2, 2);
  await pg.waitForTimeout(250);
  let during = null;
  await dragChip(pg, slot(0, 0), slot(3, 0), async () => { during = await pg.evaluate(() => ({ card: document.querySelector('.pc-card') !== null, dragging: document.body.classList.contains('chip-dragging') })); });
  await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(0, 0), w4]);
  t.drag = { cardWhileDragging: during, swapped: (await pg.$eval(slot(3, 0), (e) => e.dataset.player)) === w1, cardAfter: (await pg.$('.pc-card')) !== null };
  // Click-to-move with the card code installed: pick one up (no card on a picked chip), put it on another.
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.mouse.move(2, 2);
  await pg.waitForTimeout(200);
  const a1 = await pg.$eval(slot(1, 1), (e) => e.dataset.player), b1 = await pg.$eval(slot(2, 1), (e) => e.dataset.player);
  await pg.click(slot(1, 1));
  await pg.waitForTimeout(600);
  t.pickedNoCard = (await pg.$('.pc-card')) === null && await pg.$eval(slot(1, 1), (e) => e.classList.contains('picked'));
  await pg.click(slot(2, 1));
  await pg.waitForFunction(([s, id]) => document.querySelector(s)?.dataset.player === id, [slot(1, 1), b1]);
  t.click = { swapped: (await pg.$eval(slot(2, 1), (e) => e.dataset.player)) === a1 };
  await c.close();

  // 390: a press held on a name shows the card; letting go does not follow the link.
  const { ctx: c2, p: pm } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'dark' });
  await pm.goto(url);
  await pm.waitForSelector('.new-game');
  await pm.click('#start');
  await pm.waitForSelector('.home-grid');
  await sim(pm, 'week');
  await sim(pm, 'week');
  const cdp = await c2.newCDPSession(pm);
  const holdShot = async (name, sel, hash) => {
    await pm.evaluate(() => window.scrollTo(0, 0));
    const el = await pm.$(sel);
    await el.scrollIntoViewIfNeeded();
    const r = await el.boundingBox();
    const P = { x: Math.round(r.x + Math.min(r.width / 2, 30)), y: Math.round(r.y + r.height / 2) };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [P] });
    await pm.waitForTimeout(800);
    const b = await cardBox(pm);
    t.held[name] = { ...b, hash: await pm.evaluate(() => location.hash), overflow: await pm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) };
    t.overflow390[name] = t.held[name].overflow;
    await pm.screenshot({ path: join(out, `45-card-${name}-390.png`), fullPage: false });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pm.waitForTimeout(500);
    t.held[name].afterHash = await pm.evaluate(() => location.hash);
    t.held[name].followed = t.held[name].afterHash !== hash;
    // A touch anywhere else puts it down.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 5, y: 400 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pm.waitForTimeout(200);
    t.held[name].goneAfterTouch = (await pm.$('.pc-card')) === null;
  };
  await holdShot('home', '.home-grid .nm a.plink', '#/home');
  await navTo(pm, '#/stats');
  await pm.waitForSelector('table.data tbody a.plink');
  const hash = await pm.evaluate(() => location.hash);
  await holdShot('stats', 'table.data tbody tr:nth-child(3) a.plink', hash);
  // A short tap on a name still follows it.
  await pm.tap('table.data tbody tr:nth-child(4) a.plink');
  await pm.waitForSelector('.pl-id');
  t.tapFollows = (await pm.evaluate(() => location.hash)).startsWith('#/player/');
  await c2.close();
}

await browser.close();
writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
