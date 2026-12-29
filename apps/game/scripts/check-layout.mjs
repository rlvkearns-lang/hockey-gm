// Run after build:single with Playwright installed: node apps/game/scripts/check-layout.mjs
// For the private offline build add --headshots /path/to/index.html.
// Add --portraits-only for just the Lineup and Team logos checks.
// Exercise the real controls in disposable, offline games. Compare document coordinates
// so scrolling a control into view is not mistaken for a change to the layout.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { chromium } = createRequire(import.meta.url)('playwright');
const { values } = parseArgs({ options: { headshots: { type: 'string' }, 'portraits-only': { type: 'boolean' } } });
const game = values.headshots ? pathToFileURL(values.headshots).href : new URL('../dist-single/index.html', import.meta.url).href;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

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

function layoutCheck(page, width) {
  return async (selector, action) => {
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
}

// An embedded photo must replace the crest. With requests blocked on the
// standard build, or Team logos selected, the crest itself must render.
async function checkLinePortraits(page, width, photos = Boolean(values.headshots)) {
  const cards = page.locator('.lines :is(.chip[data-player]:not([data-player=""]),.goalie-chip:not(.rotate)):visible');
  assert(await cards.count(), 'No Lineup players to check');
  const selector = photos ? 'img[src^="data:image/webp;base64,"]:not(.logo)' : 'img.logo[data-team-logo]';
  await cards.evaluateAll(async (nodes, selector) => {
    await Promise.all(nodes.map(async card => {
      const image = card.querySelector('.line-portrait > ' + selector);
      if (!image) throw new Error('Missing ' + selector + ' for ' + card.getAttribute('aria-label'));
      // Exercise lazy pictures below the fold without moving the viewport.
      if (!image.complete) image.loading = 'eager';
      await image.decode();
    }));
    await new Promise(resolve => requestAnimationFrame(resolve));
  }, selector);
  const bad = await cards.evaluateAll((nodes, selector) => nodes.filter(card => {
    const frame = card.querySelector('.line-portrait');
    const image = frame?.querySelector(selector);
    if (!image?.complete || !image.naturalWidth || !image.naturalHeight ||
      !image.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return true;
    const face = frame.getBoundingClientRect();
    const picture = image.getBoundingClientRect();
    const row = card.closest('.slot-body') ?? card;
    return face.width < 28 || face.height < 28 ||
      ['left', 'top', 'right', 'bottom'].some(edge => Math.abs(face[edge] - picture[edge]) > 1) ||
      [...row.querySelectorAll('.chip-name,.chip-meta strong,.line-readout,.lock')].some(el => {
        const r = el.getBoundingClientRect();
        return face.left < r.right - 1 && face.right > r.left + 1 &&
          face.top < r.bottom - 1 && face.bottom > r.top + 1;
      });
  }).map(card => card.getAttribute('aria-label')), selector);
  assert.deepEqual(bad, [], width + 'px missing or overlapping Lineup portrait');
}

async function checkPortraitSettings(page, width) {
  await page.goto(game);
  await page.locator('.pick:has(input[value="VAN"])').click();
  await page.locator('#seed').fill('7');
  await page.locator('#start').click();
  await page.locator('.home-grid').first().waitFor();
  for (const logos of [false, true]) {
    if (logos) {
      await page.goto(game + '#/settings');
      await page.locator('.setting-option:has(input[value="logos"])').click();
      await page.locator('.setting-option:has(input[value="light"])').click();
    }
    await page.goto(game + '#/lines');
    const board = page.locator('.even-board');
    await board.waitFor();
    assert.equal(await board.locator('.slot-body .chip:visible').count(), 18);
    assert.equal(await board.locator('.goalie-chip:not(.rotate):visible').count(), 3);
    for (const group of ['forwards', 'defence']) {
      const bench = board.locator('section[data-group="' + group + '"] .line-bench');
      await bench.locator('summary').click();
      await bench.locator('.tray-chip').first().waitFor();
    }
    await checkLinePortraits(page, width, Boolean(values.headshots) && !logos);
    if (logos) assert.equal(await board.locator('.line-portrait img:not(.logo)').count(), 0);
    await board.locator('.slot-body .chip-name[data-go]').first().click();
    const photo = Boolean(values.headshots) && !logos;
    const portrait = page.locator('.pl-photo > ' + (photo ? 'img[src^="data:image/webp;base64,"]' : 'img.logo'));
    await portrait.waitFor();
    await portrait.evaluate(image => image.decode());
    await checkProfilePortrait(portrait);
  }
}

async function checkProfilePortrait(portrait) {
  const clipped = await portrait.evaluate(image => {
    if (!image.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return true;
    const frame = image.parentElement;
    const banner = frame.closest('.pl-banner');
    const box = image.getBoundingClientRect();
    const bounds = banner.getBoundingClientRect();
    const name = banner.querySelector('h1').getBoundingClientRect();
    const crop = getComputedStyle(frame).overflow === 'visible' ? bounds : frame.getBoundingClientRect();
    const left = Math.max(bounds.left, crop.left);
    const right = Math.min(bounds.right, crop.right, name.left);
    const top = Math.max(bounds.top, crop.top);
    const bottom = Math.min(bounds.bottom, crop.bottom);
    if (!image.classList.contains('logo')) {
      return box.left < left - 1 || box.right > right + 1 || box.top < top - 1 || box.bottom > bottom + 1;
    }
    // The bundled 960 × 640 SVGs have transparent margins. Only their
    // painted pixels need to fit between the banner edge and the name.
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
    const x0 = box.left + (box.width - canvas.width * scale) / 2;
    const y0 = box.top + (box.height - canvas.height * scale) / 2;
    let pixels = 0;
    for (let i = 0; i < data.length / 4; i++) {
      if (data[4 * i + 3] < 128) continue;
      const x = x0 + (i % canvas.width + 0.5) * scale;
      const y = y0 + (Math.floor(i / canvas.width) + 0.5) * scale;
      if (x < left || x >= right || y < top || y > bottom) return true;
      pixels++;
    }
    return pixels === 0;
  });
  assert(!clipped, 'Hidden, clipped or overlapping profile portrait');
}

// Exercise late-season digit counts without changing the game or its save.
async function checkSkaterTotals(page, width) {
  const totals = page.locator('.even-board .slot-body .line-totals:not([aria-hidden])');
  assert(await totals.count(), 'Expected skater stats');
  const errors = await totals.evaluateAll(rows => {
    const samples = rows.map(row => {
      const values = [...row.querySelectorAll('strong')];
      return { row, height: row.offsetHeight, values, original: values.map(v => v.textContent) };
    });
    const fill = ({ values }, stats) => values.forEach((v, i) => { v.textContent = stats[i]; });
    try {
      for (const sample of samples) fill(sample, ['82', '58', '108', '166']);
      return samples.filter(({ row, height, values }) =>
        values.length !== 4 || row.offsetHeight !== height || values.some(v => {
          const number = v.getBoundingClientRect();
          const cell = v.parentElement.getBoundingClientRect();
          return number.height > parseFloat(getComputedStyle(v).lineHeight) + 1 ||
            number.left < cell.left - 1 || number.right > cell.right + 1;
        })
      ).map(({ row }) => row.closest('.chip').getAttribute('aria-label'));
    } finally {
      for (const sample of samples) fill(sample, sample.original);
    }
  });
  assert.deepEqual(errors, [], width + 'px skater totals wrapped or overflowed');
}

async function checkAdvance(page, width) {
  const summary = page.locator('.advance summary');
  await summary.click();
  const fits = await page.locator('.advance .sim').evaluate(menu => {
    const inbox = document.querySelector('.mast .inbox').getBoundingClientRect();
    const tabs = document.querySelector('.bbar').getBoundingClientRect();
    const rect = menu.getBoundingClientRect();
    const actions = [...menu.querySelectorAll('button, a')];
    return rect.top >= inbox.bottom && rect.left >= 0 && rect.right <= innerWidth &&
      rect.bottom <= (tabs.height ? tabs.top : innerHeight) && actions.length > 0 &&
      actions.every(action => {
        const r = action.getBoundingClientRect();
        return r.height >= 44 && action.contains(document.elementFromPoint(r.right - 4, r.bottom - 4));
      });
  });
  assert(fits, width + 'px Advance options clipped, covered or too small');
  await page.locator('.advance .sim :is(button, a)').last().press('Escape');
  assert.equal(await page.locator('.advance[open]').count(), 0);
  assert(await summary.evaluate(node => node === document.activeElement));
}

// Focus the score at either end, as a keyboard user would. Only the games
// should scroll horizontally, with the date and calendar link still in reach.
async function checkFinals(page, width) {
  const strip = page.locator('.ticker');
  const games = strip.locator('.tk-game');
  assert(await games.count() > 0, 'Expected final scores after one week');
  await strip.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const fixed = layoutCheck(page, width);
  for (const game of [games.last(), games.first()]) {
    await fixed('.tk-label, .tk-all', async () => {
      await game.focus();
      const fits = await game.evaluate(link => {
        const viewport = link.parentElement.getBoundingClientRect();
        const r = link.getBoundingClientRect();
        const all = document.querySelector('.tk-all');
        const target = all.getBoundingClientRect();
        return r.left >= viewport.left - 1 && r.right <= viewport.right + 1 &&
          r.height >= 44 && link.scrollWidth <= link.clientWidth + 1 &&
          link.contains(document.elementFromPoint(r.left + 4, r.bottom - 4)) &&
          target.height >= 44 && all.contains(document.elementFromPoint(target.right - 4, target.top + 4));
      });
      assert(fits, width + 'px final score or All scores is clipped or covered');
    });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

// At desktop widths the opening dashboard ends with the full scores strip.
// Check both sides of the equal-column breakpoint in the same played week.
async function checkDesktopHome(page) {
  const original = page.viewportSize();
  const bottom = rect => rect[1] + rect[3];
  const sizes = [
    [901, 720], [1024, 720], [1150, 720], [1151, 720],
    [1280, 720], [1366, 768], [1440, 720], [1440, 840],
  ];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const [card, links, scores] = await positions(page, '.next-game, .home-jumps, .ticker');
    assert(Math.abs(bottom(card) - bottom(links)) <= 1, width + 'px matchup and links misaligned');
    const [marks, away, home] = await positions(page, '.matchup-marks, .matchup-marks .fixture');
    assert([away, home].every(row => Math.abs(row[2] - marks[2]) <= 1 && row[3] >= 44),
      width + 'px matchup links do not fill their rows');
    assert(bottom(scores) <= height, width + 'px scores end below screen at ' + bottom(scores));
  }
  await page.setViewportSize(original);
}

// A short phone used to give a game-winning scorer just 33 px beside the tags.
// Check the real result, then pan the player tables and sort without losing names.
async function checkBoxScore(page, width) {
  const clipped = await page.locator('.page-game :is(.goal-text, .event-time, .event-result, .three-stars li, .club-name, .box-players td, .box-players .sort)').evaluateAll(nodes =>
    nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
  assert.deepEqual(clipped, [], width + 'px clipped box score');
  assert(await page.locator('.goals .goal-text').count(), 'Expected scoring events');
  const tables = page.locator('.box-players table');
  assert.equal(await tables.count(), 4);
  for (const table of await tables.all()) {
    const readable = await table.evaluate(el => {
      const wrap = el.parentElement;
      wrap.scrollLeft = 0;
      const points = el.querySelector('th[data-key=p]');
      if (points && points.getBoundingClientRect().right > wrap.getBoundingClientRect().right + 1) return false;
      if (![...el.querySelectorAll('.sort, .plink')].every(link => link.offsetHeight >= 44)) return false;
      wrap.scrollLeft = wrap.scrollWidth;
      const left = wrap.getBoundingClientRect().left;
      return [...el.querySelectorAll('.box-name')].every(name => {
        const r = name.getBoundingClientRect();
        return r.left >= left - 1 && r.right < left + wrap.clientWidth &&
          (!wrap.scrollLeft || Math.abs(r.left - left) <= 1);
      });
    });
    assert(readable, width + 'px box score targets, points or pinned names');
  }
  const time = page.locator('.box-skaters th[data-key=toi]').first();
  await time.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  for (const direction of ['descending', 'ascending']) {
    await layoutCheck(page, width)('.box-skaters .sort', () => time.locator('button').click());
    assert.equal(await time.getAttribute('aria-sort'), direction);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function checkResults(page, width) {
  const fixed = layoutCheck(page, width);
  // Start from a fresh opening day. Advancing by a week can skip the
  // completed game state, when today's result joins the opponent and date.
  await page.goto(game);
  await page.locator('#seed').fill('5');
  await page.locator('#start').click();
  await page.locator('.week').waitFor();
  const homeNav = width > 900 ? '.mast' : '.bbar';
  const header = '.mast .wordmark, .mast .inbox, .ticker-toggle, .advance summary';
  await fixed(header + ', .quick-play button', () => checkAdvance(page, width));
  const strip = '.week .wd, .week .dn, .next-game, .lineup-link, .division-toggle, ' + homeBoards;
  for (let i = 0; i < 2; i++) {
    await fixed(strip, async () => {
      await page.locator('.quick-play button').click();
      await page.locator('.box-head').waitFor();
      if (i === 0) await checkBoxScore(page, width);
      await page.locator(homeNav + ' a[href="#/home"]:not(.wordmark)').click();
      await page.locator('.wd.today .res').waitFor();
    });
    const fits = await page.locator('.wd.today').evaluate(day => {
      const tile = day.getBoundingClientRect();
      const opponent = day.querySelector('b[aria-label]').getBoundingClientRect();
      const score = day.querySelector('.res').getBoundingClientRect();
      return score.top >= opponent.bottom - 1 && score.bottom <= tile.bottom &&
        score.left >= tile.left && score.right <= tile.right && day.scrollWidth <= day.clientWidth;
    });
    assert(fits, width + 'px result overlaps or escapes today');
    // A final adds a score inside today's card. The card itself can stay put
    // while the date and crest jump above the rest of the week.
    for (const selector of ['.week .dn', '.week .wd > b', '.week .wd .logo']) {
      const rows = await positions(page, selector);
      assert(rows.length && rows.every(r => Math.abs(r[1] - rows[0][1]) <= 1 && r[3] === rows[0][3]),
        width + 'px uneven ' + selector + ' after Play');
    }
    const last = page.locator('.next-game .lastline');
    await last.evaluate(link => link.scrollIntoView({ block: 'center' }));
    const readable = await last.evaluate(link => {
      const [us, them] = [...link.querySelectorAll('.last-goals')].map(n => n.getBoundingClientRect());
      const venue = link.querySelector('.venue').getBoundingClientRect();
      const row = link.getBoundingClientRect();
      return row.height >= 44 && link.scrollWidth <= link.clientWidth + 1 &&
        us.top === them.top && Math.abs(us.right - them.left) <= 1 && them.right < venue.left &&
        link.contains(document.elementFromPoint(row.left + 3, row.top + row.height / 2));
    });
    assert(readable, width + 'px split or clipped Last game result');
    if (i === 0) {
      const game = await last.getAttribute('href');
      const date = last.locator('time');
      if (width < 1000) await date.tap();
      else await date.click();
      await page.locator('.box-head').waitFor();
      assert.equal(new URL(page.url()).hash, game);
      await page.locator(homeNav + ' a[href="#/home"]:not(.wordmark)').click();
      await last.waitFor();
    }
  }

  // On this seed Vancouver misses the playoffs. Losing Play should not move
  // Advance, Inbox or the other controls on the short landscape screen.
  if (width === 568) {
    for (const [stop, next] of [['seasonEnd', '[data-stop=end]'], ['end', '[data-step=lottery]']]) {
      await fixed(header, async () => {
        await page.locator('.advance summary').click();
        await page.locator('.advance [data-stop=' + stop + ']').click();
        await page.locator('.topbar:not(.busy) .advance ' + next).waitFor({ state: 'attached', timeout: 90000 });
        await checkAdvance(page, width);
      });
    }
    assert.equal(await page.locator('.quick-play button').count(), 0);
    await page.goto(game + '#/playoffs');
    await page.locator('.po-final a.series').tap();
    const reports = '.page-playoffs .sb-foot a';
    await page.locator(reports).first().waitFor();
    const games = await positions(page, reports);
    assert(games.length >= 4 && games.length <= 7 && games.every(rect => rect[3] >= 44));
    await page.setViewportSize({ width: 320, height: 640 });
    const [left, score, right] = await positions(page, '.series-head .logo, .series-count');
    assert(left[2] > 0 && right[2] > 0 && left[0] + left[2] < score[0] && score[0] + score[2] < right[0],
      'Series score overlaps a crest on a narrow phone');
    await page.locator(reports).last().tap();
    await page.locator('.box-head').waitFor();

    // The first completed season supplies actual finalists alongside the historical rows.
    await page.goto(game + '#/records/champions');
    await page.locator('.in-save .rec-finalist').waitFor();
    await page.locator('a[href="#/records/awards"]').tap();
    const winner = page.locator('.in-save .rec-result').first();
    await winner.waitFor();
    const team = await winner.locator('.history-team').getAttribute('data-code');
    assert(team);
    await page.locator('.rec-search input').fill(team);
    assert(await winner.isVisible());
    assert(await page.locator('.in-save .rec-finalist').first().isVisible());
    await winner.tap();
    await page.locator('.pl-strip').waitFor();
    await page.locator('.back a').tap();
    await page.locator('#rc-award').waitFor();
    assert.equal(await page.locator('#rc-award').inputValue(), 'hart');
    assert.equal(await page.locator('.rec-search input').inputValue(), team);
    await checkRenewals(page);
    await checkFreeAgents(page);
  }
}

// Continue the disposable playoff run into summer so the checks use real
// expiring deals, player conversations and a buyout quote.
async function checkRenewals(page) {
  await page.goto(game + '#/lottery');
  for (const act of ['reveal-all', 'to-draft', 'auto', 'sim-end']) {
    await page.locator('[data-act="' + act + '"]').tap();
  }
  await page.locator('[data-act="sim-end"]').waitFor({ state: 'detached', timeout: 90000 });
  await page.goto(game + '#/contracts');
  await page.locator('.renewals [data-act="talk"]:enabled').first().tap();
  await page.locator('.renewals tr.talk-row').first().waitFor();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const controls = await positions(page, '.renewals :is(button,input,select,.plink)');
    assert(controls.length && controls.every(([x, , w, h]) => x >= 0 && x + w <= width && h >= 44),
      width + 'px re-signing controls off screen or too short');
    assert(await page.locator('.renewals .table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    const buy = page.locator('.payroll [data-act="buyout"]').first();
    await buy.tap();
    const cancel = page.locator('.buyout [data-act="cancel"]');
    await cancel.waitFor();
    const cost = await positions(page, '.buyout-text, .buyout button');
    assert(cost.length === 3 && cost.every(([x, , w]) => x >= 0 && x + w <= width),
      width + 'px buyout cost or decision out of view');
    assert(await cancel.evaluate(el => el === document.activeElement));
    await cancel.tap();
    assert(await buy.evaluate(el => el === document.activeElement));
  }
  const row = page.locator('.renewals tr[data-id]:has(.offer)').first();
  const id = await row.getAttribute('data-id');
  const draft = page.locator(`.renewals tr[data-id="${id}"]`);
  const hit = draft.locator('input[aria-label="Cap hit in millions"]');
  await hit.fill('4.321');
  await page.locator('.expiring th[data-key="age"] button').tap();
  assert.equal(await hit.inputValue(), '4.321');
  await draft.locator('a.plink').first().tap();
  await page.locator('.pl-banner').waitFor();
  await page.locator('.back a').first().tap();
  await page.locator('.renewals tr.talk-row').first().waitFor();
  assert.equal(await hit.inputValue(), '4.321');
  assert.equal(await page.locator('.expiring th[aria-sort]').getAttribute('data-key'), 'age');
}

// Keep the selected player and unsent bid together across table redraws
// and when the offer moves between the sidebar and the player's row.
async function checkFreeAgents(page) {
  for (let day = 0; day < 4; day++) {
    const next = page.locator('[data-act="resign-next"]');
    const old = await next.elementHandle();
    await next.tap();
    await page.waitForFunction(el => !el.isConnected, old);
  }
  await page.locator('[data-act="open-fa"]').tap();
  const form = page.locator('.fa-board .offer-form');
  await form.waitFor();
  const player = await form.getAttribute('data-man');
  const hit = form.locator('input');
  await hit.fill('10.125');
  await page.locator('.fa th[data-key="age"] button').tap();
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator(width >= 1280 ? '.pb-side .offer-form' : '.fa tr.sel + .fa-form-row .offer-form').waitFor();
    assert.equal(await form.getAttribute('data-man'), player);
    assert.equal(await hit.inputValue(), '10.125');
    const controls = await positions(page, '.fa-board :is(button,.plink,select,input[type=number])');
    assert(controls.length && controls.every(([x, , w, h]) => x >= 0 && x + w <= width && h >= 44),
      width + 'px inaccessible free agent controls');
    assert(await page.locator('.fa-board .table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth + 1),
      width + 'px free agents need sideways scrolling');
    if (width === 390 || width === 1440) {
      await form.locator('a.plink').first().tap();
      await page.locator('.pl-banner').waitFor();
      assert.match(await page.locator('.pl-bio').innerText(), /free agent/i);
      assert.match(await page.locator('.pl-strip').textContent(), /GP[1-9]/);
      await page.goBack();
      await form.waitFor();
      assert.equal(await form.getAttribute('data-man'), player);
      assert.equal(await hit.inputValue(), '10.125');
      assert.equal(await page.locator('.fa th[aria-sort]').getAttribute('data-key'), 'age');
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.fa-form-row .offer-form').waitFor();
  await form.locator('[data-act="offer"]').tap();
  const withdraw = form.locator('[data-act="withdraw"]');
  await withdraw.waitFor();
  assert.equal(await page.locator('.fa tr.mine.sel').getAttribute('data-id'), player);
  assert.equal(await page.locator('.fa th[aria-sort]').getAttribute('data-key'), 'age');
  await withdraw.tap();
  await withdraw.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.fa tr.mine').count(), 0);
}

async function checkRecords(page, width) {
  const fixed = layoutCheck(page, width);
  const tabs = '.page-records .season-tabs a';
  const fits = async () => {
    const readable = await page.locator('.page-records :is(.table-wrap, th, td, .history-team, .plink)').evaluateAll(nodes =>
      nodes.length > 0 && nodes.every(n => n.scrollWidth <= n.clientWidth + 1 && (!n.matches('.plink') || n.offsetHeight >= 44)));
    assert(readable, width + 'px clipped history or small player link');
  };
  await page.goto(game + '#/records/champions');
  await page.locator('.rec-cup').first().waitFor();
  await fits();
  await fixed(tabs, async () => {
    await page.locator(tabs + '[href="#/records/awards"]').click();
    await page.locator('#rc-award').waitFor();
  });
  const input = page.locator('.rec-search input');
  const select = page.locator('#rc-award');
  const controls = tabs + ', .rec-search input, #rc-award';
  await fixed(controls, () => input.fill('1993-94'));
  for (const award of ['presidents', 'defD', 'hart']) {
    await fixed(controls, () => select.selectOption(award));
    assert.equal(await input.inputValue(), '1993-94');
  }
  assert.equal(await page.locator('.rec-table tbody tr:visible').count(), 1);
  await fixed(controls, () => input.fill(''));
  await fits();
  await fixed(tabs, async () => {
    await page.locator(tabs + '[href="#/records/records"]').click();
    await page.locator('.records-lists').waitFor();
  });
  const toggle = '.page-records .phase-switch button';
  for (const [index, points] of [[1, '2857'], [0, '215']]) {
    await fixed(tabs + ', ' + toggle, () => page.locator(toggle).nth(index).click());
    assert.equal(await page.locator('.records-lists section').count(), 6);
    assert.equal(await page.locator('.records-lists section').nth(2).locator('td.strong').first().textContent(), points);
    await fits();
  }
}

// The first salary must be readable before scrolling. Later seasons, dead
// money and totals should stay aligned with a name still in view.
async function checkPayroll(page, width) {
  await page.goto(game + '#/contracts');
  const sheet = page.locator('.payroll .table-wrap');
  await sheet.waitFor();
  const fixed = layoutCheck(page, width);
  const toggle = page.locator('.pay-heading button');
  const name = '.payroll thead .stick-name';
  const first = '.payroll th[data-key="s0"] button';
  const [bounds, current] = await Promise.all([sheet.boundingBox(), page.locator(first).boundingBox()]);
  assert(current.x + current.width <= bounds.x + bounds.width + 1, width + 'px first salary cut off');
  const links = await positions(page, '.payroll tbody .plink');
  assert(links.length && links.every(rect => rect[3] >= 44));
  await fixed('.payroll th:not(.pay-detail) button.sort', () => page.locator(first).click());
  assert.equal(await page.locator('.payroll [aria-sort="ascending"]').getAttribute('data-key'), 's0');
  const align = async () => {
    const years = await positions(page, '.payroll th.pay-year');
    const totals = await positions(page, '.payroll .total-row td.num');
    assert.equal(years.length, 5);
    assert.equal(totals.length, 5);
    for (const [i, [x, , w]] of years.entries()) {
      assert(Math.abs(x - totals[i][0]) <= 1 && Math.abs(w - totals[i][2]) <= 1, width + 'px payroll total out of line');
    }
  };
  await align();
  if (await toggle.isVisible()) {
    for (const count of [4, 0]) {
      await fixed(name + ', .pay-heading button', () => toggle.click());
      assert.equal(await page.locator('.payroll th.pay-detail:visible').count(), count);
      await align();
      if (count && width <= 390) {
        await page.locator(name + ' button').focus();
        for (const key of ['Tab', 'Shift+Tab']) {
          for (let i = 0; i < 9; i++) {
            await page.keyboard.press(key);
            const visible = await sheet.evaluate(el => {
              const button = document.activeElement;
              const rect = button.getBoundingClientRect();
              const pinned = el.querySelector('thead .stick-name').getBoundingClientRect();
              return button.matches('thead .sort') && rect.right <= el.getBoundingClientRect().right + 1 &&
                (button.closest('.stick-name') !== null || rect.left >= pinned.right - 1);
            });
            assert(visible, width + 'px payroll heading hidden after ' + key);
          }
        }
      }
    }
  }
  await sheet.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  const [player, last, total] = await positions(page, name + ', .payroll th[data-key="s4"], .payroll .pay-total');
  assert(player[0] >= bounds.x - 1 && player[0] + player[2] <= last[0] + 1);
  assert(Math.abs(player[0] - total[0]) <= 1 && last[0] + last[2] <= bounds.x + bounds.width + 1);
}

async function checkPlayoffRace(page, width) {
  await page.goto(game + '#/playoffs');
  await page.locator('.po-picture').waitFor();
  const fixed = layoutCheck(page, width);
  const tabs = '.page-playoffs .season-tabs a';
  const sorts = '.po-picture th .sort';
  const other = page.locator(tabs + ':not([aria-current])');
  const href = await other.getAttribute('href');
  await fixed(tabs + ', ' + sorts, async () => {
    await other.click();
    await page.locator(tabs + '[aria-current="page"][href="' + href + '"]').waitFor();
  });
  const headers = await positions(page, sorts);
  assert.equal(headers.length, 12);
  assert(headers.every(([x, , w, h], i) => h >= 44 && x === headers[i % 6][0] && w === headers[i % 6][2]),
    width + 'px playoff standings and Out columns must line up');
  const points = page.locator('.po-picture th[data-key=pts]').first();
  for (const order of ['descending', 'ascending']) {
    await fixed(sorts, () => points.locator('button').click());
    assert.equal(await points.getAttribute('aria-sort'), order);
  }
  const cells = page.locator('.po-picture :is(.table-wrap, .sort, td, .clink, .ser-team)');
  assert(await cells.evaluateAll(nodes => nodes.every(n => n.scrollWidth <= n.clientWidth + 1)),
    width + 'px playoff race clips a team or stat');
  // Moving from the top eight to Out must clear the fixed navigation bars.
  await page.locator('.po-picture table').first().locator('.clink').last().focus();
  for (const key of ['Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    assert(await page.evaluate(() => {
      const link = document.activeElement;
      const r = link.getBoundingClientRect();
      return link.closest('.po-picture') && link.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }), width + 'px playoff race keyboard focus obscured');
  }
}

// New scorers, results and social posts must not shift the controls below
// the tables when the first games finish or the GM returns from a box score.
const homeBoards = '.form-five > :not(:first-child), .scoring-views, ' +
  '.home-grid [aria-label="Games counted"] button, .club-rates summary, .home-jumps > a';

async function check(page, width) {
  const fixed = layoutCheck(page, width);
  const cycle = async (selector, watch = selector) => {
    const buttons = await page.locator(selector).all();
    assert(buttons.length, 'No buttons for ' + selector);
    for (const button of buttons) {
      await fixed(watch, () => button.click());
    }
  };

  await page.goto(game);
  await page.locator('#start').click();
  await page.locator('.home-grid:not(.more-home)').waitFor();
  const matchup = '.week-wrap, .advance summary, .next-game, .form-five, .last-game, .lineup-link, .division-toggle';
  assert.equal(await page.locator('.form-five a, .lastline').count(), 0);
  await fixed(matchup + ', ' + homeBoards, async () => {
    await page.locator('.advance summary').click();
    await page.locator('.advance button[data-stop="week"]').click();
    await page.locator('.status-home.has-status').waitFor();
    await page.locator('.home-grid:not(.more-home)').waitFor();
  });
  await checkFinals(page, width);
  if (width === 1440) await checkDesktopHome(page);
  const scoring = '.home-grid [aria-label="Games counted"] button';
  const homeControls = scoring + ', .form-five a, .lastline, .lineup-link, .club-rates summary, .home-jumps > a';
  const dashboard = '.club-title, .week-wrap > time, .week .wd, .next-game, ' + homeControls;
  const days = page.locator('.week button.wd');
  const simTo = page.locator('.week-act button');
  assert.equal(await days.count(), 6);
  const checkDays = async () => {
    const overflowing = await page.locator('.week .wd b').evaluateAll(labels =>
      labels.filter(label => label.getBoundingClientRect().width > label.parentElement.clientWidth)
        .map(label => label.innerText));
    assert.deepEqual(overflowing, [], width + 'px clipped opponents: ' + overflowing.join(', '));
  };
  await checkDays();
  await cycle('.week button.wd', dashboard);
  const target = days.last();
  assert.equal(await target.getAttribute('aria-pressed'), 'true');
  await fixed(dashboard, async () => {
    await target.press('Tab');
    assert(await simTo.evaluate(el => document.activeElement === el));
    await simTo.press('Escape');
    assert(await target.evaluate(el => document.activeElement === el));
    assert.equal(await simTo.count(), 0);
  });
  await fixed(dashboard, () => target.click());
  await fixed(dashboard, () => target.click());
  assert.equal(await simTo.count(), 0);
  const results = page.locator('.form-five a');
  for (const [, , w, h] of await positions(page, '.form-five a')) {
    assert(w >= 35 && h >= 44, width + 'px recent result target too small');
  }
  const hrefs = links => links.evaluateAll(items => items.map(a => a.getAttribute('href')));
  assert(await results.count(), 'Expected completed games after advancing a week');
  await cycle(scoring, homeControls);
  const scores = page.locator('.home-grid .l5-sc:visible');
  assert.deepEqual(await hrefs(scores.locator('..')), await hrefs(results));
  await fixed(homeControls, () => page.locator(scoring).first().click());
  const division = page.locator('.division-toggle');
  const standings = page.locator('a.r-div:visible');
  const home = dashboard + ', .division-toggle';
  assert.equal(await standings.count(), 5);
  await fixed(home, () => division.click());
  assert.equal(await standings.count(), 8);
  for (const team of await standings.all()) await team.click({ trial: true });
  await fixed(home, () => division.click());
  assert.equal(await standings.count(), 5);
  await fixed(home, () => division.click());
  await standings.last().focus();
  await fixed(home, () => standings.last().press('Escape'));
  assert(await division.evaluate(el => document.activeElement === el));
  assert.equal(await standings.count(), 5);
  await fixed(home, () => division.click());
  await cycle(scoring, home);
  await fixed(home, () => page.locator(scoring).first().click());
  assert.equal(await standings.count(), 8);
  await fixed(home, () => division.click());
  assert.equal(await standings.count(), 5);
  const date = await target.getAttribute('data-date');
  await fixed(dashboard, () => target.click());
  await simTo.click();
  await page.locator('.week .today time[datetime="' + date + '"]').waitFor();
  assert.equal(await simTo.count(), 0);
  await checkDays();

  const nav = width > 900 ? '.mast' : '.bbar';
  const header = '.mast .wordmark, .mast .inbox, .quick-play button, .advance summary' +
    (width > 900 ? ', .mast a:not(.wordmark,.inbox)' : '');
  const [brand, advance] = await positions(page, '.mast .wordmark, .advance summary');
  assert(advance[1] + advance[3] <= brand[1] + brand[3] + 1, width + 'px Advance wrapped below navigation');
  // Home moves the feed below the dashboard. Both the header and the
  // shortcuts should hold still even when the post changes or disappears.
  const feed = page.locator('.home-jumps .tkr-social');
  const second = feed.locator('.tkr-dot').nth(1);
  const homeLayout = header + ', ' + dashboard + ', .home-jumps, .more-home';
  const atTop = () => page.evaluate(() => window.scrollTo(0, 0));
  await atTop();
  const rates = page.locator('.club-rates summary');
  const totals = page.locator('.club-rates .rate-detail > span');
  const ratesLayout = homeLayout + ', .club-rates summary > span, .ticker';
  await fixed(ratesLayout, () => rates.press('Enter'));
  assert.equal(await totals.count(), 4);
  // Supplemental numbers must fit below their own percentage or total,
  // even when the four cards wrap into two rows.
  const fits = await totals.evaluateAll(items => {
    const cards = document.querySelectorAll('.club-rates summary > span');
    return items.every((item, i) => {
      const card = cards[i].getBoundingClientRect();
      const main = cards[i].querySelector('strong').getBoundingClientRect();
      const detail = item.getBoundingClientRect();
      return detail.top >= main.bottom && detail.bottom <= card.bottom + 1 &&
        detail.left >= card.left - 1 && detail.right <= card.right + 1 &&
        item.scrollWidth <= item.clientWidth &&
        item.firstElementChild.getBoundingClientRect().right <= item.lastElementChild.getBoundingClientRect().left;
    });
  });
  assert(fits, width + 'px team stats overlap or overflow');
  await fixed(ratesLayout, () => rates.press('Space'));
  assert(!await totals.first().isVisible());
  // Exercise each card, including the area occupied by the extra numbers.
  for (const card of await rates.locator(':scope > span').all()) {
    const { width: w, height: h } = await card.boundingBox();
    const position = { x: w - 19, y: h - 14 };
    const press = () => width < 1000 ? card.tap({ position }) : card.click({ position });
    await fixed(ratesLayout, press);
    assert(await totals.first().isVisible());
    await fixed(ratesLayout, press);
    assert(!await totals.first().isVisible());
  }
  await atTop();
  await fixed(homeLayout, async () => {
    await second.press('Enter');
    await feed.locator('.tkr-sliding').waitFor({ state: 'hidden' });
    await atTop();
  });
  const hide = feed.locator('.tkr-min');
  const restore = page.locator('.home-jumps [data-show=social]');
  for (const [from, to] of [[hide, restore], [restore, hide]]) {
    await fixed(homeLayout, async () => {
      await from.press('Enter');
      assert(await to.evaluate(el => document.activeElement === el));
      await atTop();
    });
  }
  assert.equal(await second.getAttribute('aria-current'), 'true');
  const visit = async (route, ready) => {
    await fixed(header, async () => {
      // Click the padding, well outside the text.
      await page.locator(nav + ' a[href="#/' + route + '"]:not(.wordmark)').click({ position: { x: 3, y: 6 } });
      await page.locator(ready).first().waitFor();
    });
  };
  await visit('schedule', '.month-nav');
  await visit('home', '.home-grid:not(.more-home)');
  await visit('lines', '.even-board .slots-forwards');
  const toolbar = '.lineup-head button';
  // With both tickers hidden the panel must still be reachable.
  const toggle = page.locator('.ticker-toggle');
  const panel = page.locator('#ticker-panel');
  const mainRow = header + ', .ticker-toggle';
  await fixed(toolbar, async () => {
    await fixed(mainRow, () => toggle.click());
    for (const kind of ['cal', 'social']) {
      await fixed(mainRow, () => panel.locator('.tkr-' + kind + ' .tkr-min').click());
    }
    await panel.locator('[data-show=social]').press('Escape');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert(await toggle.evaluate(el => document.activeElement === el));
    await fixed(mainRow, () => toggle.click());
    for (const kind of ['calendar', 'social']) {
      await fixed(mainRow, () => panel.locator('[data-show=' + kind + ']').click());
    }
    assert.equal(await panel.locator('.tkr-min:visible').count(), 2);
    await fixed(mainRow, () => toggle.click());
  });
  const cards = '.even-board .slot-body .chip, .even-board .goalie-chip:not(.rotate), ' +
    '.even-board :is(.slot-body,.goalies) .chip-meta strong';
  const units = '.lines-bar .profile-nav button';
  const clipped = await page.locator(units).evaluateAll(buttons =>
    buttons.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.getAttribute('aria-label')));
  assert.deepEqual(clipped, [], width + 'px clipped lineup tabs: ' + clipped.join(', '));
  await cycle(units, toolbar);
  for (const name of ['Power play', 'Penalty kill', 'Overtime']) {
    await page.locator(units + '[aria-label="' + name + '"]').click();
    const slots = '.unit-view > :not([hidden]) .slots';
    const rows = page.locator(slots + ' .unit');
    assert(await rows.count() > 0);
    for (const row of await rows.all()) {
      const boxes = await row.locator('.slot-body').evaluateAll(cards => cards.map(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      }));
      assert(boxes.length > 1);
      for (const [i, box] of boxes.entries()) {
        assert(Math.abs(box.width - boxes[0].width) <= 1 && Math.abs(box.height - boxes[0].height) <= 1,
          width + 'px ' + name + ' has uneven cards');
        if (i === 0) continue;
        const prev = boxes[i - 1];
        if (width >= 1200) assert(box.y === prev.y && box.x >= prev.x + prev.width);
        if (width <= 720) assert(box.x === prev.x && box.y >= prev.y + prev.height);
      }
    }
    await checkLinePortraits(page, width);
    await cycle('.chips-switch button', toolbar + ', ' + slots + ' .slot-body, ' + slots + ' .chip-meta strong');
    await page.locator('.chips-switch button').first().click();
    const first = page.locator(slots + ' .chip').first();
    const player = await first.getAttribute('data-player');
    await first.locator('.chip-name').click();
    await page.locator('.page-player .back a').click();
    await page.locator(units + '[aria-label="' + name + '"][aria-pressed=true]').waitFor();
    assert.equal(await first.getAttribute('data-player'), player);
  }
  await page.locator(units).first().click();
  assert.equal(new URL(page.url()).hash, '#/lines');
  const details = page.locator('.line-details');
  for (const expanded of [false, true]) {
    if (expanded) await fixed(toolbar, () => details.click());
    await cycle('.chips-switch button', toolbar + ', ' + cards);
    await page.locator('.chips-switch button').first().click();
    await checkLinePortraits(page, width);
    await checkSkaterTotals(page, width);
    // Team-Colours p. 3 puts LD above RD, including when Details is open.
    // Small screens can stack whole pairs but must keep partners together.
    const defence = await positions(page, '.even-board .slots-defence .slot-body');
    assert.equal(defence.length, 6);
    for (let i = 0; i < defence.length; i += 2) {
      const [x, y, w, h] = defence[i];
      const [rx, ry, rw] = defence[i + 1];
      assert(rx === x && rw === w && ry >= y + h, width + 'px split defence pair ' + (1 + i / 2));
      if (i && width >= (expanded ? 760 : 360)) {
        const [prevX, , prevW] = defence[i - 2];
        assert(x >= prevX + prevW && y === defence[0][1] && ry === defence[1][1],
          width + 'px uneven defence columns');
      }
    }
    if (!expanded) {
      // The starting skaters fit a common height at each tested size.
      // Other rosters may need more space to keep long names readable.
      const rows = await positions(page, '.even-board .slot-body');
      const heights = rows.map(rect => rect[3]);
      assert.equal(heights.length, 18);
      assert(Math.min(...heights) >= 66 && Math.max(...heights) - Math.min(...heights) <= 1,
        width + 'px inconsistent skater heights: ' + heights);
    }
    // Use the padding away from the checkbox and text. Switching control
    // hides the locks but must leave the cards and ratings in their tracks.
    const edge = async (target, right) => {
      const { width: w, height: h } = await target.boundingBox();
      assert(w >= 44 && h >= 44, width + 'px small lineup target ' + w + ' × ' + h);
      const position = { x: right ? w - 4 : 4, y: right ? h - 4 : 4 };
      if (width < 1000) await target.tap({ position });
      else await target.click({ position });
    };
    for (const group of ['forwards', 'defence']) {
      const section = '.even-board [data-group="' + group + '"]';
      const coach = page.locator(section + ' .coach-toggle');
      for (const enabled of [false, true]) {
        await fixed(toolbar + ', ' + cards + ', .even-board .coach-toggle', async () => {
          await edge(coach, enabled);
          await page.locator(section + ' button.lock').first().waitFor({ state: enabled ? 'visible' : 'detached' });
          assert.equal(await coach.locator('input').isChecked(), enabled);
        });
      }
    }
    for (const section of await page.locator('.even-board .group:has(.line-bench)').all()) {
      const bench = section.locator('.line-bench summary');
      const tray = section.locator('.line-bench[open] .chip').first();
      if (width >= 1000) {
        const coach = await section.locator('.coach-toggle').boundingBox();
        const button = await bench.boundingBox();
        assert(Math.abs(coach.y - button.y) <= 1 && coach.x + coach.width <= button.x,
          width + 'px Bench should sit beside Coach decides');
      }
      // Opening the forward bench moves the pairs down. The goalies and
      // their actions should stay in place on the two-column board.
      const stable = width >= 1000 && !expanded ? toolbar + ', .even-board .goalies button' : toolbar;
      await fixed(stable, async () => {
        await edge(bench, true);
        await tray.waitFor();
      });
      if (width >= 1000) {
        const button = await bench.boundingBox();
        const first = await tray.boundingBox();
        const gap = first.y - button.y - button.height;
        assert(gap >= 0 && gap <= 16, width + 'px bench opened away from its button');
      }
      await checkLinePortraits(page, width);
      await cycle('.chips-switch button', toolbar + ', .line-bench[open] .chip, .line-bench[open] .chip-meta strong');
      await page.locator('.chips-switch button').first().click();
      await fixed(stable, async () => {
        await bench.click();
        await tray.waitFor({ state: 'hidden' });
      });
    }
    const lock = page.locator('.slots-forwards button.lock').first();
    for (const pressed of [true, false]) {
      await fixed(toolbar + ', ' + cards, async () => {
        await lock.click();
        await page.waitForSelector('.slots-forwards button.lock[data-lock-unit="0"][data-lock-slot="0"][aria-pressed="' + pressed + '"]');
      });
    }
  }
  // Names and bios may wrap. A different salary or tier must not shift the columns.
  let columns, profile, checkedLog = false;
  const tabPositions = new Map();
  const forwards = page.locator('.slots-forwards .chip');
  const starter = () => page.locator('.even-board .goalie-chip[aria-pressed="true"]').getAttribute('data-goalie');
  const originalStarter = await starter();
  const activate = control => width < 1000 ? control.tap() : control.click();
  const players = [
    forwards.nth(1), forwards.nth(2), forwards.nth(5),
    page.locator('.slots-defence .chip').first(),
    page.locator('.even-board .goalie-chip:not(.rotate)').first(),
    forwards.first(),
  ];
  for (const player of players) {
    const ovr = await player.locator('.chip-meta strong').innerText();
    await activate(player.locator('.chip-name'));
    assert.equal(parseInt(await page.locator('.pl-metrics .big-ovr strong').innerText(), 10), Number(ovr));
    const values = await positions(page, '.pl-metrics strong');
    assert.equal(values.length, 4);
    const tracks = values.map(([x, y, w, h]) => [x, y - values[0][1], w, h]);
    columns ??= tracks;
    assert.deepEqual(tracks, columns, width + 'px profile columns moved between players');
    // A long surname or the optional Awards tab must not push down the OVR,
    // Trade button or season stats. Check their absolute positions as well.
    const anchors = await positions(page, '.pl-metrics, .pl-profile .profile-nav, .pl-profile .trade-man, .pl-strip');
    assert.equal(anchors.length, 4);
    // Goalies have fewer stats. Compare the start of the strip, allowing its height to vary.
    const alignment = [...anchors.slice(0, 3), anchors[3].slice(0, 3)];
    profile ??= alignment;
    assert.deepEqual(alignment, profile, width + 'px profile moved between players');
    const views = '.pl-profile .profile-nav button';
    const buttons = await positions(page, views);
    const names = await page.locator(views).allTextContents();
    for (const [i, name] of names.entries()) {
      if (!tabPositions.has(name)) tabPositions.set(name, buttons[i]);
      assert.deepEqual(buttons[i], tabPositions.get(name), width + 'px ' + name + ' moved between players');
    }
    const rows = new Set(buttons.map(rect => rect[1]));
    assert.equal(rows.size, width >= 720 ? 1 : width >= 380 ? 2 : 3, width + 'px profile tab rows');
    const clippedViews = await page.locator(views).evaluateAll(buttons =>
      buttons.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
    assert.deepEqual(clippedViews, [], width + 'px clipped profile tabs');
    const address = page.url();
    assert(await page.locator(views + '[data-view="Overview"][aria-pressed=true]').count());
    const links = await positions(page, '.pl-facts a');
    assert(links.length && links.every(([, , w, h]) => w >= 44 && h >= 44), width + 'px small Team links');
    if (player === players[0]) {
      const origin = await page.locator('.page-player .back a').getAttribute('href');
      for (const selector of ['.pl-mate .plink', '.pl-facts .clink']) {
        const link = page.locator(selector).first();
        const old = await link.elementHandle();
        const destination = await link.getAttribute('href');
        const edge = { position: { x: 6, y: 5 } };
        if (width < 1000) await link.tap(edge);
        else await link.click(edge);
        await page.waitForURL(url => url.hash === destination);
        await old.waitForElementState('hidden');
        await page.goBack();
        await page.locator(views + '[data-view="Overview"][aria-pressed=true]').waitFor();
        // The restored page slides in. Measure the next press from its resting position.
        await page.locator('.page-player').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
        assert.equal(page.url(), address);
        assert.equal(await page.locator('.page-player .back a').getAttribute('href'), origin);
      }
    }
    if (!checkedLog && await page.locator('.player-log th[data-key=p]').count()) {
      const back = await page.locator('.page-player .back a').getAttribute('href');
      const log = '.player-log';
      const tabs = '.pl-metrics strong, ' + views;
      await fixed(tabs, () => activate(page.locator(views + '[data-view="Game log"]')));
      assert.equal(page.url(), address + '/game-log');
      const points = page.locator(log + ' th[data-key=p]');
      assert(await points.evaluate(th => th.getBoundingClientRect().right <= th.closest('.table-wrap').getBoundingClientRect().right + 1),
        width + 'px points cut off in the game log');
      // Back from Team can leave the header behind the bottom bar. Scroll
      // vertically so Playwright won't centre the table sideways before touch.
      await points.evaluate(th => window.scrollBy(0, th.getBoundingClientRect().top - innerHeight / 2));
      assert.equal(await points.evaluate(th => th.closest('.table-wrap').scrollLeft), 0);
      for (const direction of ['descending', 'ascending']) {
        await fixed(log + ' thead button', () => activate(points.locator('button')));
        assert.equal(await points.getAttribute('aria-sort'), direction);
      }
      const pinned = await page.locator(log).evaluate(table => {
        const date = table.querySelector('td');
        const left = date.getBoundingClientRect().left;
        const wrap = table.closest('.table-wrap');
        wrap.scrollLeft = wrap.scrollWidth;
        const delta = date.getBoundingClientRect().left - left;
        wrap.scrollLeft = 0;
        return Math.abs(delta) <= 1;
      });
      assert(pinned, width + 'px game log lost date while scrolling');
      await activate(page.locator(log + ' a.res').first());
      await page.locator('.box-head').waitFor();
      await page.goBack();
      await page.locator(views + '[data-view="Game log"][aria-pressed=true]').waitFor();
      assert.equal(await page.locator('.page-player .back a').getAttribute('href'), back);
      await activate(page.locator(views + '[data-view="Overview"]'));
      assert.equal(page.url(), address);
      checkedLog = true;
    }
    if (player !== players.at(-1)) {
      await page.locator('.page-player .back a').click();
      await page.locator('.even-board .slots-forwards').waitFor();
      assert.equal(await starter(), originalStarter, 'Inspecting a player changed the starter');
    }
  }
  assert(checkedLog, 'Expected at least one skater with games played');
  const profileButtons = '.pl-profile .profile-nav button';
  const profileControls = '.pl-metrics strong, ' + profileButtons;
  await cycle(profileButtons + '[data-view]', profileControls);
  // Trade navigates away. Check the selected player and measure every
  // control again on return, once the profile is back on screen.
  const profileUrl = page.url();
  const playerId = decodeURIComponent(new URL(profileUrl).hash.split('/')[2]);
  await fixed(profileControls, async () => {
    await activate(page.locator(profileButtons + '[data-act=trade]'));
    await page.locator('.tr-tabs').waitFor();
    assert.equal(await page.locator('.tr-box.mine .tr-asset').getAttribute('data-key'), 'p:' + playerId);
    await page.goBack();
    await page.locator(profileButtons + '[aria-pressed=true]').waitFor();
    assert.equal(page.url(), profileUrl);
    await page.locator('.page-player').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  });
  await visit('lines', '.even-board .slots-forwards');
  assert.equal(await details.getAttribute('aria-pressed'), 'true');
  // Selecting from the card still works after inspecting a goalie by name.
  // Restore the original selection before advancing the disposable season.
  const goalies = page.locator('.even-board .goalie-chip');
  const selectedGoalie = goalies.and(page.locator('[aria-pressed="true"]'));
  const nextGoalie = goalies.and(page.locator(':not(.rotate)[aria-pressed="false"]')).first();
  const nextId = await nextGoalie.getAttribute('data-goalie');
  assert(nextId && nextId !== originalStarter);
  // On phones the header scrolls with the document. Elsewhere it sticks to the viewport.
  const advancePosition = () => page.locator('.advance summary').evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return [x, y + (matchMedia('(max-width: 700px)').matches ? scrollY : 0), width, height];
  });
  const pinned = await advancePosition();
  const goalieControls = '.even-board .goalies :is(.chip-name,.line-readout,.goalie-scratch,.rotate)';
  for (const expanded of [false, true]) {
    await fixed(toolbar, () => activate(details));
    assert.equal(await details.getAttribute('aria-pressed'), String(expanded));
    for (const id of [nextId, originalStarter]) {
      const card = goalies.and(page.locator('[data-goalie="' + id + '"]'));
      await fixed([toolbar, cards, goalieControls].join(', '), async () => {
        await activate(card.locator(id ? '.chip-meta' : '.chip-name'));
        await selectedGoalie.and(card).waitFor();
        assert.equal(await starter(), id);
        assert.deepEqual(await advancePosition(), pinned, 'Advance moved while choosing a goalie');
      });
    }
  }
  // Advance from the goalie group. Losing the status row during redraw can
  // change the scroll limit and move the cards under a pinned header.
  await fixed(header + ', ' + toolbar, async () => {
    const previous = await details.elementHandle();
    await page.locator('.advance summary').click();
    await page.locator('.advance button[data-stop="week"]').click();
    await previous.waitForElementState('hidden');
    await page.locator('.even-board .slots-forwards').waitFor();
    assert.equal(await details.getAttribute('aria-pressed'), 'true');
  });

  await checkPlayoffRace(page, width);
  await checkRecords(page, width);
  await checkPayroll(page, width);
  for (const [route, label] of [['schedule', 'Calendar'], ['standings', 'Standings'], ['stats', 'Stats']]) {
    await page.goto(game + '#/' + route);
    const links = 'nav[aria-label="' + label + ' views"] a';
    await page.locator(links + '[aria-current="page"]').waitFor();
    const targets = await page.locator(links).evaluateAll(items => items.map(a => a.getAttribute('href')));
    assert(targets.length > 1, 'Missing views for ' + label);
    if (route === 'schedule') {
      const phone = width <= 700;
      const games = page.locator(phone ? '.cal-list button.row' : '.cal-grid .cell:has(.game) button.cover');
      const other = phone ? games.nth(1) : page.locator('.cal-grid .cell:not(:has(.game)) button.cover').first();
      const controls = links + ', .month-nav a, .cal-match .btn, .kd-panel, ' +
        (phone ? '.cal-list button.row' : '.cal-grid button.cover');
      if (phone) {
        const month = controls + ', .cal-grid .cell, .cal-pick input';
        const cells = await positions(page, '.cal-grid .cell');
        assert.equal(cells.filter(rect => rect[1] === cells[0][1]).length, 7);
        const off = page.locator('.cal-grid .cell:not(.out):not(:has(.game)) button.cover').first();
        const date = await games.first().getAttribute('data-pick');
        const gameDay = page.locator('.cal-grid button[data-pick="' + date + '"]');
        const field = page.locator('.cal-pick input');
        await field.fill(date);
        await fixed(month, () => off.tap());
        assert.equal(await off.getAttribute('aria-pressed'), 'true');
        assert(await page.locator('.cal-match .muted-head').isVisible());
        const sim = page.locator('.cal-match .sim-to button');
        assert(await sim.evaluate(button => {
          const r = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }), 'Calendar confirmation obscured at ' + width);
        await fixed(month, () => sim.press('Escape'));
        assert(await off.evaluate(el => document.activeElement === el));
        assert.equal(await field.inputValue(), date);
        await fixed(month, () => gameDay.tap({ position: { x: 8, y: 32 } }));
        assert.equal(await games.first().getAttribute('aria-pressed'), 'true');
        await fixed(month, () => games.first().tap());
        assert.equal(await gameDay.getAttribute('aria-pressed'), 'false');
        assert.equal(await sim.count(), 0);
      }
      await fixed(controls, () => games.first().click());
      const confirm = phone ? '.cal-list .sim-to button' : '.cal-side .sim-to button';
      assert(await page.locator(confirm).isVisible());
      await fixed(phone ? controls : controls + ', ' + confirm, () => other.click());
      assert.equal(await other.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator(confirm).count(), 1);
      await fixed(controls, () => other.click());
      assert.equal(await page.locator(confirm).count(), 0);
    }
    if (route === 'standings') {
      const more = '.league-views button.mini';
      await cycle(more, links + ', ' + more);
      await cycle(more, links + ', ' + more);
      const table = '.standings table.data';
      const points = page.locator(table + ' th[data-key=pts]');
      for (const direction of ['descending', 'ascending']) {
        await fixed(table + ' th:not(.extra-stat)', () => points.locator('button').click());
        assert.equal(await points.getAttribute('aria-sort'), direction);
      }
      await page.locator(more).click();
      const wins = page.locator(table + ' th[data-key=rw]');
      await wins.locator('button').click();
      await page.locator(table + ' tr.mine a.clink').click();
      await page.locator('.page-club').waitFor();
      await page.goBack();
      await wins.waitFor();
      assert.equal(await wins.getAttribute('aria-sort'), 'descending');
      assert.equal(await page.locator(more).getAttribute('aria-pressed'), 'true');
      await page.locator(more).click();
    }
    for (const href of targets.slice(1).concat(targets[0])) {
      const target = links + '[href="' + href + '"]';
      await fixed(links, async () => {
        await page.locator(target).click();
        await page.locator(target + '[aria-current="page"]').waitFor();
      });
      if (route === 'standings') {
        const visible = await page.locator('.standings th[data-key=pts]').evaluateAll(headers =>
          headers.length > 0 && headers.every(th =>
            th.getBoundingClientRect().right <= th.closest('.table-wrap').getBoundingClientRect().right + 1));
        assert(visible, width + 'px points clipped on ' + href);
      }
    }
  }

  await page.goto(game + '#/trades/ANA');
  const tabs = '.tr-tabs [data-tab]';
  await page.locator(tabs).first().waitFor();
  // The first crest, a long city name and the GM link must not move the picker.
  const chooser = '.tr-box.theirs .tr-team-choice select';
  const arrows = '.tr-box.theirs .tr-step';
  const dealHeader = tabs + ', .tr-side-head, ' + arrows + ', ' + chooser;
  const picker = page.locator(chooser);
  for (const team of ['', 'PHI', 'ANA']) {
    await fixed(dealHeader, async () => {
      await picker.focus();
      await picker.selectOption(team);
      await page.locator(team ? '.theirs .tr-cap[data-team="' + team + '"]' : '.theirs .tr-add')
        .waitFor({ state: team ? 'visible' : 'detached' });
      assert(await picker.evaluate(e => document.activeElement === e), 'Lost team selection focus');
    });
  }
  assert((await positions(page, arrows)).every(([, , w, h]) => w >= 44 && h >= 44));
  for (const action of ['team-next', 'team-prev']) {
    await fixed(dealHeader + ', .tr-side-head .tr-add', async () => {
      const button = page.locator(arrows + '[data-act="' + action + '"]');
      const old = await button.elementHandle();
      await button.click();
      await old.waitForElementState('hidden');
      assert(await button.evaluate(e => document.activeElement === e), 'Lost team arrow focus');
    });
  }
  assert.equal(await picker.inputValue(), 'ANA');
  if (width <= 560) {
    const actions = await positions(page, '.tr-deal .tr-buttons button');
    assert(actions.length >= 3 && actions.every(([, y, w, h]) => y === actions[0][1] && w >= 44 && h >= 44),
      width + 'px builder actions shifted or too small');
  }
  const needs = '.tr-caps summary';
  const tradeControls = tabs + ', ' + needs + ', .tr-caps [data-act=retention], .tr-caps .tr-balance';
  for (const open of [true, false]) {
    await fixed(tradeControls, async () => {
      await page.locator(needs).click();
      assert.equal(await page.locator('.tr-caps .tr-columns').isVisible(), open);
    });
  }
  for (const tab of await page.locator(tabs).all()) {
    const id = await tab.getAttribute('data-tab');
    await fixed(tabs, async () => {
      await tab.click();
      await page.locator('.tr-tabs [data-tab="' + id + '"][aria-current="page"]').waitFor();
    });
    if (id === 'blocks') {
      const block = page.locator('.tr-others');
      const selector = '.tr-others .tr-scroll';
      const metric = block.locator('[data-metric=ovr]');
      const order = block.locator('[aria-label="Sort other blocks"]');
      await fixed(tabs + ', .tr-block-tools > *', async () => {
        if (await metric.isVisible()) await metric.click();
        else await order.selectOption('ovr');
        assert.equal(await order.inputValue(), 'ovr');
      });
      const rails = await positions(page, selector + ' .tr-vbar');
      assert(rails.length > 1 && rails.every(([x,,w]) => x === rails[0][0] && w === rails[0][2] && w > 0),
        width + 'px trade value bars out of alignment');
      assert(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1),
        width + 'px trade block overflow');
    }
    if (id === 'find') {
      const clipped = await page.locator('.tr-find-team select').evaluate(select => {
        const style = getComputedStyle(select);
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
        // Account for the native selector arrow in Chromium.
        const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20;
        return [...select.options].map(o => o.text).filter(name => ctx.measureText(name).width > room);
      });
      assert.deepEqual(clipped, [], width + 'px truncated Find team labels');
      const first = page.locator('.tr-find li.tr-add-row:not(.locked)').first();
      const watch = tabs + ', .tr-find-team, .tr-find [data-act=find], .tr-find input[type=search], .tr-find li.tr-add-row';
      await fixed(watch, () => first.locator('.tr-portrait').click());
      assert(await first.locator('input').isChecked());
      await fixed(watch, () => page.locator('.tr-find .tr-package button').click());
      assert(!await first.locator('input').isChecked());
    }
  }
}

// Team-Colours p. 3 fits six skater rows. Cover two and three goalies
// and Detroit’s longer names, which wrap on smaller screens.
async function checkLaptopLineup(page, team) {
  await page.goto(game);
  await page.locator('.pick:has(input[value="' + team + '"])').click();
  await page.locator('#seed').fill('5');
  await page.locator('#start').click();
  await page.locator('.home-grid').first().waitFor();
  await page.locator('.mast a[href="#/lines"]').click();
  await page.locator('.even-board .slots-forwards').waitFor();
  const goalies = page.locator('.even-board .goalie-chip:not(.rotate)');
  assert.equal(await goalies.count(), team === 'MTL' ? 2 : 3);
  for (const [width, height] of [[1000, 720], [1151, 720], [1280, 720], [1366, 768], [1440, 800]]) {
    await page.setViewportSize({ width, height });
    const rows = await positions(page, '.even-board .slot-body, .even-board .goalie-chip');
    assert.equal(rows.length, 18 + await goalies.count() + 1);
    await checkLinePortraits(page, width);
    assert(rows.every(([, y, , h]) => y + h <= height && h >= 44),
      team + ' ' + width + 'px lineup below the fold or short target');
    for (const group of ['forwards', 'defence']) {
      const section = '.even-board [data-group="' + group + '"]';
      const headings = group === 'forwards' ? '.unit:first-child .slot-pos' : '.unit-label';
      const labels = await positions(page, section + ' ' + headings);
      const controls = await positions(page, section + ' .coach-toggle, ' + section + ' summary');
      assert.equal(labels.length, 3);
      assert.equal(controls.length, 2);
      for (const [x, y, w, h] of labels) {
        assert(controls.every(([left, top, size, height]) =>
          y >= top && y + h <= top + height && (x + w <= left || x >= left + size)),
        width + 'px ' + group + ' label outside its row or overlapping a control');
      }
    }
  }
  if (team === 'VAN') await checkTradePackages(page);
  if (team === 'DET') {
    await checkShortProfiles(page);
    await checkTeamRoster(page);
    await checkLeagueStats(page);
    await checkLaptopCalendarAndStandings(page);
  }
}

// Performance p. 2. Compare the same controls before and after using the
// full-page picker. A roster warning must not displace the proposal row.
async function checkTradePackages(page) {
  await page.goto(game + '#/trades/TOR');
  await page.locator('.theirs .tr-cap[data-team=TOR]').waitFor();
  const sizes = [[320, 640], [390, 844], [560, 900], [561, 844], [650, 880], [768, 1024],
    [921, 720], [1024, 720], [1280, 720], [1440, 840]];
  const anchors = new Map();
  async function check(stage) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const key = stage + ' at ' + width + 'px';
      const [mine, theirs] = await positions(page, '.tr-deal .tr-box');
      const sideBySide = width >= 561;
      assert(sideBySide ? mine[1] === theirs[1] && mine[0] + mine[2] <= theirs[0]
        : mine[1] + mine[3] <= theirs[1], key + ' team panels overlap or stack incorrectly');
      const meters = await positions(page, '.tr-box .tr-meter');
      assert.equal(meters.length, 2);
      if (sideBySide) assert.equal(meters[0][1], meters[1][1], key + ' misaligned cap bars');
      const controls = await positions(page, '.tr-box .tr-add, .tr-buttons button');
      assert(controls.length >= 5 && controls.every(([, , w, h]) => w >= 44 && h >= 44), key);
      if (stage === 'empty') anchors.set(width, [...meters, ...controls]);
      if (sideBySide || stage !== 'mixed') {
        assert.deepEqual([...meters, ...controls], anchors.get(width), key + ' shifted controls');
        const bottom = height - await page.locator('.bbar').evaluate(el => el.offsetHeight);
        if (width >= 390) assert(controls.every(([, y, , h]) => y + h <= bottom), key + ' actions below navigation');
      }
    }
  }
  async function add(side, name) {
    await page.locator('.tr-box.' + side + ' .tr-add').click();
    await page.locator('li.tr-add-row').filter({ hasText: name }).locator('input').check();
    await page.locator('.tr-add-done').click();
    await page.locator('.tr-box.' + side + ' .tr-asset').first().waitFor();
  }
  await check('empty');
  // Colorado starts above the cap here. The overage belongs next to
  // the payroll and should not offset one meter or the buttons.
  const team = page.locator('.tr-box.theirs .tr-team-choice select');
  await team.selectOption('COL');
  await page.locator('.theirs .tr-cap[data-team=COL]').waitFor();
  await check('overage');
  await team.selectOption('TOR');
  await page.locator('.theirs .tr-cap[data-team=TOR]').waitFor();
  await add('mine', 'Tom Willander');
  await add('theirs', 'Aatu Räty');
  await check('players');
  await add('theirs', '2029 3rd (TOR)');
  assert.equal(await page.locator('.tr-box.theirs .tr-asset').count(), 2);
  await check('mixed');
  await checkTradeLists(page);
  await checkTradeOffers(page);
}

// Player position, contract and points can all have different lengths.
// The columns should line up even when the table becomes a two-line card.
async function checkTradeLists(page) {
  const widths = [320, 390, 701, 768, 977, 980, 1024, 1169, 1440];
  for (const [route, list] of [['blocks', '.tr-others'], ['find', '.tr-find'], ['add/block', '.tr-addpage']]) {
    await page.goto(game + '#/trades/' + route);
    await page.locator(list).waitFor();
    const block = route === 'blocks';
    const stats = block ? '.tr-market-stats' : '.tr-add-meta';
    for (const width of widths) {
      const key = route + ' at ' + width + 'px';
      await page.setViewportSize({ width, height: width < 701 ? 844 : 720 });
      const ratings = await positions(page, list + ' ' + stats + (block ? ' strong' : ' .tr-col-ovr'));
      const points = await positions(page, list + ' ' + stats + (block ? ' .tr-market-points > :last-child' : ' .tr-col-p'));
      assert(ratings.length > 1 && ratings.length === points.length, key + ' player stats missing');
      for (const column of [ratings, points]) {
        const centers = column.map(([x,,w]) => x + w / 2);
        assert(Math.max(...centers) - Math.min(...centers) <= 1, key + ' player stats misaligned');
      }
      const overflow = await page.locator(list + ' :is(.tr-market-table,.tr-add-scroll)').evaluateAll(
        tables => tables.some(el => el.scrollWidth > el.clientWidth + 1));
      assert(!overflow, key + ' list overflow');
      if (width < 980) continue;
      if (block) {
        assert(await page.locator(list + ' [data-metric=ovr]').isVisible(), key + ' no column headings');
      } else if (route === 'find') {
        const tools = await positions(page, '.tr-find-team select, .tr-find [data-act=find], .tr-find input[type=search]');
        assert.equal(tools.length, 3);
        assert(tools.every(([, y,, h]) => y === tools[0][1] && h >= 44), key + ' Find controls wrapped');
      }
    }
  }
}

// Reuse the three weeks of results. Cover four, five and six calendar rows
// and verify that a played game still opens its box instead of the day.
async function checkLaptopCalendarAndStandings(page) {
  const sizes = [[901, 720], [1024, 720], [1280, 720], [1366, 768], [1440, 840]];
  const fits = (rect, height) => rect[1] + rect[3] <= height;
  for (const [month, weeks] of [['2027-02', 4], ['2026-11', 6], ['2026-10', 5]]) {
    await page.goto(game + '#/schedule/' + month);
    await page.locator('.cal-grid [data-date="' + month + '-15"]').waitFor();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const [grid, match] = await positions(page, '.cal-grid, .cal-match');
      const cells = await positions(page, '.cal-grid .cell');
      const key = width + 'px ' + month;
      assert.equal(cells.length, weeks * 7);
      assert.equal(new Set(cells.map(rect => rect[1])).size, weeks);
      assert(Math.abs(grid[1] - match[1]) <= 1, key + ' matchup misaligned');
      assert(fits(grid, height) && fits(match, height), key + ' last week or matchup below screen');
    }
  }
  const played = page.locator('.cal-grid a.game');
  await played.first().waitFor();
  assert((await positions(page, '.cal-grid a.game')).every(rect => rect[3] >= 44));
  await played.first().locator('.logo').click();
  await page.locator('.box-head').waitFor();
  await page.goto(game + '#/standings');
  await page.locator('.standings tr.mine').waitFor();
  const more = page.locator('.league-views button.mini');
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const rows = async () => (await positions(page, '.standings tbody tr')).map(([, y, , h]) => [y, h]);
    const teams = await rows();
    assert.equal(teams.length, 8);
    assert(teams.every(([y, h]) => y + h <= height), width + 'px division below screen');
    for (const expanded of ['true', 'false']) {
      await more.click();
      assert.equal(await more.getAttribute('aria-pressed'), expanded);
      assert.deepEqual(await rows(), teams, width + 'px More stats moved team rows');
    }
  }
}

