import { answer, assetValue, capNext } from '@hockey/league';
import { afterEach, expect, it } from 'vitest';
import type { TradeReply, Views } from '../protocol';
import { forgetTradeDraft } from '../trade-draft';
import { click, flush, noClause, open, page, rig } from './test-rig';
import { tradesPage } from './trades';

afterEach(() => {
  forgetTradeDraft();
  document.body.replaceChildren();
});

it('leads Find and Compare with the picks both teams accept for taking the whole contract', async () => {
  const start = rig();
  start.call({ type: 'new', club: 'SJS', seed: 3 });
  const o = open(noClause(start.call<string>({ type: 'get', view: { kind: 'save' } }), '8478366'));
  const before = o.handler.state()!;
  const player = { kind: 'player', id: '8478366' } as const;
  const preview = o.call<Views['tradeTargets']>({ type: 'get', view: { kind: 'tradeTargets', team: 'ANA', assets: [player] } });
  const { deal, values } = preview.compensated!;
  expect(deal.gets).toEqual([player, { kind: 'pick', year: 2027, round: 6, original: 'ANA' }, { kind: 'pick', year: 2029, round: 3, original: 'ANA' }]);
  expect(deal.gives).toEqual([]);
  for (const team of ['SJS', 'ANA']) expect(answer(before, team, deal).yes).toBe(true);
  expect(values!.gets).toEqual(deal.gets.map(a => Math.round(assetValue(before, 'SJS', a))));
  expect(preview.cards[0]!.deal.gets).toEqual([player]);

  const root = await page(tradesPage, o.app, ['find']);
  await click(root.querySelector('[data-act="find-team"]')!);
  await click(root.querySelector('.tr-sheet [data-team="ANA"]')!);
  await flush();
  await click(root.querySelector('[data-act="find-pick"][data-id="p:8478366"]')!);
  await click(root.querySelector('[data-act="find"]')!);
  expect(root.querySelector('.tr-found > li')!.textContent).toContain('2029');
  await click(root.querySelector('[data-act="compare"]')!);
  const rows = root.querySelectorAll('.tr-compare > li');
  expect(rows.length).toBe(2);
  expect([...rows[0]!.querySelectorAll('.tr-compare-value')].map(el => Number(el.textContent))).toEqual(values!.gets);
  expect(rows[1]!.querySelector('.tr-compare-net')!.textContent).toContain('12');
  await click(rows[0]!.querySelector('[data-act="load"]')!);
  expect(root.querySelector('[data-key="k:2029:3:ANA"]')).not.toBeNull();
  expect(o.sent).toEqual([]);
  expect(o.handler.state()).toBe(before);
  expect(o.call<TradeReply>({ type: 'proposeTrade', deal }).yes).toBe(true);
  o.call({ type: 'load', json: o.call<string>({ type: 'get', view: { kind: 'save' } }) });
  const saved = o.handler.state()!;
  expect(capNext(saved, 'ANA')).toBe(capNext(before, 'ANA') - 4_571_189);
  expect(capNext(saved, 'SJS')).toBe(capNext(before, 'SJS') + 4_571_189);
  for (const a of deal.gets) if (a.kind === 'pick') {
    expect(saved.trade!.picks).toContainEqual({ year: a.year, round: a.round, original: a.original, owner: 'SJS' });
  }
});

it('keeps a rival’s injury private while showing his public status in Find', async () => {
  const start = rig();
  start.call({ type: 'new', club: 'SJS', seed: 3, injuries: true });
  const st = start.handler.state()!;
  const man = st.clubs.find(c => c.id === 'ANA')!.players.find(p => p.id === '8478366')!;
  const health = st.health!;
  health.latest[man.id] = 0;
  health.cases.push({
    id: man.id, team: 'ANA', name: man.name, season: st.season, game: 'fixture', day: st.day - 1, period: 1,
    elapsed: 72, other: 'fixture', kind: 'hit', region: 'Upper body', diagnosis: 'Private diagnosis', cleared: st.day + 10, missed: [],
  });
  const o = open(noClause(start.call<string>({ type: 'get', view: { kind: 'save' } }), '8478366'));
  const root = await page(tradesPage, o.app, ['find']);
  await click(root.querySelector('[data-act="find-team"]')!);
  await click(root.querySelector('.tr-sheet [data-team="ANA"]')!);
  await flush();
  const row = root.querySelector('[data-key="p:8478366"]')!;
  expect(row.textContent).toContain('Upper body');
  expect(root.textContent).not.toContain('Private diagnosis');
});
