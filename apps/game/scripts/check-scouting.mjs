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

async function advanceWeeks(find, weeks) {
  for (let i = 0; i < weeks; i++) {
    const today = await find('.week-wrap > time').elementHandle();
    await find('.advance summary').click();
    await find('.advance button[data-stop=week]').click();
    await today.waitForElementState('hidden');
    await find('.home-grid').first().waitFor();
  }
}

async function alerts(page, find) {
  // Open a GM thread so the Talks list can be filtered to exclude scouts.
  await page.goto(game.href + '#/trades/ANA');
  await find('[data-act=add-theirs]').tap();
  await find('.tr-add-row input:enabled').first().check();
  await find('[data-act=add-done]').tap();
  await find('[data-act=ask]').tap();
  await find('.tr-answer[data-kind=ask]').waitFor();
  await page.goto(game.href + '#/home');
  await page.setViewportSize({ width: 568, height: 302 });
  await advanceWeeks(find, 9);
  const alert = find('.gm-notice a[href="#/talk"]');
  await alert.waitFor();
  await find('.advance summary').tap();
  for (const stop of ['deadline', 'seasonEnd']) {
    assert(await find('.advance button[data-stop=' + stop + ']').evaluate(button => {
      const r = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(r.right - 10, r.bottom - 8));
    }), stop + ' covered by alert');
  }
  await find('.advance summary').tap();
  await page.goto(game.href + '#/talk');
  await page.getByRole('button', { name: 'GMs', exact: true }).tap();
  assert.equal(await find('.talk-row.waiting:visible').count(), 0);
  // Native input can dismiss the row before the click reaches document.
  await alert.tap();
  await find('.talk-filters button[aria-pressed=true]').filter({ hasText: 'Scouts' }).waitFor({ timeout: 5000 });
  assert.equal(await find('.talk-row.waiting:visible').count(), 2);
  console.log('Landscape Advance controls and grouped scout alert from GMs passed');
}

async function interview(page, find) {
  await advanceWeeks(find, 5);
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

async function gmReplies(page, find) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(game.href + '#/trades/CHI');
  const answer = find('.tr-answer');
  async function inspect(kind) {
    const reply = find('.tr-answer[data-kind="' + kind + '"]');
    const link = reply.locator('a.plink').first();
    await link.waitFor();
    const before = await reply.innerText();
    await link.tap();
    await find('.pl-banner').waitFor();
    await page.goBack();
    await find('#trade-build').waitFor();
    assert.equal(await answer.count(), 1, kind + ' disappeared after visiting the player');
    assert.equal(await reply.innerText(), before);
  }
  await find('[data-act=moving]').tap();
  await inspect('moving');
  await answer.locator('[data-act=load]').first().tap();
  await find('[data-act=ask]').tap();
  await inspect('ask');
  const quote = answer.locator('.tc').first();
  const players = await quote.locator('a.plink').evaluateAll(links => links.map(a => a.hash));
  assert(players.length >= 2);
  await quote.getByRole('button', { name: 'Load' }).tap();
  await answer.waitFor({ state: 'detached' });
  const loaded = await find('.tr-asset a.plink').evaluateAll(links => links.map(a => a.hash));
  assert.deepEqual(loaded.sort(), players.sort());
  console.log('Mobile GM replies and loading the inspected package passed');
}

async function acquireVatrano(page, find) {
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
}

async function tradedPlayer(page, find) {
  await advanceWeeks(find, 3);
  await page.goto(game.href + '#/trades/find');
  await find('[data-act=find-team]').selectOption('ANA');
  const player = find('.tr-find a.plink').filter({ hasText: 'Frank Vatrano' });
  const profile = await player.getAttribute('href');
  const gameLog = async () => {
    await page.goto(game.href + profile + '/game-log');
    await find('.player-log tbody tr').first().waitFor();
    return find('.player-log tbody tr').evaluateAll(rows => rows.map(row => [
      row.querySelector('a.res').hash, row.querySelector('.opp').textContent, row.querySelector('a.res').textContent,
    ]));
  };
  const before = await gameLog();
  assert(before.length > 0);
  await acquireVatrano(page, find);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(game.href + profile);
  assert.match(await find('.pl-bio').innerText(), /San Jose/i);
  assert.equal(await find('.strip-team b').innerText(), 'TOT');
  assert.deepEqual(await gameLog(), before);
  console.log('Acquired player kept his earlier opponents and results on mobile');
}

async function trade(page, find) {
  await acquireVatrano(page, find);
  await page.goto(game.href + '#/home');
  const text = await find('.tkr-social .tkr-text').first().innerText();
  for (const fact of ['Ducks', 'Sharks', 'Frank Vatrano', 'future considerations']) {
    assert(text.toLowerCase().includes(fact.toLowerCase()), text);
  }
  console.log('Completed trade and public ticker passed');
}

try {
  await check('VAN', 7, alerts);
  await check('VAN', 5, interview);
  await check('VAN', 7, gmReplies);
  await check('SJS', 7, trade);
  await check('SJS', 7, tradedPlayer);
} finally {
  await browser.close();
}
