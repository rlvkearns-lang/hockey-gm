// Run after build:single with Playwright installed: node apps/game/scripts/check-layout.mjs
// Exercise the real controls in disposable, offline games. Compare document coordinates
// so scrolling a control into view is not mistaken for a change to the layout.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const game = new URL('../dist-single/index.html', import.meta.url).href;
const browser = await chromium.launch();

async function positions(page, selector) {
  return page.evaluate(async selector => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(resolve));
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) {
      throw new Error('Horizontal page overflow at ' + location.hash);
    }
    return Array.from(document.querySelectorAll(selector), node => {
      const { left, top, width, height } = node.getBoundingClientRect();
      return [left + scrollX, top + scrollY, width, height].map(Math.round);
    });
  }, selector);
}

async function check(page, width) {
  const fixed = async (selector, action) => {
    const before = await positions(page, selector);
    assert(before.length && before.every(rect => rect[2] && rect[3]), 'Missing controls: ' + selector);
    await action();
    const after = await positions(page, selector);
    assert.equal(after.length, before.length, selector);
    for (const [index, rect] of before.entries()) {
      assert(rect.every((v, i) => Math.abs(v - after[index][i]) <= 1),
        width + 'px ' + selector + ' [' + index + '] moved from ' + rect + ' to ' + after[index]);
    }
  };
  const cycle = async (selector, watch = selector) => {
    const buttons = await page.locator(selector).all();
    assert(buttons.length, 'No buttons for ' + selector);
    for (const button of buttons) {
      await fixed(watch, () => button.click());
    }
  };

  await page.goto(game);
  await page.locator('#start').click();
  await page.locator('.home-grid').waitFor();
  await fixed('.week-wrap, .advance summary', async () => {
    await page.locator('.advance summary').click();
    await page.locator('.advance button[data-stop="week"]').click();
    await page.locator('.status-home.has-status').waitFor();
    await page.locator('.home-grid').waitFor();
  });
  await cycle('.home-grid [aria-label="Games counted"] button');
  await cycle('.division-toggle');
  await cycle('.division-toggle');

  await page.goto(game + '#/lines');
  await page.locator('.even-board .slots-forwards').waitFor();
  const toolbar = '.lineup-head button';
  const cards = '.even-board .slot-body .chip, .even-board .goalie-chip:not(.rotate), ' +
    '.even-board :is(.slot-body,.goalies) .chip-meta strong';
  const units = '.lines-bar .profile-nav button';
  await cycle(units, toolbar);
  await page.locator(units).first().click();
  const details = page.locator('.line-details');
  for (const expanded of [false, true]) {
    if (expanded) await fixed(toolbar, () => details.click());
    await cycle('.chips-switch button', toolbar + ', ' + cards);
    await page.locator('.chips-switch button').first().click();
    const bench = page.locator('.even-board .line-bench summary').first();
    if (await bench.count()) {
      await bench.click();
      await cycle('.chips-switch button', toolbar + ', .line-bench[open] .chip, .line-bench[open] .chip-meta strong');
      await page.locator('.chips-switch button').first().click();
      await bench.click();
    }
    const lock = page.locator('.slots-forwards button.lock').first();
    for (const pressed of [true, false]) {
      await fixed(toolbar + ', ' + cards, async () => {
        await lock.click();
        await page.waitForSelector('.slots-forwards button.lock[data-lock-unit="0"][data-lock-slot="0"][aria-pressed="' + pressed + '"]');
      });
    }
  }
  const forward = page.locator('.slots-forwards .chip').first();
  const ovr = await forward.locator('.chip-meta strong').innerText();
  await forward.locator('.chip-name').click();
  assert.equal(parseInt(await page.locator('.pl-metrics .big-ovr strong').innerText(), 10), Number(ovr));
  await cycle('.pl-profile .profile-nav button', '.pl-metrics strong, .pl-profile .profile-nav button');

  await page.goto(game + '#/trades/ANA');
  const tabs = '.tr-tabs [data-tab]';
  await page.locator(tabs).first().waitFor();
  for (const tab of await page.locator(tabs).all()) {
    const id = await tab.getAttribute('data-tab');
    await fixed(tabs, async () => {
      await tab.click();
      await page.locator('.tr-tabs [data-tab="' + id + '"][aria-current="page"]').waitFor();
    });
  }
}

try {
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 720], [1440, 840]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1000 });
    await context.route(/^https?:/, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await check(page, width);
    await context.close();
    console.log('Layout passed at ' + width + ' × ' + height);
  }
} finally {
  await browser.close();
}
