import { afterEach, expect, it, vi } from 'vitest';
import type { Asset } from '@hockey/league';
import type { AssetRow, Summary, TradeTeam, TradesView } from '../protocol';
import { forgetTradeDraft } from '../trade-draft';
import type { App } from './app';
import { tradesPage } from './trades';

vi.mock('../store', () => ({ autosave: vi.fn() }));

const player = (id: string): AssetRow => ({
  asset: { kind: 'player', id }, text: id, value: 15, sub: 'D',
  player: { pos: 'D', age: 23, ovr: 79, pot: '', gp: 7, g: 2, a: 5, pts: 7, salary: 2e6, years: 2, photo: null,
    potential: null, clause: null, until: null },
});
const pick: AssetRow = { asset: { kind: 'pick', year: 2027, round: 1, original: 'VAN' }, text: '2027 1st (VAN)', sub: 'Own', value: 25 };
const team = (id: string): TradeTeam => ({
  id, name: id, gm: null, needs: [], direction: '', capSpace: 12e6, capLimit: 90e6,
  players: [player(id + ' One'), player(id + ' Two')], picks: id === 'VAN' ? [pick] : [], prospects: [], block: [],
});
const rivals = [team('TOR'), team('BOS')];
const trades = (id: string | null): TradesView => ({
  mine: team('VAN'), other: id ? team(id) : null, teams: rivals, standing: {}, open: true, deadline: null, daysLeft: null,
  offers: [], myBlock: [], kept: { used: 0, max: 3 }, recent: [],
  blocks: rivals.flatMap(t => t.players.map(row => ({
    team: t.id, row, id: row.text, name: row.text, line: row.sub, wants: 'A pick',
  }))),
});
const get = <T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string) => root.querySelector<T>(selector)!;
/** Another team, by the button between the arrows. */
const pickTeam = (root: HTMLElement, act: string, id: string) => {
  get(root, `[data-act=${act}]`).click();
  get(root, `.tr-sheet [data-team="${id}"]`).click();
};
const teamAt = (root: HTMLElement, act: string) => get(root, `[data-act=${act}]`).dataset.now;
/** The share of a salary kept, in percent. */
const slide = (range: HTMLInputElement, to: string) => {
  range.value = to;
  range.dispatchEvent(new Event('input', { bubbles: true }));
  range.dispatchEvent(new Event('change', { bubbles: true }));
};
const retain = (find: HTMLElement, to: string) => {
  get(find, '.tr-tray [data-act=retention]').click();
  slide(get<HTMLInputElement>(find, '.tr-tray [data-act=keep]'), to);
};
const sortOf = (root: HTMLElement, side: string) => get(root, side + ' .tr-market-head [aria-pressed=true]').dataset.metric;
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

function setup(listed: AssetRow[] = []) {
  const summary = { seed: 7, season: '2026-27' } as Summary;
  const go = vi.fn((_hash: string) => true as const);
  const targets = vi.fn(() => ({ cards: [], refused: 'No fit' }));
  const findTrade = vi.fn(async (assets: Asset[]) => ({
    summary: { ...summary }, trades: trades(null),
    found: rivals.map(t => ({
      team: t.id, teamName: t.name,
      card: {
        deal: { from: 'VAN', to: t.id, gives: assets, gets: [t.players[0]!.asset] },
        gives: ['VAN One', pick.text], gets: [t.players[0]!.text], state: null,
      },
    })),
  }));
  const app = {
    summary, go, setSummary: (s: Summary) => { app.summary = s; },
    client: {
      findTrade,
      get: async (v: { kind: string; with: string | null }) => {
        if (v.kind === 'trades') {
          const view = trades(v.with);
          view.mine.players.push(...listed);
          view.myBlock = listed.map(r => r.text);
          return view;
        }
        if (v.kind === 'tradeTargets') return targets();
        if (v.kind !== 'dealCheck') throw new Error(v.kind);
        return { give: 0, get: 15, problem: null, cap: { mine: [0, 0], other: [0, 0] }, clause: [], rows: { gives: [], gets: [] } };
      },
    },
  } as unknown as App;
  // Each navigation draws a detached route, then boot mounts the winning draw.
  const render = async (route: string) => {
    const root = document.createElement('div');
    await tradesPage(app, root, route.split('/'));
    document.body.replaceChildren(root);
    await new Promise(requestAnimationFrame);
    return root;
  };
  return { app, go, targets, findTrade, render };
}