// Compare real returns with different numbers of players and picks.
// The pager and Load stay visible even when the assets need to scroll.
async function checkTradeOffers(page) {
  await playThreeWeeks(page);
  await page.goto(game + '#/trades/find');
  for (const name of ['Tom Willander', '2027 1st (VAN)']) {
    await page.locator('.tr-find li.tr-add-row').filter({ hasText: name }).locator('input').check();
  }
  await page.locator('[data-act=find]').click();
  const slides = page.locator('.tr-found > li');
  await slides.first().waitFor();
  const counts = await slides.evaluateAll(items => items.map(item => item.querySelectorAll('.tc-lines li').length));
  assert(new Set(counts).size > 1, 'Expected different package sizes');
  for (const [width, height] of [[1440, 840], [1024, 720], [568, 320], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const loads = await positions(page, '.tr-found [data-act=load]');
    assert.equal(loads.length, counts.length);
    assert(loads.every(([, y, , h]) => y === loads[0][1] && h >= 44 && y + h <= height),
      width + 'px Load moved or was cut off');
    const aligned = await slides.evaluateAll(items => items.every(item => {
      const cols = item.querySelector('.tc-cols');
      const [a, b] = cols.children;
      return cols.scrollWidth <= cols.clientWidth + 1 && cols.clientHeight >= 44 &&
        a.offsetTop === b.offsetTop && a.getBoundingClientRect().right <= b.getBoundingClientRect().left &&
        [a, b].every(side => side.querySelector('.tc-sends').textContent === 'Sends · ' + side.querySelectorAll('li').length);
    }));
    assert(aligned, width + 'px packages overlap, stack or have incorrect counts');
  }
  const onSecond = () => page.waitForFunction(() => {
    const track = document.querySelector('.tr-found');
    return track && track.clientWidth && Math.abs(track.scrollLeft - track.clientWidth) <= 1;
  });
  await page.locator('[data-act=found-next]').click();
  // A second press during a slide animation used to send us back one offer.
  await page.keyboard.press('ArrowRight');
  const index = await page.locator('.tr-found').evaluate(track => track.scrollLeft / track.clientWidth);
  assert(Math.abs(index - 2) < 0.01, 'Rapid advance did not show the third offer');
  await page.keyboard.press('ArrowLeft');
  await onSecond();
  const second = slides.nth(1);
  const team = await second.getAttribute('data-team');
  await second.locator('.tc-lines a').first().click();
  await page.locator('.pl-strip').waitFor();
  await page.goBack();
  await onSecond();
  assert.equal(await second.getAttribute('data-team'), team);
  assert.equal(await page.locator('.tr-found-at').textContent(), '2 / ' + counts.length);
  await page.locator('[data-act=compare]').click();
  const packages = page.locator('.tr-compare > li');
  await packages.first().waitFor();
  assert.equal(await packages.count(), counts.length);
  assert.deepEqual(await packages.evaluateAll(rows =>
    rows.map(row => row.querySelectorAll('.tr-compare-side li').length)), counts);
  const original = packages.nth(1).locator('.tr-pick-team').first();
  const code = await original.textContent();
  await original.click();
  await page.waitForFunction(id => location.hash === '#/club/' + id, code);
  await page.locator('.page-club').waitFor();
  await page.goBack();
  await packages.first().waitFor();
  assert.equal(await packages.count(), counts.length);
  assert.equal(await page.locator('.tr-find input:checked').count(), 2);
  await page.locator('[data-act=compare]').click();
  await onSecond();
  await page.keyboard.press('Escape');
  await page.locator('.tr-sheet').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.tr-find input:checked').count(), 2);
}

async function playThreeWeeks(page) {
  await page.locator('.mast a[href="#/home"]:not(.wordmark)').click();
  for (let week = 0; week < 3; week++) {
    const date = await page.locator('.week-wrap > time').elementHandle();
    await page.locator('.advance summary').click();
    await page.locator('.advance button[data-stop=week]').click();
    await date.waitForElementState('hidden');
    await page.locator('.home-grid').first().waitFor();
  }
}

// Compare the shortest and longest forward names on the same roster after
// playing enough games to fill Last five. Keep every real box score tappable.
async function checkShortProfiles(page) {
  await playThreeWeeks(page);
  await page.locator('.mast a[href="#/lines"]').click();
  const players = page.locator('.even-board .slots-forwards .chip-name[data-go]');
  await players.first().waitFor();
  const names = await players.evaluateAll(items => items.map(el => el.title).sort((a, b) => a.length - b.length));
  const anchors = new Map();
  for (const name of [names[0], names.at(-1)]) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await players.and(page.getByTitle(name, { exact: true })).click();
    await page.locator('.pl-strip').waitFor();
    assert.equal(await page.locator('.pl-name h1').textContent(), name);
    for (const [width, height] of [[320, 640], [390, 844], [720, 900], [981, 720], [1024, 720], [1280, 720], [1440, 720], [1440, 840]]) {
      await page.setViewportSize({ width, height });
      const controls = await positions(page, '.pl-metrics, .pl-profile .profile-nav, .pl-strip');
      const key = width + ' × ' + height;
      if (!anchors.has(key)) anchors.set(key, controls);
      assert.deepEqual(controls, anchors.get(key), key + ' profile shifted with a longer name');
      const [, y, , h] = controls[2];
      const bar = await page.locator('.bbar').evaluate(el => el.offsetHeight);
      assert(y + h <= height - bar, key + ' season totals hidden behind navigation');
      if (width < 981) continue;
      const [panel] = await positions(page, '.pl-overview');
      assert(panel[1] + panel[3] <= height, key + ' overview cut off');
      const links = await positions(page, '.recent-games a.recent-line');
      assert.equal(links.length, 5);
      assert(links.every(([, , , h]) => h >= 44), key + ' short game link');
    }
    await page.locator('.page-player .back a').click();
    await players.first().waitFor();
  }
}

