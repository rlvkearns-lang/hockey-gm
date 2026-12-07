// Screenshots for the penalty pages: a box score with a fight and a misconduct, the Stats page sorted by FGT, the
// ticker showing a fight post. TOR seed 1 (found with scripts/find-games.ts): game 2026020102 has two fights, a game
// misconduct and a bench call. Build first (npm -w apps/game run build:single). Usage: node apps/game/scripts/shots-penalties.mjs [outDir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(process.cwd(), 'shots-game'));
mkdirSync(out, { recursive: true });
const url = pathToFileURL(resolve(here, '../dist-single/index.html')).href;
const GAME = '2026020102';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = async (name, width) => {
  await p.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await p.evaluate(() => { const s = document.querySelector('.status'); if (s) s.textContent = ''; window.scrollTo(0, 0); });
  await p.waitForTimeout(200);
  await p.screenshot({ path: join(out, `${name}-${width}.png`), fullPage: true });
  console.log(name, width, 'overflow', await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
};
const both = async (name) => { await shot(name, 1280); await shot(name, 390); await p.setViewportSize({ width: 1280, height: 900 }); };
const sim = async (stop) => {
  await p.click(`.sim button[data-stop="${stop}"]`);
  await p.waitForFunction(() => document.querySelector('.topbar')?.classList.contains('busy') === false && document.querySelector('.status')?.textContent !== '', null, { timeout: 120_000 });
};

await p.goto(url);
await p.waitForSelector('.new-game');
await p.check('input[name=club][value=TOR]');
await p.fill('#seed', '1');
await p.click('#start');
await p.waitForSelector('.home-grid');
// The ticker: play weeks until a penalty post is among the posts.
let found = null;
for (let w = 0; w < 4 && found === null; w++) {
  await sim('week');
  await p.waitForSelector('.tkr-social:not([hidden]) .tkr-post');
  const n = await p.$$eval('.tkr-dots button', (x) => x.length);
  for (let i = 0; i < n && found === null; i++) {
    await p.click(`.tkr-dots button:nth-child(${i + 1})`);
    await p.waitForTimeout(350);
    const text = await p.$eval('.tkr-text', (e) => e.textContent);
    if (/fight|gloves|eject|thrown out|tossed|penalty shot/i.test(text)) found = text;
  }
}
console.log('ticker post:', found);
await both('pen-ticker');
await sim('seasonEnd');
await p.evaluate((g) => { location.hash = `#/game/${g}`; }, GAME);
await p.waitForSelector('.box-head');
console.log('penalties:', JSON.stringify(await p.$$eval('.goals li', (l) => l.map((x) => x.textContent))));
await both('pen-box');
await p.evaluate(() => { location.hash = '#/stats/skaters'; });
await p.waitForSelector('table.stats');
await p.click('th[data-key="fights"] button');
await p.waitForTimeout(400);
if ((await p.$eval('th[data-key="fights"]', (e) => e.getAttribute('aria-sort'))) !== 'descending') await p.click('th[data-key="fights"] button');
await p.waitForTimeout(400);
await both('pen-stats-fgt');
console.log('errors', errors);
await browser.close();
