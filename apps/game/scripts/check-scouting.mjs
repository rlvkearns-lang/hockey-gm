// Run after build:single with Playwright. Each game uses a disposable offline context.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const game = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('../dist-single/index.html', import.meta.url);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function check(team, seed, play) {
  const context = await browser.newContext({ offline: true, hasTouch: true, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(game.href);
    await page.locator('.pick:has(input[value="' + team + '"])').click();
    await page.locator('#seed').fill(String(seed));
    await page.locator('#start').click();
    await page.locator('.home-grid').first().waitFor();
    await play(page, selector => page.locator(selector));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function interview(page, find) {
  for (let i = 0; i < 5; i++) {
    const today = await find('.week-wrap > time').elementHandle();
    await find('.advance summary').click();
    await find('.advance button[data-stop=week]').click();
    await today.waitForElementState('hidden');
    await find('.home-grid').first().waitFor();
  }
  await page.goto(game.href + '#/draft');
  await find('select[aria-label=Show]').first().selectOption('scouted');
  await find('table.prospects tbody tr[data-id] a.plink').first().click();
  const tab = find('.pp [data-tab=interview]');
  await tab.click();
  await find('.draft-interview button').first().click();
  const reply = await find('.interview-reply').innerText();
  const ask = find('.pp-ask');
  const scout = (await ask.innerText()).slice(4);
  await page.setViewportSize({ width: 390, height: 844 });
  await ask.tap();
  await page.waitForURL(url => url.hash.startsWith('#/talk/'));
  const earlier = find('.tl-earlier').last();
  await earlier.focus();
  await page.keyboard.press('Enter');
  assert.equal(await find('.tl:focus').count(), 1);
  assert((await find('body').innerText()).includes(scout));
  assert(!(await find('body').innerText()).includes(reply.split('\n').at(-1)));
  await page.goBack();
  await tab.tap();
  assert.equal(await find('.interview-reply').innerText(), reply);
  console.log('Interview, scout, keyboard jump and phone return passed');
}

async function trade(page, find) {
  await page.goto(game.href + '#/trades/find');
  await find('[data-act=find-team]').selectOption('ANA');
  await find('.tr-find li.tr-add-row').filter({ hasText: 'Frank Vatrano' }).locator('input').check();
  await find('[data-act=find]').tap();
  const offer = find('.tr-found li[data-team=ANA]').first();
  assert.match(await offer.innerText(), /Future considerations/);
  await offer.locator('[data-act=load]').first().tap();
  await find('.tr-box.theirs .tr-asset').first().waitFor();
  await find('[data-act=propose]').tap();
  await find('.tr-box.theirs .tr-asset').waitFor({ state: 'detached' });
  await page.goto(game.href + '#/home');
  const text = await find('.tkr-social .tkr-text').first().innerText();
  for (const fact of ['Ducks', 'Sharks', 'Frank Vatrano', 'future considerations']) {
    assert(text.toLowerCase().includes(fact.toLowerCase()), text);
  }
  console.log('Completed trade and public ticker passed');
}

try {
  await check('VAN', 5, interview);
  await check('SJS', 7, trade);
} finally {
  await browser.close();
}