// Use the populated season after checkShortProfiles. Verify both skaters
// and goalies with the desktop frozen columns and the phone's pinned names.
async function checkTeamRoster(page) {
  for (const route of ['roster', 'club/MTL/roster']) {
    await page.goto(game + '#/' + route);
    const tables = page.locator('.roster-tables .table-wrap');
    await tables.last().locator('a.plink').first().waitFor();
    assert.equal(await tables.count(), 2);
    for (const [width, height] of [[320, 568], [390, 844], [900, 720], [901, 720], [1440, 840]]) {
      await page.setViewportSize({ width, height });
      const targets = await positions(page, '.roster-tables :is(button.sort,a.plink)');
      assert(targets.every(([, , w, h]) => w >= 44 && h >= 44), width + 'px short roster target');
      assert(await tables.evaluateAll(wraps => wraps.every(wrap =>
        [...wrap.querySelectorAll('a.plink,td.stick')].every(el => el.scrollWidth <= el.clientWidth + 1))),
      width + 'px clipped name or rating');
      if (route === 'roster' && width === 320) {
        const [, y, , h] = (await positions(page, '.roster-tables a.plink'))[0];
        assert(y + h <= height - await page.locator('.bbar').evaluate(bar => bar.offsetHeight),
          'First player covered by mobile navigation');
      }
      for (const wrap of await tables.all()) {
        await wrap.evaluate(el => { el.scrollLeft = el.scrollWidth; });
        assert(await wrap.evaluate(el => {
          const link = el.querySelector('a.plink').getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return link.left >= box.left - 1 && link.right <= box.right + 1;
        }), width + 'px player lost after scrolling to the last stat');
        await wrap.evaluate(el => { el.scrollLeft = 0; });
      }
      const sort = tables.first().locator('[data-key=ovr] button');
      for (const direction of ['descending', 'ascending']) {
        await layoutCheck(page, width)('.roster-tables thead button', async () => {
          await sort.click();
          await tables.first().locator('[data-key=ovr][aria-sort=' + direction + ']').waitFor();
        });
      }
      if (route === 'roster' && (width === 320 || width === 901)) {
        const headers = tables.first().locator('button.sort');
        await headers.first().focus();
        const count = await headers.count();
        for (const step of [1, -1]) {
          for (let i = step === 1 ? 1 : count - 2; i >= 0 && i < count; i += step) {
            await page.keyboard.press(step === 1 ? 'Tab' : 'Shift+Tab');
            assert(await headers.nth(i).evaluate(button => {
              const { left, top, width, height } = button.getBoundingClientRect();
              return document.activeElement === button &&
                button.contains(document.elementFromPoint(left + width / 2, top + height / 2));
            }), width + 'px roster header ' + i + ' lost keyboard focus or hidden');
          }
        }
      }
    }
    // A reserve may not have played. Check his identity and OVR too,
    // then compare the season strip for a skater with games recorded.
    const rows = tables.first().locator('tbody tr:not(.group)');
    const gp = await tables.first().locator('th[data-key=gp]').evaluate(th => th.cellIndex);
    const links = await rows.evaluateAll((items, gp) => items.map(row => ({
      href: row.querySelector('a.plink').getAttribute('href'),
      name: row.querySelector('a.plink').textContent,
      ovr: row.querySelector('td.strong.stick').textContent.replace(/\D/g, ''),
      games: Number(row.cells[gp].textContent),
    })), gp);
    const played = links.find(link => link.games > 0 && link !== links[0]);
    assert(played);
    for (const { href, name, ovr, games } of [links[0], played]) {
      const player = tables.first().locator('a.plink[href="' + href + '"]');
      await player.click();
      await page.locator('.pl-name h1').waitFor();
      assert.equal(await page.locator('.pl-name h1').textContent(), name);
      assert.equal((await page.locator('.pl-metrics .big-ovr strong').textContent()).replace(/\D/g, ''), ovr);
      if (games) assert.equal(await page.locator('.pl-strip > div:nth-child(2) b').textContent(), String(games));
      await page.locator('.page-player .back a').click();
      await player.waitFor();
      assert.equal(new URL(page.url()).hash, '#/' + route);
    }
  }
}