afterEach(() => {
  forgetTradeDraft();
  document.body.replaceChildren();
});

it('keeps a separate order and search on our block through a profile visit', async () => {
  const first = player('Tomáš One'), second = player('Tom Two');
  first.value = -3;
  first.player!.pts = 11;
  const { render, go } = setup([first, second, player('Other')]);
  const root = await render('blocks');
  const names = (node: HTMLElement) => [...node.querySelectorAll('.tr-block-row a.plink')].map(a => a.textContent);
  const search = get<HTMLInputElement>(root, '.tr-block input[type=search]');
  expect(search).toBeTruthy();
  const filter = (value: string) => {
    search.value = value;
    search.dispatchEvent(new Event('input'));
  };
  filter('nothing');
  expect(get(root, '.tr-block [role=status]').textContent).toBe('No matches');
  filter('tomas');
  expect(names(root)).toEqual([first.text]);
  filter('tom');
  get(root, '.tr-block [data-metric=value]').click();
  expect(names(root)).toEqual([second.text, first.text]);
  get(root, '.tr-block [data-metric=p]').click();
  expect(names(root)).toEqual([first.text, second.text]);
  get(root, '.tr-block [data-metric=p]').click();
  expect(names(root)).toEqual([second.text, first.text]);
  expect(get(root, '.tr-block-row [data-act=block-remove]').dataset.id).toBe(second.text);
  pickTeam(root, 'block-team', 'TOR');
  expect(names(root)).toEqual([second.text, first.text]);
  get(root, '.tr-block .tr-scroll').scrollTop = 42;
  const link = get(root, '.tr-block-row a.plink');
  link.addEventListener('click', e => e.preventDefault());
  link.click();
  const back = await render('blocks');
  expect(names(back)).toEqual([second.text, first.text]);
  expect(get(back, '.tr-block .tr-scroll').scrollTop).toBe(42);
  expect(get<HTMLInputElement>(back, '.tr-block input[type=search]').value).toBe('tom');
  expect(sortOf(back, '.tr-block')).toBe('p');
  expect(teamAt(back, 'block-team')).toBe('TOR');
  expect(sortOf(back, '.tr-others')).toBe('team');
  expect(go).not.toHaveBeenCalled();
});

it('returns from a loaded block listing to the filtered and sorted rival list', async () => {
  const { render, go, targets, findTrade } = setup();
  const blocks = await render('blocks');
  pickTeam(blocks, 'block-team', 'TOR');
  get(blocks, '.tr-others [data-metric=name]').click();
  get(blocks, '.tr-others [data-metric=name]').click();
  const search = get<HTMLInputElement>(blocks, '.tr-others input[type=search]');
  search.value = 'pick';
  search.dispatchEvent(new Event('input'));
  get(blocks, '.tr-others .tr-scroll').scrollTop = 85;
  get(blocks, '.tr-others [data-block="TOR Two"]').click();
  await settle();
  expect(go).toHaveBeenCalledWith('#/trades/TOR');
  const builder = await render('TOR');
  expect(builder.querySelector('.tr-box.theirs [data-key="p:TOR Two"]')).not.toBeNull();

  const back = await render('blocks');
  expect(teamAt(back, 'block-team')).toBe('TOR');
  expect(get<HTMLInputElement>(back, '.tr-others input[type=search]').value).toBe('pick');
  expect(sortOf(back, '.tr-others')).toBe('name');
  expect([...back.querySelectorAll('.tr-others a.plink')].map(a => a.textContent)).toEqual(['TOR Two', 'TOR One']);
  expect(get(back, '.tr-others .tr-scroll').scrollTop).toBe(85);
  expect(findTrade).not.toHaveBeenCalled();
  expect(targets).not.toHaveBeenCalled();
});

