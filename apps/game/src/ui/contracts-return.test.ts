import { afterEach, expect, it } from 'vitest';
import { contractsPage } from './contracts';
import { market } from './market-rig';
import { click, page, pick, select } from './test-rig';
import type { App } from './app';

afterEach(() => document.body.replaceChildren());

function setup() {
  const rig = market('resign');
  // The router keeps these object identities for a profile visit, unlike the rig's summary getter.
  const app: App = { ...rig.app, summary: rig.sum(), from: { hash: '#/contracts', label: 'Contracts' } };
  const expiring = rig.contracts().expiring.filter(r => r.signed === null && r.canOffer);
  const player = expiring.find(r => r.clauses.includes('NTC'))!;
  const other = expiring.find(r => r.id !== player.id)!;
  return { rig, app, player, other };
}

const row = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`.expiring tr[data-id="${id}"]`)!;
const hit = (tr: HTMLElement) => tr.querySelector<HTMLInputElement>('input[aria-label="Cap hit in millions"]')!;
function edit(tr: HTMLElement, value: string) {
  hit(tr).value = value;
  hit(tr).dispatchEvent(new Event('input', { bubbles: true }));
}

function visit(tr: HTMLElement) {
  document.addEventListener('click', e => e.preventDefault(), { once: true });
  tr.querySelector<HTMLAnchorElement>('a.plink')!.click();
}

it('keeps unsent years, raw cap hits and clauses with each expiring player on sort', async () => {
  const { app, player, other, rig } = setup();
  const root = await page(contractsPage, app);
  const tr = row(root, player.id);
  pick(select(tr, 'Years'), '4');
  pick(select(tr, 'Clause'), 'NTC');
  edit(tr, '6.5123');
  edit(row(root, other.id), '');
  await click(root.querySelector('.expiring th[data-key="age"] button')!);
  const after = row(root, player.id);
  expect(hit(after).value).toBe('6.5123');
  expect(select(after, 'Years').value).toBe('4');
  expect(select(after, 'Clause').value).toBe('NTC');
  expect(hit(row(root, other.id)).value).toBe('');
  expect(rig.sent).toEqual([]);
  await click(after.querySelector('[data-act="offer"]')!);
  expect(rig.sent).toEqual([{ type: 'offerResign', player: player.id, terms: { years: 4, capHit: 6_500_000 }, clause: { kind: 'NTC' } }]);
  expect(hit(row(root, other.id)).value).not.toBe('');
});

it('restores Talk, pending terms, both sort orders and Details after visiting a player', async () => {
  const { app, player, rig } = setup();
  const root = await page(contractsPage, app);
  await click(root.querySelector('.expiring th[data-key="age"] button')!);
  await click(root.querySelector('.contracts th[data-key="name"] button')!);
  await click(root.querySelector('button[aria-label="Player details"]')!);
  const tr = row(root, player.id);
  await click(tr.querySelector('[data-act="talk"]')!);
  edit(tr, '3.975');
  pick(select(tr, 'Clause'), 'NTC');
  visit(tr);
  const back = await page(contractsPage, app);
  const after = row(back, player.id);
  expect(hit(after).value).toBe('3.975');
  expect(select(after, 'Clause').value).toBe('NTC');
  expect(after.nextElementSibling?.getAttribute('data-for')).toBe(player.id);
  expect(back.querySelector('.expiring th[aria-sort]')?.getAttribute('data-key')).toBe('age');
  expect(back.querySelector('.contracts th[aria-sort]')?.getAttribute('data-key')).toBe('name');
  expect(back.querySelector('button[aria-label="Player details"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(rig.sent).toEqual([]);
});

it('keeps the applied counter on a held RFA after a sort and player visit', async () => {
  const { app, rig } = setup();
  const view = rig.contracts();
  const rfa = view.expiring.find(r => r.status === 'RFA' && r.signed === null)!;
  rfa.counter = { years: 3, capHit: 2_375_000 };
  view.step = 'fa';
  view.expiring = [rfa];
  app.client.get = (async () => view) as App['client']['get'];
  const root = await page(contractsPage, app);
  await click(row(root, rfa.id).querySelector('[data-act="take-counter"]')!);
  await click(root.querySelector('.expiring th[data-key="age"] button')!);
  visit(row(root, rfa.id));
  const after = row(await page(contractsPage, app), rfa.id);
  expect(hit(after).value).toBe('2.375');
  expect(select(after, 'Years').value).toBe('3');
  expect(rig.sent).toEqual([]);
});

it.each(['summary', 'from', 'no visit'])('drops drafts on a fresh visit (%s)', async change => {
  const { app, player } = setup();
  const root = await page(contractsPage, app);
  const tr = row(root, player.id);
  edit(tr, '');
  if (change !== 'no visit') visit(tr);
  if (change === 'summary') app.summary = { ...app.summary! };
  if (change === 'from') app.from = { ...app.from! };
  const after = row(await page(contractsPage, app), player.id);
  expect(Number(hit(after).value) * 1e6).toBe(player.ask.capHit);
});