// Stats replaces the entire table on each worker reply. Changing the rate
// qualification and the leading players must leave the headers in place.
async function checkLeagueStats(page) {
  await page.goto(game + '#/stats');
  const wrap = page.locator('.stats-out .table-wrap');
  const toggle = page.locator('.st-compact');
  const compact = async on => {
    if (await toggle.getAttribute('aria-pressed') !== String(on)) await toggle.click();
  };
  const shared = '.page-stats .league-views a, .st-compact, #st-phase, #st-club, #st-min, #st-rookies';
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 720], [1440, 840]]) {
    await page.setViewportSize({ width, height });
    const stable = layoutCheck(page, width);
    for (const [view, primary, rate] of [['skaters', 'p', 'toiPerGame'], ['goalies', 'w', 'savePct']]) {
      await page.locator('.st-' + view + ' table').waitFor();
      await compact(true);
      const key = view + ' at ' + width + 'px';
      assert(await wrap.evaluate(el => el.scrollWidth <= el.clientWidth + 1), key + ' key stats overflow');
      for (const short of [true, false]) {
        await compact(short);
        const targets = await positions(page, '.stats-out :is(.plink,.clink,.sort)');
        assert(targets.length && targets.filter(([, , w]) => w).every(([, , w, h]) => h >= 44 && w >= (short ? 24 : 44)),
          key + ' short player, team or sort target');
        assert.deepEqual(await wrap.locator('th,td,.sort,.plink,.clink').evaluateAll(nodes => nodes
          .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)), [], key + ' clipped data');
      }
      for (const sort of [rate, rate, primary]) {
        const button = wrap.locator('th[data-key=' + sort + '] button');
        await button.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center' }));
        await stable('.stats-out th button', async () => {
          const previous = await wrap.elementHandle();
          await button.click();
          await previous.waitForElementState('hidden');
          await wrap.locator('th[data-key=' + sort + '][aria-sort] button:focus').waitFor();
        });
        assert.equal(Boolean(await page.locator('#st-min-note').textContent()), sort === rate);
        if (sort === rate) {
          await compact(true);
          if (width === 320 && view === 'skaters') {
            await wrap.locator('.plink').first().click();
            await page.locator('.page-player .back a').click();
            await wrap.locator('th[data-key=' + rate + '][aria-sort]').waitFor();
            await positions(page, '.stats-out');
            assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
          }
          assert(await button.evaluate(el => el.getBoundingClientRect().right <=
            el.closest('.table-wrap').getBoundingClientRect().right + 1), key + ' lost sorted column');
          await compact(false);
        }
      }
      await compact(true);
      if (width === 320 && view === 'skaters') {
        for (const [id, rank] of [['next', '51'], ['prev', '1']]) {
          await page.locator('#st-' + id).click();
          await page.locator('.stats-out:focus').waitFor();
          assert.equal(await wrap.locator('.rank').first().textContent(), rank);
          assert(await wrap.locator('.plink').first().evaluate(el => {
            const box = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
          }), key + ' first row hidden after paging');
        }
      }
      const next = view === 'skaters' ? 'goalies' : 'skaters';
      await stable(shared, async () => {
        await page.locator('.page-stats a[href="#/stats/' + next + '"]').click();
        await page.locator('.st-' + next + ' table').waitFor();
      });
    }
  }
}

