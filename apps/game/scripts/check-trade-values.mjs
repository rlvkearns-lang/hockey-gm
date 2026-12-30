// Run against the local standalone build. The disposable league starts offline.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const game = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('../dist-single/index.html', import.meta.url);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({
    offline: true, hasTouch: true, reducedMotion: 'reduce', viewport: { width: 1440, height: 840 },
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const find = selector => page.locator(selector);
  await page.goto(game.href);
  await find('.pick:has(input[value="VAN"])').click();
  await find('#seed').fill('7');
  await find('#start').click();
  await find('.home-grid').first().waitFor();
  await page.goto(game.href + '#/trades/find');
  for (const name of ['Tom Willander', '2027 1st (VAN)']) {
    await find('.tr-find li.tr-add-row').filter({ hasText: name }).locator('input').check();
  }
  await find('.tr-find-retain select').first().selectOption({ label: '50%' });
  const preview = find('#pc-card .pc-name-link');
  const prospect = find('.tr-find .tr-add-name a[href^="#/prospect/"]').first();
  // Scrolling dismisses a card. Let the scroll event finish before previewing.
  async function center(link) {
    await link.evaluate(el => {
      el.scrollIntoView({ block: 'center' });
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  await center(prospect);
  await prospect.hover();
  const destination = await prospect.getAttribute('href');
  await preview.click({ timeout: 5000 });
  await page.waitForURL(url => url.hash === destination);
  await find('.page-prospect').waitFor();
  await page.goBack();
  await prospect.waitFor();
  assert.equal(await find('.tr-find input:checked').count(), 2);
  assert.equal(await find('.tr-find-retain select').first().inputValue(), '50%');
  // The profile's return link can skip a teammate, so native history alone
  // cannot put the GM back on the same row of the original package.
  await page.setViewportSize({ width: 390, height: 844 });
  const skater = find('.tr-find .tr-add-name a.plink').filter({ hasText: 'Brock Boeser' });
  await center(skater);
  const top = await page.evaluate(() => window.scrollY);
  assert(top > 0);
  // A long press opens the preview outside the trade panel. Following its
  // name must save the same package as tapping the underlying link.
  const touch = await page.context().newCDPSession(page);
  const point = await skater.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await preview.waitFor({ timeout: 5000 });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
  await preview.tap();
  await find('.pl-banner').waitFor();
  await page.goBack();
  await skater.waitFor();
  assert.equal(await find('.tr-find input:checked').count(), 2);
  assert.equal(await find('.tr-find-retain select').first().inputValue(), '50%');
  await page.waitForFunction(y => Math.abs(window.scrollY - y) <= 1, top);
  await skater.tap();
  const original = await find('.pl-banner').elementHandle();
  await find('.pl-mate a.plink').first().tap();
  await original.waitForElementState('hidden');
  await find('.page-player .back a[href="#/trades/find"]').tap();
  await skater.waitFor();
  await page.waitForFunction(y => Math.abs(window.scrollY - y) <= 1, top);
  assert.equal(await find('.tr-find input:checked').count(), 2);
  assert.equal(await find('.tr-find-retain select').first().inputValue(), '50%');
  await page.setViewportSize({ width: 1440, height: 840 });
  const age = find('.tr-find [data-sort=age]');
  await age.press('Enter');
  assert(await age.evaluate(el => el === document.activeElement));
  await page.setViewportSize({ width: 320, height: 568 });
  const strip = find('.tr-find .tr-package');
  const offset = await strip.evaluate(el => {
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft;
  });
  assert(offset > 0);
  const sort = find('.tr-find [data-act=asset-sort]');
  await sort.press('Enter');
  await age.press('Enter');
  assert(await sort.evaluate(el => el === document.activeElement));
  assert.equal(await strip.evaluate(el => el.scrollLeft), offset);
  await page.setViewportSize({ width: 1440, height: 840 });
  await find('[data-act=find]').tap();
  await find('[data-act=compare]').tap();
  const rows = find('.tr-compare > li');
  await rows.first().waitFor();
  assert(await rows.count() > 1);
  const quotes = await rows.evaluateAll(items => items.map(row => ({
    sides: [...row.querySelectorAll('.tr-compare-side')].map(side => ({
      pieces: [...side.querySelectorAll('li')].map(item => item.querySelector('.tr-compare-value')?.textContent),
      sum: Number(side.querySelector('.tr-compare-sum').textContent),
    })),
    net: Number(row.querySelector('.tr-compare-net').textContent.replace('Net ', '').replace('−', '-')),
    kept: row.innerText.match(/50% retained/g)?.length,
  })));
  for (const { sides, net, kept } of quotes) {
    assert.equal(kept, 1);
    for (const { pieces, sum } of sides) {
      assert(pieces.every(value => /^-?\d+$/.test(value)));
      assert.equal(pieces.reduce((n, value) => n + Number(value), 0), sum);
    }
    assert.equal(sides[0].sum - sides[1].sum, net);
  }
  // Keyboard users can Tab into the preview while comparing offers.
  const player = rows.nth(1).locator('a.plink').last();
  const comparison = await rows.allInnerTexts();
  await page.keyboard.press('Tab');
  await center(player);
  await player.focus();
  await preview.waitFor({ timeout: 5000 });
  await page.keyboard.press('Tab');
  assert(await preview.evaluate(link => link === document.activeElement));
  await page.keyboard.press('Enter');
  await find('.pl-banner').waitFor();
  await page.goBack();
  await rows.first().waitFor();
  assert.deepEqual(await rows.allInnerTexts(), comparison);
  for (const [width, height] of [[1440, 840], [1024, 720], [768, 768], [568, 320], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const fits = await rows.evaluateAll(items => items.every(row =>
      [row, ...row.querySelectorAll('.tr-compare-side, .tr-compare-name, .tr-compare-total, .tr-compare-side li')]
        .every(el => el.scrollWidth <= el.clientWidth + 1)));
    assert(fits, width + 'px comparison overflow');
  }

  // A short screen scrolls the package and the list independently. Inspect
  // the pick's original roster, then return through its power play tab.
  await page.setViewportSize({ width: 320, height: 302 });
  const list = find('.tr-compare');
  const scroll = (locator, y) => locator.evaluate((el, top) => {
    el.scrollTop = top;
    return el.scrollTop;
  }, y);
  const listY = await scroll(list, 292);
  assert(listY > 0);
  await find('[data-act=compare]').tap();
  await find('[data-act=found-next]').tap();
  const details = find('.tr-found .tc-cols').nth(1);
  const detailsY = await scroll(details, 1000);
  assert(detailsY > 0);
  await details.locator('.tr-pick-team').tap();
  await find('.cl-nav a[href$="/powerPlay"]').tap();
  await find('.cl-nav a[aria-current][href$="/powerPlay"]').waitFor();
  await page.goBack();
  await find('.cl-nav a[aria-current][href="#/club/VAN"]').waitFor();
  await page.goBack();
  await find('.tr-found-at').filter({ hasText: '2 / ' }).waitFor();
  assert.equal(await details.evaluate(el => el.scrollTop), detailsY);
  // Loading from Details and reconsidering must work just like a profile visit.
  const slide = find('.tr-found > li').nth(1);
  const quote = await slide.innerText();
  await slide.locator('[data-act=load]').tap();
  await find('#trade-build:visible .tr-box.mine .tr-asset').first().waitFor();
  assert.equal(await find('.tr-box.mine [data-act=keep]').first().inputValue(), '50');
  await page.keyboard.press('Tab');
  await page.goBack();
  await find('.tr-found-at').filter({ hasText: '2 / ' }).waitFor({ timeout: 5000 });
  assert.equal(await slide.innerText(), quote);
  assert.equal(await details.evaluate(el => el.scrollTop), detailsY);
  assert.equal(await find('.tr-find input:checked').count(), 2);
  assert.equal(await find('.tr-find-retain select').first().inputValue(), '50%');
  await find('[data-act=compare]').tap();
  await list.waitFor();
  assert.equal(await list.evaluate(el => el.scrollTop), listY);
  await page.setViewportSize({ width: 320, height: 568 });

  // Inspect a player on a phone, then check the loaded draft against the same quote.
  const second = rows.nth(1);
  const before = await second.innerText();
  await second.locator('a.plink').last().tap();
  await find('.pl-banner').waitFor();
  await page.goBack();
  assert.equal(await second.innerText(), before);
  assert.equal(await find('.tr-find input:checked').count(), 2);
  await second.locator('[data-act=load]').tap();
  assert.equal(await find('.tr-box.mine select[data-act=keep]').first().inputValue(), '50');
  assert.deepEqual([Number(await find('[data-get]').first().textContent()), Number(await find('[data-give]').first().textContent())],
    quotes[1].sides.map(side => side.sum));

  // Try a rival listing on a phone, then return to the same filtered block.
  await find('[data-tab=blocks]').tap();
  const rival = find('.tr-others [data-block]').first();
  const team = await rival.getAttribute('data-team');
  const filter = find('.tr-others [data-filter]');
  const order = find('[aria-label="Sort other blocks"]');
  const search = find('[aria-label="Search other blocks"]');
  await filter.selectOption(team);
  await order.selectOption('age');
  await search.fill(team);
  const id = await rival.getAttribute('data-block');
  await rival.tap({ position: { x: 8, y: 8 } });
  await find(`.tr-box.theirs [data-key="p:${id}"]`).waitFor();
  await page.goBack();
  await filter.waitFor();
  assert.equal(await filter.inputValue(), team);
  assert.equal(await search.inputValue(), team);
  assert.equal(await order.inputValue(), 'age');
  assert.equal(await rival.getAttribute('data-block'), id);

  // On short phones the fixed Add bar used to cover the focused options.
  await page.setViewportSize({ width: 568, height: 302 });
  await find('[data-act=block-add]').tap();
  await find('.tr-addpage input[type=search]').focus();
  const visibleFocus = async selector => {
    await page.keyboard.press('Tab');
    assert(await find('.tr-addpage ' + selector).evaluate(el => {
      const r = el.getBoundingClientRect();
      return el === document.activeElement && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), 'Focus hidden on ' + selector);
  };
  await visibleFocus('[data-act=asset-filter]');
  await visibleFocus('[data-act=asset-sort]');
  await page.keyboard.press('Enter');
  await visibleFocus('[data-sort=name]');
  await page.keyboard.press('Enter');
  assert(await find('.tr-addpage [data-act=asset-sort]').evaluate(el => el === document.activeElement));

  // List two players. Inspect a filtered listing and remove that player on a phone.
  await page.setViewportSize({ width: 1440, height: 840 });
  const choices = find('.tr-addpage .tr-add-row:not(.locked) input[type=checkbox]:enabled');
  await choices.nth(0).check();
  await choices.nth(1).check();
  await find('.tr-add-done').tap();
  const mine = find('.tr-block-row a.plink');
  await mine.nth(1).waitFor();
  const mySort = find('.tr-block .tr-block-tools select');
  await mySort.selectOption('name');
  const names = await mine.allTextContents();
  assert.equal(names.length, 2);
  assert(names[0].localeCompare(names[1]) < 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await find('.tr-block .tr-block-tools button').tap();
  assert.deepEqual(await mine.allTextContents(), [names[1], names[0]]);
  const mySearch = find('.tr-block input[type=search]');
  await mySearch.fill(names[1]);
  await mine.tap();
  await find('.pl-banner').waitFor();
  await page.goBack();
  assert.equal(await mySearch.inputValue(), names[1]);
  assert.equal(await mySort.inputValue(), 'name');
  assert.deepEqual(await mine.allTextContents(), [names[1]]);
  await find('[data-act=block-remove]').tap();
  await find('.tr-block [role=status]').filter({ hasText: 'No matches' }).waitFor();
  await mySearch.fill('');
  assert.deepEqual(await mine.allTextContents(), [names[0]]);
  assert.deepEqual(errors, []);
  console.log(quotes.length + ' mixed returns, all values and totals, retention, profile return and Load passed');
} finally {
  await browser.close();
}