it('returns from Details Load to the second quote, its scroll and the retained selection without a second search', async () => {
  const { render, go, targets, findTrade } = setup();
  const find = await render('find');
  get(find, '.tr-find [data-id="p:VAN One"]').click();
  get(find, '.tr-find [data-id="k:2027:1:VAN"]').click();
  retain(find, '50');
  get(find, '[data-act=find]').click();
  await settle();
  get(find, '[data-act=found-next]').click();
  const second = get(find, '.tr-found > li[data-team=BOS]');
  get(second, '.tc-cols').scrollTop = 73;
  get(second, '[data-act=load]').click();
  await settle();
  expect(go).toHaveBeenCalledWith('#/trades/BOS');
  const builder = await render('BOS');
  expect(builder.querySelector('.tr-box.theirs [data-key="p:BOS One"]')).not.toBeNull();
  expect(get<HTMLInputElement>(builder, '.tr-box.mine [data-act=keep]').value).toBe('50');

  const back = await render('find');
  expect(back.querySelector('.tr-found-at')?.textContent).toBe('2 / 2');
  expect(get(back, '.tr-found > li[data-team=BOS]').textContent).toBe(second.textContent);
  expect([...back.querySelectorAll('.tr-found .tc-cols')].map(c => c.scrollTop)).toEqual([0, 73]);
  expect([...back.querySelectorAll<HTMLInputElement>('.tr-find input:checked')].map(c => c.dataset.id)).toEqual(['p:VAN One', 'k:2027:1:VAN']);
  expect(get(back, '.tr-tray-keep').textContent).toBe('Retain 50%');
  expect(findTrade).toHaveBeenCalledTimes(1);
  expect(targets).not.toHaveBeenCalled();
});

async function loadComparedBundle() {
  const context = setup();
  const find = await context.render('find');
  get(find, '.tr-find [data-id="p:VAN One"]').click();
  get(find, '.tr-find [data-id="k:2027:1:VAN"]').click();
  retain(find, '50');
  get(find, '[data-act=find]').click();
  await settle();
  get(find, '[data-act=compare]').click();
  get(find, '.tr-compare').scrollTop = 48;
  get(find, '.tr-compare li[data-team=BOS] [data-act=load]').click();
  await settle();
  const builder = await context.render('BOS');
  return { ...context, builder };
}

it('keeps both prices through inspecting a loaded player and reopening the Find tab', async () => {
  const { render, go, builder, findTrade } = await loadComparedBundle();
  get(builder, 'h1').click();
  const link = get(builder, '.tr-box.theirs a.plink');
  link.addEventListener('click', e => e.preventDefault());
  link.click();
  const revisit = await render('BOS');
  get(revisit, '[data-tab=find]').click();
  expect(go).toHaveBeenLastCalledWith('#/trades/find');
  const back = await render('find');
  expect(back.querySelectorAll('.tr-compare > li')).toHaveLength(2);
  expect(get(back, '.tr-compare').scrollTop).toBe(48);
  expect(get(back, '.tr-tray-keep').textContent).toBe('Retain 50%');
  get(back, '[data-act=compare]').click();
  await settle();
  expect(get(back, '.tr-found-at').textContent).toBe('2 / 2');
  expect(findTrade).toHaveBeenCalledTimes(1);
});

it.each(['remove', 'retain', 'clear', 'replace summary', 'forget draft'])('drops a loaded Find comparison after %s', async action => {
  const { app, render, builder } = await loadComparedBundle();
  get(builder, 'h1').click();
  if (action === 'replace summary') app.setSummary({ ...app.summary! });
  else if (action === 'forget draft') forgetTradeDraft();
  else if (action === 'retain') slide(get<HTMLInputElement>(builder, '.tr-box.mine [data-act=keep]'), '25');
  else get(builder, '[data-act=' + action + ']').click();
  await settle();
  const back = await render('find');
  expect(back.querySelector('.tr-sheet')).toBeNull();
  expect(back.querySelector('.tr-find input:checked')).toBeNull();
});