// Open Menu through both navigation bars. All destinations should be in
// reach without scrolling on a small portrait phone and a wide landscape one.
async function checkProfileReturn(page, width) {
  const phone = width < 1000;
  const activate = target => phone ? target.tap() : target.click();
  const nav = page.locator(phone ? '.bbar' : '.mast');
  await page.goto(game);
  await page.locator('.pick:has(input[value="VAN"])').click();
  await page.locator('#seed').fill('7');
  await page.locator('#start').click();

  const teams = page.locator('.next-game .matchup-marks a.fixture');
  await teams.first().waitFor();
  const day = await teams.first().getAttribute('href');
  assert.match(day, /^#\/schedule\/\d{4}-\d\d-\d\d$/);
  assert.equal(await teams.nth(1).getAttribute('href'), day);
  const expected = await teams.locator('strong').allTextContents();
  await activate(teams.nth(1));
  await page.locator('.page-schedule h2.day').waitFor();
  assert.equal(new URL(page.url()).hash, day);
  const matchup = page.locator('.scores .scoreboard').first();
  assert.deepEqual(await matchup.locator('.sb-club').evaluateAll(links => links.map(a => a.hash)),
    expected.map(id => '#/club/' + id));

  const lines = nav.locator('a[href="#/lines"]');
  await activate(lines);
  const benches = page.locator('.even-board details.line-bench');
  await benches.first().locator('summary').waitFor();
  const centre = page.locator('.even-board .slots-forwards .slot-body .chip').nth(1);
  await centre.press('Enter');
  const picked = page.locator('.even-board .slots-forwards .chip.picked');
  await picked.waitFor();
  const ticker = page.locator('.ticker-toggle');
  await ticker.press('Enter');
  await page.locator('#ticker-panel:focus').waitFor();
  await page.keyboard.press('Escape');
  assert(await ticker.evaluate(button => button === document.activeElement));
  assert.equal(await ticker.getAttribute('aria-expanded'), 'false');
  assert.equal(await picked.count(), 1);
  await page.locator('.advance summary').press('Enter');
  await page.locator('.advance[open] button[data-stop=day]').press('Escape');
  assert.equal(await page.locator('.advance[open]').count(), 0);
  assert.equal(await picked.count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await picked.count(), 0);

  for (const group of ['forwards', 'defence']) {
    await activate(page.locator('.even-board section[data-group="' + group + '"] .line-bench summary'));
  }
  const open = page.locator('.even-board details.line-bench[open]');
  assert.equal(await open.count(), 2);
  await activate(open.locator('.chip-name[data-go]').first());
  await page.locator('.pl-banner').waitFor();
  if (phone) await page.goBack();
  else await activate(page.locator('.page-player .back a'));
  await benches.first().locator('summary').waitFor();
  assert.equal(await open.count(), 2, 'Lineup lost the open benches on return from a profile');
  assert.equal(await page.locator('.even-board .chip.picked, .even-board .tray-scratch').count(), 0);
  await activate(nav.locator('a[href="#/home"]:not(.wordmark)').first());
  await teams.first().waitFor();
  await activate(lines);
  await benches.first().locator('summary').waitFor();
  assert.equal(await open.count(), 0, 'A new Lineup visit inherited an old bench');
}

async function checkKeyboard(page) {
  await page.goto(game);
  await page.locator('.pick:has(input[value="VAN"])').click();
  await page.locator('#seed').fill('7');
  await page.locator('#start').click();
  const rows = page.locator('a.r-div:visible');
  await rows.first().waitFor();
  await rows.first().focus();
  for (let i = 1; i < await rows.count(); ++i) {
    await page.keyboard.press('Tab');
    assert(await rows.nth(i).evaluate(row => {
      const r = row.getBoundingClientRect();
      return row === document.activeElement && r.bottom <= document.querySelector('.bbar').getBoundingClientRect().top;
    }), 'Home standings focus behind the phone tabs');
  }
  await page.locator('.home-jumps a[href="#/home"]').press('Enter');
  await page.locator('.home-news h2:focus').waitFor();

  await page.setViewportSize({ width: 568, height: 302 });
  await page.locator('.bbar a[href="#/lines"]').press('Enter');
  const centre = page.locator('.even-board .slots-forwards .slot-body .chip').nth(1);
  await centre.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await centre.focus();
  const card = page.locator('#pc-card');
  await card.waitFor();
  assert(await centre.evaluate(el => {
    const r = el.getBoundingClientRect();
    const c = document.querySelector('#pc-card').getBoundingClientRect();
    return r.bottom <= c.top || c.bottom <= r.top || r.right <= c.left || c.right <= r.left;
  }), 'Lineup preview covers the focused centre');
  await page.keyboard.press('Tab');
  await card.locator('a:focus').waitFor();
  await page.keyboard.press('Escape');
  assert(await centre.evaluate(el => el === document.activeElement));
}

async function checkMenu(page) {
  await page.goto(game);
  await page.locator('#start').tap();
  await page.locator('.home-grid').first().waitFor();
  const controls = '.page-menu .menu-list :is(a,button)';
  for (const [width, height] of [[320, 568], [390, 844], [667, 375], [768, 1024], [844, 390], [896, 414], [1024, 720], [1440, 720]]) {
    await page.setViewportSize({ width, height });
    const menu = page.locator((width > 900 ? '.mast' : '.bbar') + ' a[href="#/menu"]');
    await menu.click();
    await page.locator('.page-menu .nav-settings-link').waitFor();
    assert.equal(await menu.getAttribute('aria-current'), 'page');
    const rows = await positions(page, controls);
    const floor = height - await page.locator('.bbar').evaluate(bar => bar.offsetHeight);
    assert.equal(rows.length, 14);
    assert(rows.every(([, y, w, h]) => w >= 44 && h >= 44 && y + h <= floor),
      width + 'px Menu shortcuts too small or behind navigation');
    assert(await page.locator(controls).evaluateAll(items => items.every(item => {
      const { left, top, width, height } = item.getBoundingClientRect();
      return item.scrollWidth <= item.clientWidth + 1 &&
        [4, width - 4].every(x => item.contains(document.elementFromPoint(left + x, top + height / 2)));
    })), width + 'px Menu rows clipped or covered');
    await layoutCheck(page, width)(controls, async () => {
      await page.locator('.page-menu .nav-settings-link').tap();
      await page.locator('.preferences').waitFor();
      await menu.click();
      await page.locator('.page-menu .nav-settings-link').waitFor();
    });

    await page.locator('.page-menu a[href="#/roster"]').tap();
    await page.locator('.page-roster .team-tabs').waitFor();
    const fixed = layoutCheck(page, width);
    for (const route of ['lines', 'tactics', 'roster']) {
      await fixed('.team-tabs a', async () => {
        await page.locator('.team-tabs a[href="#/' + route + '"]').tap();
        await page.locator('.page-' + route + ' .team-tabs a[aria-current="page"]').waitFor();
      });
    }
  }
}

async function runAt(run, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1000 });
  try {
    await context.route(/^https?:/, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await run(page, width);
  } finally {
    await context.close();
  }
}

async function checkLayouts() {
  for (const width of [390, 1440]) await runAt(checkProfileReturn, width, 844);
  console.log('Matchup, Tickers and Lineup profile returns passed');
  await runAt(checkKeyboard, 390, 844);
  console.log('Home and Lineup keyboard navigation passed');
  await runAt(checkMenu, 390, 844);
  console.log('Menu navigation passed');
  for (const team of ['VAN', 'MTL', 'DET']) {
    await runAt(page => checkLaptopLineup(page, team), 1280, 720);
    console.log('Laptop Lineup passed for ' + team);
  }
  const sizes = [[320, 640], [390, 844], [720, 900], [768, 1024], [1024, 720], [1440, 840]];
  // Include a wide phone, a short landscape screen and a desktop with
  // just enough room to put the date under the Last game label.
  for (const [width, height] of [...sizes, [430, 932], [568, 320], [844, 390], [1350, 840]]) {
    await runAt(checkResults, width, height);
    console.log('Home results passed at ' + width + ' × ' + height);
  }
  for (const [width, height] of sizes) {
    await runAt(check, width, height);
    console.log('Layout passed at ' + width + ' × ' + height);
  }
}

try {
  for (const [width, height] of [[320, 844], [390, 844], [1440, 844], [1440, 720]]) {
    await runAt(checkPortraitSettings, width, height);
  }
  console.log('Lineup portraits, both benches and Team logos passed');
  if (!values['portraits-only']) await checkLayouts();
} finally {
  await browser.close();
}