it.each([
  ['unchecking', '.tr-find [data-id="p:TOR One"]'],
  ['removing', '.tr-find .tr-package button'],
  ['adding', '.tr-find [data-id="p:TOR Two"]'],
])('clears a rival refusal only after editing the package by %s a player', async (_, selector) => {
  const { render, targets } = setup();
  const find = await render('find');
  pickTeam(find, 'find-team', 'TOR');
  await settle();
  get(find, '.tr-find [data-id="p:TOR One"]').click();
  get(find, '[data-act=find]').click();
  await settle();
  get(find, '.tr-find [data-sort=name]').click();
  expect(get(find, '.tr-find [data-rule]').textContent).toBe('No fit');
  get(find, selector).click();
  expect(find.querySelector('.tr-find [data-rule]')).toBeNull();
  expect(targets).toHaveBeenCalledTimes(1);
});

it.each(['Tab', 'Alt+Left', 'remove', 'retain'])('handles %s in the builder before Back to the trade block', async action => {
  const { render, go } = setup();
  const blocks = await render('blocks');
  pickTeam(blocks, 'block-team', 'TOR');
  get(blocks, '.tr-others [data-block="TOR Two"]').click();
  await settle();
  expect(go).toHaveBeenCalledWith('#/trades/TOR');
  const builder = await render('TOR');
  if (action === 'remove') {
    get(builder, '.tr-box.theirs [data-act=remove]').click();
  } else if (action === 'retain') {
    get(builder, '.tr-box.theirs [data-act=retention]').click();
    slide(get<HTMLInputElement>(builder, '.tr-box.theirs [data-act=keep]'), '25');
  } else {
    const heading = get(builder, 'h1');
    heading.tabIndex = -1;
    heading.focus();
    heading.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true, key: action === 'Tab' ? 'Tab' : 'ArrowLeft', altKey: action === 'Alt+Left',
    }));
  }
  await settle();
  const back = await render('blocks');
  expect(teamAt(back, 'block-team')).toBe(action === 'remove' || action === 'retain' ? '' : 'TOR');
});

for (const route of ['find', 'add/mine']) {
  it.each([
    ['asset-filter', '[data-chip=Picks]'],
    ['asset-sort', '[data-sort=age]'],
  ])(`${route} returns keyboard focus to the narrow %s button when its options close`, async (act, option) => {
    const root = await setup().render(route);
    const toggle = () => get(root, `[data-act="${act}"]`);
    toggle().click();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const control = get(root, option);
    control.focus();
    control.click();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement?.getAttribute('data-act')).toBe(act);
  });

  it.each(['[data-chip=Picks]', '.tr-add-plain [data-sort=name]'])(
    `${route} keeps wide keyboard focus on the same %s control after a redraw`, async selector => {
      const root = await setup().render(route);
      const control = get(root, selector);
      control.focus();
      control.click();
      expect(document.activeElement?.matches(selector)).toBe(true);
    });

  it(`${route} preserves the selected assets scroll when sorting and filtering`, async () => {
    const root = await setup().render(route);
    for (const box of root.querySelectorAll<HTMLInputElement>('.tr-add-row input[type=checkbox]')) box.click();
    const strip = () => get(root, '.tr-tray .tr-package');
    expect(strip().querySelectorAll('button:not(.tr-tray-keep)')).toHaveLength(3);
    strip().scrollLeft = 82;
    get(root, '[data-sort=name]').click();
    expect(strip().scrollLeft).toBe(82);
    strip().scrollLeft = 105;
    get(root, '[data-chip=Picks]').click();
    expect(strip().scrollLeft).toBe(105);
    expect(strip().querySelectorAll('button:not(.tr-tray-keep)')).toHaveLength(3);
  });
}
