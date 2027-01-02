/** The Trades page and the trade cards in Talk: jsdom, the real worker. A save of a new game (VAN, seed 7), one with an offer waiting and one past the deadline. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import type { Asset, Deal, LeagueFile, PicksFile, ProspectsFile } from '@hockey/league';
import { forgetAsked, type Sample } from '../ai-voice';
import type { ClubTag, ContractsView, DealCheck, FromWorker, Request, Summary, TalkThreadView, TradeReply, TradesView } from '../protocol';
import { createHandler } from '../worker';
import { gmFactsOf } from '../views-trade';
import { talkToday, tradeStamp } from '@hockey/league';
import type { App } from './app';
import { contractsPage } from './contracts';
import { setClubTags } from './dom';
import { NAV, TABS, topBar } from './nav';
import { carryDeal } from './trade-card';
import { readTradeDraft, saveTradeDraft } from '../trade-draft';
import { lotteryList } from './lottery';
import { picksPanel } from './draft';
import { playerPage } from './player';
import { capM, money } from '../format';
import { talkPage } from './inbox';
import { cardOfDeal } from '../views-trade';
import { capRoom, keepScrolls, keyOf, tradesPage } from './trades';
import { click, flush, page, pick } from './test-rig';
import { market } from './market-rig';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const PICKS = picksJson as unknown as PicksFile;
const COMPS = compsJson as unknown as CompsFile;

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS, COMPS, PICKS);
  let n = 0;
  const call = <T,>(msg: Request): T => {
    let reply: FromWorker | undefined;
    handler.handle({ ...msg, id: ++n } as never, (m) => { if (m.type === 'reply') reply = m; });
    if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data as T;
  };
  return { handler, call };
}
type R = ReturnType<typeof rig>;
const saves: Record<string, string> = {};

beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  saves.start = r.call<string>({ type: 'get', view: { kind: 'save' } });
  // A few weeks in, so the men have played; then until a team offers something.
  for (let i = 0; i < 30 && (i < 4 || r.handler.state()!.trade!.offers.length === 0); i++) r.call({ type: 'sim', stop: 'week' });
  saves.offer = r.call<string>({ type: 'get', view: { kind: 'save' } });
  const c = rig();
  c.call({ type: 'load', json: saves.start! });
  c.call({ type: 'sim', stop: { date: '2027-03-10' } });
  saves.closed = c.call<string>({ type: 'get', view: { kind: 'save' } });
}, 240000);

beforeEach(() => { document.body.replaceChildren(); forgetAsked(); });
afterEach(() => { delete (globalThis as { claude?: unknown }).claude; });

const $ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as E;
const $$ = <E extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll(sel)] as E[];
const text = (e: Element) => e.textContent ?? '';
const idOf = (a: Asset): string => (a as { id: string }).id;

/** An open league with a page's app on it: every trade command goes to the worker and is kept in `sent`. */
function open(key: string) {
  const r = rig();
  r.call({ type: 'load', json: saves[key]! });
  setClubTags(r.call<ClubTag[]>({ type: 'get', view: { kind: 'clubs' } }));
  const sent: Request[] = [];
  const went: string[] = [];
  const asked: { kind: string }[] = [];
  const statuses: string[] = [];
  const replaced: string[] = [];
  const ask = <T,>(msg: Request): Promise<T> => { sent.push(msg); return Promise.resolve(r.call<T>(msg)); };
  const app = {
    client: {
      get: async (view: unknown) => { asked.push(view as { kind: string }); return r.call({ type: 'get', view } as never); },
      proposeTrade: (deal: Deal) => ask<TradeReply>({ type: 'proposeTrade', deal }),
      whatItTakes: (player: string) => ask<TradeReply>({ type: 'whatItTakes', player }),
      whoMoving: (team: string) => ask<TradeReply>({ type: 'whoMoving', team }),
      findTrade: (assets: Asset[]) => ask<TradeReply>({ type: 'findTrade', assets }),
      askWaive: (player: string, to: string) => ask<TradeReply>({ type: 'askWaive', player, to }),
      answerOffer: (offer: number, accept: boolean) => ask<TradeReply>({ type: 'answerOffer', offer, accept }),
      tradeBlock: (player: string, on: boolean) => ask<TradeReply>({ type: 'tradeBlock', player, on }),
      talkRead: (who: string) => ask({ type: 'talkRead', who }),
      talkAnswer: (msg: number, k: string) => ask({ type: 'talkAnswer', msg, key: k }),
      talkAi: (msg: number, k: string, t: string) => ask({ type: 'talkAi', msg, k, text: t }),
    },
    summary: null as Summary | null,
    setSummary(s: Summary | null) { app.summary = s; },
    from: null, refresh() {}, go: (hash: string) => { went.push(hash); }, status: (t: string) => { statuses.push(t); }, replaceAddress: (hash: string) => { replaced.push(hash); },
  };
  app.summary = r.call<Summary>({ type: 'get', view: { kind: 'summary' } });
  return { ...r, app: app as unknown as App, sent, went, asked, statuses, replaced, raw: app };
}
type O = ReturnType<typeof open>;
const trades = (r: { call: R['call'] }, team: string | null) => r.call<TradesView>({ type: 'get', view: { kind: 'trades', with: team } });
const check = (r: { call: R['call'] }, deal: Deal) => r.call<DealCheck>({ type: 'get', view: { kind: 'dealCheck', deal } });
const thread = (r: { call: R['call'] }, who: string) => r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } });
const commands = (o: O, type: string) => o.sent.filter((m) => m.type === type);
const act = <E extends Element = HTMLElement>(root: ParentNode, name: string) => $$<E>(root, `[data-act="${name}"]`);

/** The team chosen: the button between the arrows names it and opens the list of teams. */
const teamAt = (root: ParentNode, name = 'team'): string => $(root, `[data-act="${name}"]`)?.dataset.now ?? '';
const pickTeam = (root: ParentNode, id: string, name = 'team'): void => {
  $(root, `[data-act="${name}"]`).click();
  $(root, `.tr-sheet .dl-teams [data-team="${id}"]`).click();
};
/** A button of the deal itself (an offer's card on the Offers tab has the same ones). */
const onDeal = <E extends Element = HTMLElement>(root: ParentNode, name: string) => act<E>($(root, '#trade-build') ?? root, name);
/** The share of his cap hit kept, in percent: the slider. */
const keepAt = (root: ParentNode): string => $<HTMLInputElement>(root, '.tr-box.mine [data-act="keep"]').value;
const slide = (range: HTMLInputElement, to: number): void => { range.value = String(to); range.dispatchEvent(new Event('input')); range.dispatchEvent(new Event('change')); };
/** A man of the GM's own with a clause has to be asked before this deal can go. */
const needsAsk = (r: { call: R['call'] }, deal: Deal): boolean => check(r, deal).clause.some((c) => c.ask);
/** The first offer found that needs no man asked. */
const ready = (r: { call: R['call'] }, asset: Asset, not?: string): Deal => r.call<TradeReply>({ type: 'findTrade', assets: [asset] }).found!.map((f) => f.card.deal).find((d) => d.to !== not && !needsAsk(r, d))!;

/** The first package any team would make for a man of its that can be asked for. */
function package1(r: { call: R['call'] }, where: (id: string) => boolean = () => true): { team: string; deal: Deal; asked: string } {
  for (const t of trades(r, null).teams) {
    for (const p of trades(r, t.id).other!.players.filter((x) => x.blocked === undefined && where(idOf(x.asset))).slice(0, 8)) {
      const a = r.call<TradeReply>({ type: 'whatItTakes', player: idOf(p.asset) });
      const deal = a.packages?.map((c) => c.deal).find((d) => !needsAsk(r, d));
      if (a.yes === true && deal !== undefined) return { team: t.id, deal, asked: idOf(p.asset) };
    }
  }
  throw new Error('no package found');
}

/** A deal the other team says no to, with its counter or without. */
function noDeal(key: string, counter: boolean): Deal {
  const q = rig();
  q.call({ type: 'load', json: saves[key]! });
  for (const tm of trades(q, null).teams) {
    const v = trades(q, tm.id);
    for (const man of v.other!.players.filter((p) => p.blocked === undefined).slice(0, 4)) {
      const give = v.mine.players.filter((p) => p.blocked === undefined).at(-1)!;
      const d: Deal = { from: 'VAN', to: tm.id, gives: [give.asset, v.mine.picks.at(-1)!.asset], gets: [man.asset] };
      if (check(q, d).problem !== null) continue;
      const probe = rig();
      probe.call({ type: 'load', json: saves[key]! });
      const a = probe.call<TradeReply>({ type: 'proposeTrade', deal: d });
      if (a.yes !== true && (a.counter !== undefined) === counter && a.said !== undefined) return d;
    }
  }
  throw new Error('no such no');
}

const tradesAt = async (o: O, args: string[] = []) => page(tradesPage, o.app, args);
const rowsOf = (v: TradesView) => [...v.other!.players, ...v.other!.prospects, ...v.other!.picks];

describe('the page lists', () => {
  it('each tab is its own address and the deal is kept across them; an offer opened from Offers goes to the deal', async () => {
    const o = open('offer');
    const root = await tradesAt(o, ['TOR']);
    expect($(root, '#trade-build').hidden).toBe(false);
    expect($(root, '#trade-offers').hidden).toBe(true);
    expect($(root, '[data-tab="build"]').getAttribute('aria-current')).toBe('page');
    expect($$(root, '.tr-tabs a').map((a) => a.getAttribute('href'))).toEqual(['#/trades/TOR', '#/trades/offers', '#/trades/find', '#/trades/blocks', '#/trades/history']);
    await click($(root, '[data-tab="history"]'));
    expect(o.went.at(-1)).toBe('#/trades/history');
    expect($(root, '#trade-build').hidden).toBe(true);
    expect($(root, '#trade-history').hidden).toBe(false);
    await click($(root, '[data-tab="build"]'));
    expect(o.went.at(-1)).toBe('#/trades/TOR');
    expect(teamAt(root)).toBe('TOR');
    await click($(root, '[data-tab="offers"]'));
    expect($(root, '#trade-offers').hidden).toBe(false);
    await click($(root, '.of-card [data-act=\"offer-open\"]'));
    expect($(root, '#trade-build').hidden).toBe(false);
    expect($(root, '#trade-offers').hidden).toBe(true);
    expect($(root, '[data-act="accept"]')).not.toBeNull();
  });

  it('a tab\'s address opens that tab with the kept deal under it', async () => {
    const o = open('start');
    const man = trades(o, 'TOR').other!.players.find((p) => p.blocked === undefined)!;
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-theirs')[0]!);
    await click(act(root, 'add-theirs').find((b) => b.dataset.id === keyOf(man.asset))!);
    await click(act(root, 'add-done')[0]!);
    const again = await tradesAt(o, ['history']);
    expect($(again, '#trade-history').hidden).toBe(false);
    expect($(again, '#trade-build').hidden).toBe(true);
    expect($(again, '[data-tab="build"]').getAttribute('href')).toBe('#/trades/TOR');
    expect(theirBox(again).map((l) => l.dataset.key)).toEqual([keyOf(man.asset)]);
  });

  it('the Add page: the team\'s players by trade value, then prospects and picks; ticked rows go in with one button; rows in the deal are ticked and off; a row he cannot have is off with the rule as its label', async () => {
    const o = open('start');
    const v = trades(o, 'TOR');
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-theirs')[0]!);
    expect(o.went.at(-1)).toBe('#/trades/add/theirs');
    const boxes = act<HTMLInputElement>(root, 'add-theirs');
    expect(boxes).toHaveLength(v.other!.players.length + v.other!.prospects.length + v.other!.picks.length);
    const shown = $$(root, '.tr-add-group:first-of-type .tr-add-list > li').map((li) => v.other!.players.find((p) => keyOf(p.asset) === li.dataset.key)!.value);
    expect(shown).toEqual([...shown].sort((x, y) => y - x));
    expect(act<HTMLButtonElement>(root, 'add-done')[0]!.disabled).toBe(true);
    expect(text(act(root, 'add-done')[0]!)).toBe('Add to deal · 0');
    const free = v.other!.players.filter((p) => p.blocked === undefined).slice(0, 2);
    for (const p of free) await click(boxes.find((b) => b.dataset.id === keyOf(p.asset))!);
    expect(text(act(root, 'add-done')[0]!)).toBe('Add to deal · 2');
    const locked = v.other!.players.find((p) => p.blocked !== undefined);
    if (locked !== undefined) {
      const b = boxes.find((x) => x.dataset.id === keyOf(locked.asset))!;
      expect(b.disabled).toBe(true);
      expect($(b.closest('li')!, '.tr-lock').getAttribute('aria-label')).toBe(locked.blocked);
    }
    await click($(root, '[data-chip="Picks"]'));
    expect($$(root, '.tr-add-list > li').every((li) => li.dataset.key!.startsWith('k:'))).toBe(true);
    await click($(root, '[data-chip="All"]'));
    await click(act(root, 'add-done')[0]!);
    // The Add page's own step is renamed the deal's (Back from the deal does not open the Add page again).
    expect(o.replaced.at(-1)).toBe('#/trades/TOR');
    expect(theirBox(root).map((l) => l.dataset.key)).toEqual(free.map((p) => keyOf(p.asset)));
    await click(act(root, 'add-theirs')[0]!);
    for (const p of free) {
      const b = act<HTMLInputElement>(root, 'add-theirs').find((x) => x.dataset.id === keyOf(p.asset))!;
      expect(b.checked).toBe(true);
      expect(b.disabled).toBe(true);
    }
    // Back to the deal without pressing the button adds nothing.
    await click(act<HTMLInputElement>(root, 'add-theirs').find((b) => !b.disabled)!);
    await click($(root, '[data-act="add-back"]'));
    expect(theirBox(root)).toHaveLength(2);
    // With no team chosen the other side's Add page is the deal.
    const none = await tradesAt(open('start'), ['add', 'theirs']);
    expect($(none, '#trade-build').hidden).toBe(false);
  });

  it('the arrows beside the team list step to the team before or after, round the list; his side stays, theirs goes', async () => {
    const o = open('start');
    const ids = trades(o, null).teams.map((t) => t.id);
    const root = await tradesAt(o);
    const sel = () => ({ value: teamAt(root) });
    await click(act(root, 'team-next')[0]!);
    expect(sel().value).toBe(ids[0]);
    expect(o.replaced.at(-1)).toBe(`#/trades/${ids[0]}`);
    await click(act(root, 'team-prev')[0]!);
    expect(sel().value).toBe(ids.at(-1));
    await click(act(root, 'team-next')[0]!);
    await click(act(root, 'team-next')[0]!);
    expect(sel().value).toBe(ids[1]);
    expect($(root, '.tr-box.theirs .tr-cap').getAttribute('data-team')).toBe(ids[1]);
    // Two presses before the first team's view comes: the second steps on from the first.
    const r2 = await tradesAt(open('start'), [ids[0]!]);
    act<HTMLButtonElement>(r2, 'team-next')[0]!.click();
    act<HTMLButtonElement>(r2, 'team-next')[0]!.click();
    await flush();
    expect(teamAt(r2)).toBe(ids[2]);
    // His side stays; theirs goes.
    const v = trades(o, ids[1]!);
    await click(act(root, 'add-mine')[0]!);
    await click(act<HTMLInputElement>(root, 'add-mine').find((b) => !b.disabled)!);
    await click(act(root, 'add-done')[0]!);
    await click(act(root, 'add-theirs')[0]!);
    await click(act<HTMLInputElement>(root, 'add-theirs').find((b) => !b.disabled && b.dataset.id!.startsWith('p:'))!);
    await click(act(root, 'add-done')[0]!);
    expect(v.other!.players.length).toBeGreaterThan(0);
    await click(act(root, 'team-next')[0]!);
    expect($$(root, '.tr-box.mine .tr-asset')).toHaveLength(1);
    expect($$(root, '.tr-box.theirs .tr-asset')).toHaveLength(0);
  });

  it("the Add page of their side has the team list and arrows: a step shows the next team's players, and Add puts them in that team's deal", async () => {
    const o = open('start');
    const ids = trades(o, null).teams.map((t) => t.id);
    const i = ids.indexOf('TOR');
    const next = ids[(i + 1) % ids.length]!;
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-theirs')[0]!);
    expect(teamAt(root)).toBe('TOR');
    await click(act(root, 'team-next')[0]!);
    expect(teamAt(root)).toBe(next);
    expect(o.replaced.at(-1)).toBe('#/trades/add/theirs');
    const v = trades(o, next);
    const keys = new Set(rowsOf(v).map((r) => keyOf(r.asset)));
    const boxes = act<HTMLInputElement>(root, 'add-theirs');
    expect(boxes.every((b) => keys.has(b.dataset.id!))).toBe(true);
    const man = boxes.find((b) => !b.disabled && b.dataset.id!.startsWith('p:'))!;
    await click(man);
    await click(act(root, 'add-done')[0]!);
    expect($(root, '#trade-build').hidden).toBe(false);
    expect(o.replaced.at(-1)).toBe(`#/trades/${next}`);
    expect($$(root, '.tr-box.theirs .tr-asset').map((l) => l.dataset.key)).toEqual([man.dataset.id]);
    // His own side's Add page has no team list.
    await click(act(root, 'add-mine')[0]!);
    expect(act(root, 'team-next')).toHaveLength(0);
  });

  it('the Add page: a column head sorts by it, again turns it round', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-mine')[0]!);
    const ages = () => $$(root, '.tr-add-group:first-of-type .tr-add-list > li .tr-col-age').map((e) => Number(e.textContent));
    await click($(root, '[data-sort="age"]'));
    expect(ages()).toEqual([...ages()].sort((x, y) => y - x));
    await click($(root, '[data-sort="age"]'));
    expect(ages()).toEqual([...ages()].sort((x, y) => x - y));
  });

  it('Find keeps the package and shows the effective pick sort after filtering by asset type', async () => {
    const root = await tradesAt(open('start'), ['find']);
    const filter = () => $(root, '.tr-find [data-act=asset-filter]');
    const sort = () => $(root, '.tr-find [data-act=asset-sort]');
    await click(filter());
    expect(filter().getAttribute('aria-expanded')).toBe('true');
    await click(sort());
    expect(filter().getAttribute('aria-expanded')).toBe('false');
    expect(sort().getAttribute('aria-expanded')).toBe('true');
    await click($(root, '.tr-find [data-sort=age]'));
    await click($(root, '.tr-find li input:enabled'));
    await click(filter());
    await click($(root, '.tr-find [data-chip=Picks]'));
    expect(text(sort())).toContain('Trade value ↓');
    await click(sort());
    await click($(root, '.tr-find [data-sort=value]'));
    expect(text(sort())).toContain('Trade value ↑');
    expect($$(root, '.tr-find .tr-package button:not(.tr-tray-keep)')).toHaveLength(1);
  });

  it('the page lists offers, blocks, needs and recent trades', async () => {
    const o = open('offer');
    const v = trades(o, null);
    expect(v.offers.length).toBeGreaterThan(0);
    const root = await tradesAt(o);
    expect(text($(root, 'h1'))).toBe('Trades');
    expect(text($(root, '[data-tab="offers"]'))).toBe(`Offers · ${v.offers.length}`);
    expect($$(root, '.tr-offers li.of-card')).toHaveLength(v.offers.length);
    const first = $(root, '.tr-offers li.of-card');
    expect(text(first)).toContain(v.offers[0]!.gm);
    expect(text(first)).toContain(v.offers[0]!.said!.text);
    expect($(first, '.tc-state').textContent).toMatch(/^(Today|1 day|\d days)$/);
    expect(text($(root, '.tr-block h2'))).toBe('Your trade block');
    expect($$(root, '.tr-others .tr-row')).toHaveLength(v.blocks.length);
    expect(v.blocks.length).toBeGreaterThan(0);
    expect($$(root, '.tr-around .hi-list > li')).toHaveLength(v.recent.length);
    expect(text($(root, '.hi-list > li .hi-date'))).toBe(v.recent[0]!.date);
    expect(text($(root, '.tr-box.mine .dl-needs :last-child'))).toBe(v.mine.needs.join(' · '));
    expect(text($(root, '.tr-box.mine .tr-standing'))).toContain(v.mine.direction);
    // No team chosen yet: every team to choose from where theirs will be.
    expect($$(root, '.tr-box.theirs .dl-teams [data-team]').map((b) => b.dataset.team).sort()).toEqual(v.teams.map((t) => t.id).sort());
    // The page asks for the view once, on entering, and sends no command.
    expect(o.asked).toEqual([{ kind: 'trades', with: null }]);
    expect(o.sent).toEqual([]);
  });

  it("the other team's box names its GM and links to his thread", async () => {
    const o = open('start');
    const root = await tradesAt(o);
    pickTeam(root, 'TOR');
    await flush();
    const v = trades(o, 'TOR');
    expect($(root, '.tr-box.theirs .tc-name').textContent).toBe('Toronto');
    const a = $<HTMLAnchorElement>(root, 'a[data-act="gm-thread"]');
    expect(text(a)).toBe(`Talk to ${v.other!.gm!.name}`);
    expect(a.getAttribute('href')).toBe('#/talk/gm%3ATOR');
    expect(root.querySelector('.tr-box.theirs .dl-needs :last-child')?.textContent ?? '').toBe(v.other!.needs.join(' · '));
    expect(text($(root, '.tr-box.theirs .tr-standing'))).toContain(v.other!.direction);
  });
});

describe('building a deal', () => {
  it('building a deal: add mine, add theirs, the sums and the balance follow', async () => {
    const o = open('start');
    const v = trades(o, 'TOR');
    const mine = v.mine.players.find((p) => p.blocked === undefined)!;
    const theirs = v.other!.players.find((p) => p.blocked === undefined)!;
    const root = await tradesAt(o, ['TOR']);
    expect($$(root, '.tr-asset')).toHaveLength(0);
    await click(act(root, 'add-mine')[0]!);
    const mineBtn = $$(root, '[data-act="add-mine"][data-id]').find((b) => text(b.closest("li")!).includes(mine.text))!;
    await click(mineBtn);
    await click(act(root, 'add-done')[0]!);
    expect($$(root, '.tr-box.mine .tr-asset')).toHaveLength(1);
    expect(text($(root, '.tr-box.mine .tr-asset'))).toContain(mine.text);
    expect(text($(root, '.tr-box.mine .tr-asset .dl-worth b'))).toBe(String(mine.value));
    expect($(root, '[data-give]').textContent).toBe(String(mine.value));
    await click(act(root, 'add-theirs')[0]!);
    await click($$(root, '[data-act="add-theirs"][data-id]').find((b) => text(b.closest("li")!).includes(theirs.text))!);
    await click(act(root, 'add-done')[0]!);
    expect(text($(root, '.tr-box.theirs .tr-asset .dl-worth b'))).toBe(String(theirs.value));
    expect($(root, '[data-get]').textContent).toBe(String(theirs.value));
    const diff = theirs.value - mine.value;
    expect($(root, '.tr-diff').dataset.diff).toBe(String(diff));
    expect(text($(root, '.tr-diff'))).toBe(diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : '0');
    // Each change asked the worker what the deal comes to; the view was asked for twice (entering, picking the team) and never again.
    expect(o.asked.filter((a) => a.kind === 'trades')).toHaveLength(2);
    expect(o.asked.filter((a) => a.kind === 'dealCheck')).toHaveLength(2);
    // Remove one: the sums follow.
    await click($(root, '.tr-box.theirs [data-act="remove"]'));
    expect($$(root, '.tr-box.theirs .tr-asset')).toHaveLength(0);
    expect($(root, '[data-get]').textContent).toBe('0');
    await click(act(root, 'clear')[0]!);
    expect($$(root, '.tr-asset')).toHaveLength(0);
    expect($(root, '[data-give]').textContent).toBe('0');
  });
});

/** A card of a deal for the hand-off. */
const cardOf = (deal: Deal) => ({ gives: [], gets: [], deal, state: null });
/** The page with a deal already in it (the hand-off Talk and the Player page use). */
async function withDeal(o: O, deal: Deal) {
  carryDeal(cardOf(deal), 'VAN');
  return tradesAt(o);
}
const mineBox = (root: HTMLElement) => $$(root, '.tr-box.mine .tr-asset');
const theirBox = (root: HTMLElement) => $$(root, '.tr-box.theirs .tr-asset');
const lastSaid = (o: O, team: string) => thread(o, `gm:${team}`).lines.filter((l) => !l.mine).at(-1)!;

it('keeps checked values beside each player and pick and identifies both totals by team', async () => {
  const o = open('start');
  const v = trades(o, 'TOR');
  const assets = (side: typeof v.mine) => [side.players.find((p) => p.blocked === undefined)!.asset, side.picks[0]!.asset];
  const deal: Deal = { from: 'VAN', to: 'TOR', gives: assets(v.mine), gets: assets(v.other!) };
  const root = await withDeal(o, deal);
  const { rows } = check(o, deal);
  expect($$(root, '.tr-box .tc-name').map(text)).toEqual(['Vancouver', 'Toronto']);
  expect($$(root, '.dl-scale small').map(text)).toEqual(['You send', 'You get']);
  for (const [box, marks, assets] of [[mineBox(root), rows.gives, deal.gives], [theirBox(root), rows.gets, deal.gets]] as const) {
    expect(box.map((row) => text($(row, '.dl-worth b')))).toEqual(marks.map((mark) => String(mark.value)));
    const pick = assets[1]!;
    expect(text($(box[1]!, '.dl-main'))).toContain(pick.kind === 'pick' ? String(pick.year) : '-');
    expect(text($(box[0]!, '.dl-main'))).toMatch(/· \$[\d.]+[MK] · \d YR$/);
  }
});

describe('kept salary and clauses', () => {
  it('any whole percent up to half of a salary can be kept, by the slider or one at a time', async () => {
    const o = open('start');
    const man = o.handler.state()!.clubs.find(c => c.id === 'VAN')!.players.find(p => p.contract !== null && p.contract.capHit >= 3_000_000)!;
    const root = await withDeal(o, { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: man.id, keep: 0.25 }], gets: [] });
    expect(teamAt(root)).toBe('TOR');
    // A share already kept shows its slider; it can be any whole percent.
    expect(keepAt(root)).toBe('25');
    expect(text($(root, '.dl-keep output'))).toBe(`25% · ${money(Math.round(man.contract!.capHit * 0.25))}`);
    await click(act(root, 'keep-more')[0]!);
    expect(keepAt(root)).toBe('26');
    slide(act<HTMLInputElement>(root, 'keep')[0]!, 37);
    await flush();
    expect(keepAt(root)).toBe('37');
    expect(readTradeDraft(o.app, `VAN|${o.app.summary!.seed}|${o.app.summary!.season}`)!.gives).toEqual([{ kind: 'player', id: man.id, keep: 0.37 }]);
    // No more than half.
    slide(act<HTMLInputElement>(root, 'keep')[0]!, 50);
    await flush();
    expect(act<HTMLButtonElement>(root, 'keep-more')[0]!.disabled).toBe(true);
  });

  it('scales negative values to the left of the same zero as positive ones', async () => {
    const root = await tradesAt(open('start'), ['find']);
    const left = $(root, '.tr-find .tr-add-value.negative .tr-vbar i');
    const right = $(root, '.tr-find .tr-add-value:not(.negative) .tr-vbar i');
    expect(parseFloat(left.style.width)).toBeGreaterThan(0);
    expect(parseFloat(left.style.marginLeft) + parseFloat(left.style.width)).toBeCloseTo(parseFloat(right.style.marginLeft));
  });

  it('shows both teams the room they have and the room the checked deal leaves', async () => {
    const o = open('start');
    const man = o.handler.state()!.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.contract !== null && p.contract.capHit >= 3_000_000)!;
    const deal: Deal = { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: man.id }], gets: [] };
    const root = await withDeal(o, deal);
    const v = trades(o, 'TOR');
    const cap = check(o, deal).cap;
    for (const [team, used] of [[v.mine, cap.mine], [v.other!, cap.other]] as const) {
      const after = team.capSpace - (used[1] - used[0]);
      const line = $(root, `.tr-cap[data-team="${team.id}"]`);
      expect(text(line)).toContain(`${capRoom(team.capSpace)} → ${capRoom(after)}`);
      expect($(line, 'b').classList.contains('loss')).toBe(after < 0);
    }
  });

  it('keeps small differences visible on either side of the cap', () => {
    expect(capRoom(-22_125)).toBe('−$22,125');
    expect(capRoom(49_999)).toBe('$49,999');
    expect(capRoom(0)).toBe('$0.0M');
    expect(capRoom(4_100_000)).toBe('$4.1M');
  });

  it('kept salary changes the cap line', async () => {
    const o = open('start');
    const st = o.handler.state()!;
    const man = st.clubs.find((c) => c.id === 'VAN')!.players.filter((p) => p.contract !== null && p.contract.capHit >= 3_000_000)[0]!;
    const v = trades(o, 'TOR');
    const deal: Deal = { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: man.id }], gets: [] };
    const root = await withDeal(o, deal);
    const line = () => text($(root, '.tr-cap[data-team="VAN"]'));
    const c0 = check(o, deal);
    const space = (c: DealCheck) => v.mine.capSpace - (c.cap.mine[1] - c.cap.mine[0]);
    expect(line()).toContain(`${capM(v.mine.capSpace, 1)} → ${capM(space(c0), 1)}`);
    // Half of his salary kept: the team's room after the deal is smaller by that half.
    await click(act(root, 'retention')[0]!);
    expect(text($(root, '[data-kept]'))).toBe('0 of 3 used');
    const range = $<HTMLInputElement>(root, '.tr-box.mine [data-act="keep"]');
    expect([range.min, range.max, range.step, range.value]).toEqual(['0', '50', '1', '0']);
    slide(range, 50);
    await flush();
    const kept: Deal = { ...deal, gives: [{ kind: 'player', id: man.id, keep: 0.5 }] };
    const c1 = check(o, kept);
    expect(c1.cap.mine[1]).toBeGreaterThan(c0.cap.mine[1]);
    expect(line()).toContain(`${capM(v.mine.capSpace, 1)} → ${capM(space(c1), 1)}`);
    const sentCheck = o.asked.filter((a) => a.kind === 'dealCheck');
    expect(sentCheck.length).toBeGreaterThanOrEqual(2);
    expect(keepAt(root)).toBe('50');
    // Back to none.
    slide($(root, '.tr-box.mine [data-act="keep"]'), 0);
    await flush();
    expect(line()).toContain(`${capM(space(c0), 1)}`);
  });

  it('a man with a clause is asked first: his answer is his own words, a no blocks Propose and a yes opens it', async () => {
    const seen = new Set<boolean>();
    const teams = trades(open('start'), null).teams;
    const men = open('start').handler.state()!.clubs.find((c) => c.id === 'VAN')!.players.filter((p) => p.contract?.clause != null);
    for (const [i, man] of men.flatMap((m) => teams.map((t) => [m, t.id] as const)).entries()) {
      if (seen.size === 2 || i > 200) break;
      const [p, to] = man;
      const o = open('start');
      const deal: Deal = { from: 'VAN', to, gives: [{ kind: 'player', id: p.id }], gets: [] };
      const c = check(o, deal);
      if (c.problem !== null || !needsAsk(o, deal)) continue;
      const yes = open('start').call<TradeReply>({ type: 'askWaive', player: p.id, to }).waive!.yes;
      if (seen.has(yes)) continue;
      seen.add(yes);
      const root = await withDeal(o, deal);
      const box = $(root, `[data-clause="${p.id}"]`);
      expect(text(box)).toMatch(/(No-trade|No-move)/);
      expect(act<HTMLButtonElement>(root, 'propose')[0]!.disabled).toBe(true);
      await click(act(root, 'propose')[0]!);
      expect(commands(o, 'proposeTrade')).toHaveLength(0);
      await click(act(root, 'ask-waive')[0]!);
      expect(commands(o, 'askWaive')).toEqual([{ type: 'askWaive', player: p.id, to }]);
      const lines = thread(o, `player:${p.id}`).lines;
      expect(lines.at(-1)!.mine).not.toBe(true);
      expect(text($(root, `[data-clause="${p.id}"] .dl-his`))).toBe(lines.at(-1)!.text);
      expect(act(root, 'ask-waive')).toHaveLength(0);
      expect($(root, `[data-clause="${p.id}"] .tr-mark`).classList.contains('yes')).toBe(yes);
      expect($(root, `[data-clause="${p.id}"]`).classList.contains('blocks')).toBe(!yes);
      expect(root.querySelector('[data-problem]')?.textContent ?? null).toBe(yes ? null : 'He will not waive');
      expect(act<HTMLButtonElement>(root, 'propose')[0]!.disabled).toBe(!yes);
    }
    expect([...seen].sort()).toEqual([false, true]);
  }, 60000);
});

describe('Propose', () => {
  it('a yes repaints both sides and shows his line; a no shows his line; a counter\'s "Add it" adds the asset', async () => {
    // A yes.
    const probe = open('start');
    const { team, deal, asked } = package1(probe);
    const o = open('start');
    const root = await withDeal(o, deal);
    expect(mineBox(root).length + theirBox(root).length).toBe(deal.gives.length + deal.gets.length);
    expect(act<HTMLButtonElement>(root, 'propose')[0]!.disabled).toBe(false);
    await click(act(root, 'propose')[0]!);
    expect(commands(o, 'proposeTrade')).toHaveLength(1);
    expect($(root, '.tr-answer .tr-mark.yes').getAttribute('aria-label')).toBe('Yes');
    expect(text($(root, '.tr-answer .tr-line'))).toBe(lastSaid(o, team).text);
    // Both sides repainted: the deal is empty, the trade is in the league's last ones and the man is on the GM's team.
    expect(mineBox(root).length + theirBox(root).length).toBe(0);
    expect(text($(root, '.hi-list > li'))).toContain('Vancouver');
    const after = o.handler.state()!;
    expect(after.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === asked)).toBe(true);
    expect(o.app.summary!.unread).toBeGreaterThan(0);

    // A no, in his words: the deal stays.
    const dNo = noDeal('start', false);
    const n = open('start');
    const r2 = await withDeal(n, dNo);
    await click(act(r2, 'propose')[0]!);
    expect($(r2, '.tr-answer .tr-mark.no').getAttribute('aria-label')).toBe('No');
    expect(text($(r2, '.tr-answer .tr-line'))).toBe(lastSaid(n, dNo.to).text);
    expect(mineBox(r2)).toHaveLength(dNo.gives.length);
    expect(act(r2, 'take-counter')).toHaveLength(0);

    // A counter: "Add it" puts his asked-for piece in my box and asks what that comes to.
    const dC = noDeal('start', true);
    const c = open('start');
    const r3 = await withDeal(c, dC);
    await click(act(r3, 'propose')[0]!);
    const add = act(r3, 'take-counter');
    expect(add).toHaveLength(1);
    expect(text(add[0]!.parentElement!)).not.toBe('Add it');
    const before = mineBox(r3).length;
    const checks = c.asked.filter((a) => a.kind === 'dealCheck').length;
    await click(add[0]!);
    expect(mineBox(r3)).toHaveLength(before + 1);
    expect(c.asked.filter((a) => a.kind === 'dealCheck').length).toBe(checks + 1);
    expect(act(r3, 'take-counter')).toHaveLength(0);
    expect($(r3, '.tr-answer')).toBeNull();
  });
});

describe('asking', () => {
  it('What would it take lists packages and Load fills the deal', async () => {
    const probe = open('start');
    const { team, asked } = package1(probe);
    const o = open('start');
    const root = await tradesAt(o, [team]);
    expect(act(root, 'ask')).toHaveLength(0);
    await click(act(root, 'add-theirs')[0]!);
    await click($$(root, '[data-act="add-theirs"][data-id]').find((b) => b.dataset.id === `p:${asked}`)!);
    await click(act(root, 'add-done')[0]!);
    expect(act(root, 'ask')).toHaveLength(1);
    await click(act(root, 'ask')[0]!);
    expect(commands(o, 'whatItTakes')).toHaveLength(1);
    const packages = $$(root, '.tr-packages > li');
    expect(packages.length).toBeGreaterThanOrEqual(1);
    expect(packages.length).toBeLessThanOrEqual(3);
    expect($(root, '.tr-answer .tr-mark.yes')).not.toBeNull();
    const want = (o.sent.find((m) => m.type === 'whatItTakes') as { player: string }).player;
    expect(want).toBe(asked);
    const reply = probe.call<TradeReply>({ type: 'whatItTakes', player: asked });
    await click($(packages[0]!, '[data-act="load"]'));
    expect(mineBox(root)).toHaveLength(reply.packages![0]!.deal.gives.length);
    expect(theirBox(root)).toHaveLength(reply.packages![0]!.deal.gets.length);
    // With something on my side too it is no longer a plain ask.
    expect(act(root, 'ask')).toHaveLength(0);
  });

  it('a man his team will not move: his no, with no packages', async () => {
    const o = open('start');
    let team = '', man = '';
    for (const t of trades(o, null).teams) {
      const m = trades(o, t.id).other!.players.find((p) => p.blocked === 'Not for sale');
      if (m !== undefined) { team = t.id; man = idOf(m.asset); break; }
    }
    expect(man).not.toBe('');
    const root = await withDeal(o, { from: 'VAN', to: team, gives: [], gets: [{ kind: 'player', id: man }] });
    await click(act(root, 'ask')[0]!);
    expect($(root, '.tr-answer .tr-mark.no')).not.toBeNull();
    expect($$(root, '.tr-packages li')).toHaveLength(0);
    expect(text($(root, '.tr-answer .tr-line'))).toBe(lastSaid(o, team).text);
  });

  it('Who are you moving shows his men', async () => {
    const o = open('start');
    const v = trades(o, null);
    const b = v.blocks[0]!;
    const root = await tradesAt(o, [b.team]);
    expect(act(root, 'moving')).toHaveLength(1);
    await click(act(root, 'moving')[0]!);
    expect(commands(o, 'whoMoving')).toEqual([{ type: 'whoMoving', team: b.team }]);
    const men = $$(root, '.tr-men li');
    // The men of his message (a part of the block), not the whole block.
    const said = thread(o, trades(o, b.team).other!.gm!.id).lines.filter((l) => l.kind === 'moving').at(-1)!.men!;
    const block = said;
    expect(men).toHaveLength(said.length);
    expect(men.map(text).join('')).toContain(block[0]!.name);
    expect(text($(root, '.tr-answer .tr-line'))).toBe(lastSaid(o, b.team).text);
    // A man in the list loads into his side.
    await click($(men[0]!, '[data-act="load"]'));
    expect(theirBox(root)).toHaveLength(1);
    expect(text(theirBox(root)[0]!)).toContain(block[0]!.name);
  });

  it('Find a trade: tick one of his men and Find; the offers come best first in a window, one at a time; Load puts one in the deal', async () => {
    const o = open('start');
    const v = trades(o, null);
    const star = v.mine.players[0]!;
    const root = await tradesAt(o, ['find']);
    expect(root.querySelector('#trade-find select')).toBeNull();
    const boxes = act<HTMLInputElement>(root, 'find-pick');
    expect(boxes).toHaveLength(v.mine.players.length + v.mine.prospects.length + v.mine.picks.length);
    expect(act<HTMLButtonElement>(root, 'find')[0]!.disabled).toBe(true);
    await click(boxes.find((b) => b.dataset.id === keyOf(star.asset))!);
    expect(text(act(root, 'find')[0]!)).toBe('Find a trade · 1');
    await click(act(root, 'find')[0]!);
    expect(commands(o, 'findTrade')).toEqual([{ type: 'findTrade', assets: [star.asset] }]);
    const want = o.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: idOf(star.asset) }] }).found!;
    expect(want.length).toBeGreaterThan(1);
    const sheet = $(root, '.tr-sheet[role="dialog"]');
    const items = $$(sheet, '.tr-found > li');
    expect(items.map((li) => li.dataset.team)).toEqual(want.map((f) => f.team));
    expect(text($(items[0]!, '.tr-found-head'))).toBe(want[0]!.teamName);
    const st = trades(o, null).standing[want[0]!.team]!;
    expect(text($(items[0]!, '.tr-standing'))).toMatch(new RegExp(`^${st.record} · ${st.rank}(st|nd|rd|th)$`));
    expect(text($(sheet, '.tr-found-at'))).toBe(`1 / ${want.length}`);
    expect(act<HTMLButtonElement>(sheet, 'found-prev')[0]!.disabled).toBe(true);
    await click(act(sheet, 'found-next')[0]!);
    expect(text($(sheet, '.tr-found-at'))).toBe(`2 / ${want.length}`);
    // Close, then Find again: the window comes back; Load puts the second offer in the deal.
    await click(act(sheet, 'found-close')[0]!);
    expect(root.querySelector('.tr-sheet')).toBeNull();
    await click(act(root, 'find')[0]!);
    const again = $(root, '.tr-sheet');
    await click($($$(again, '.tr-found > li')[1]!, '[data-act="load"]'));
    expect(root.querySelector('.tr-sheet')).toBeNull();
    expect($(root, '#trade-build').hidden).toBe(false);
    expect(teamAt(root)).toBe(want[1]!.team);
    expect(mineBox(root)).toHaveLength(want[1]!.card.deal.gives.length);
    expect(theirBox(root)).toHaveLength(want[1]!.card.deal.gets.length);
  });

  it('Find a trade for two men and a pick: every offer gives all three; with no offer the window says so', async () => {
    const o = open('start');
    const v = trades(o, null);
    const men = v.mine.players.filter((p) => p.blocked === undefined).slice(0, 2);
    const pick = v.mine.picks[0]!;
    const root = await tradesAt(o, ['find']);
    for (const r of [...men, pick]) await click(act<HTMLInputElement>(root, 'find-pick').find((b) => b.dataset.id === keyOf(r.asset))!);
    expect(text(act(root, 'find')[0]!)).toBe('Find a trade · 3');
    await click(act(root, 'find')[0]!);
    const sent = commands(o, 'findTrade')[0] as { assets: Asset[] };
    expect(sent.assets.map(keyOf).sort()).toEqual([...men, pick].map((r) => keyOf(r.asset)).sort());
    const want = o.call<TradeReply>({ type: 'findTrade', assets: sent.assets }).found!;
    expect($$(root, '.tr-sheet .tr-found > li').map((li) => li.dataset.team)).toEqual(want.map((f) => f.team));
    for (const f of want) expect(f.card.deal.gives.map(keyOf).sort()).toEqual(sent.assets.map(keyOf).sort());
    // A group no team will give anything for: the window says so.
    const empty = { ...o.app, client: { ...o.app.client, findTrade: async () => ({ ...o.call<TradeReply>({ type: 'findTrade', assets: [] }), found: [] }) } } as unknown as App;
    const r3 = await page(tradesPage, empty, ['find']);
    await click(act<HTMLInputElement>(r3, 'find-pick').find((b) => !b.disabled)!);
    await click(act(r3, 'find')[0]!);
    expect(text($(r3, '.tr-sheet .empty'))).toBe('No offers');
  });

  it("the other team's record and place show on the deal and on their Add page", async () => {
    const o = open('start');
    const st = trades(o, null).standing.TOR!;
    const root = await tradesAt(o, ['TOR']);
    const line = new RegExp(`^${st.record} · ${st.rank}(st|nd|rd|th)$`);
    const parts = text($(root, '.tr-box.theirs .tr-standing')).split(' · ');
    expect(parts.slice(0, 2).join(' · ')).toMatch(line);
    expect(parts[2]).toBe(trades(o, 'TOR').other!.direction);
    await click(act(root, 'add-theirs')[0]!);
    expect(text($(root, '#trade-add .tr-standing')).split(' · ').slice(0, 2).join(' · ')).toMatch(line);
  });
});

describe('offers', () => {
  it('an offer card loads, Accept makes it, Decline drops it', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await tradesAt(o);
    await click($(root, `[data-act="offer-open"][data-offer="${offer.id}"]`));
    expect(mineBox(root)).toHaveLength(offer.card.deal.gets.length);
    expect(theirBox(root)).toHaveLength(offer.card.deal.gives.length);
    expect(onDeal(root, 'accept')).toHaveLength(1);
    expect(act(root, 'propose')).toHaveLength(0);
    expect(onDeal(root, 'decline')).toHaveLength(1);
    const got = offer.card.deal.gives.filter((a) => a.kind === 'player').map(idOf);
    await click(onDeal(root, 'accept')[0]!);
    expect(commands(o, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: true }]);
    expect($$(root, '.tr-offers li.of-card')).toHaveLength(0);
    expect(text($(root, '[data-tab="offers"]'))).toBe('Offers');
    expect($(root, '.tr-answer .tr-mark.yes')).not.toBeNull();
    expect(text($(root, '.tr-answer .tr-line'))).toBe(lastSaid(o, offer.from).text);
    expect(mineBox(root).length + theirBox(root).length).toBe(0);
    for (const id of got) expect(o.handler.state()!.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === id)).toBe(true);

    // Decline: the card leaves the list and the thread marks it.
    const d = open('offer');
    const r2 = await tradesAt(d);
    await click($(r2, '[data-act="offer-open"]'));
    await click(onDeal(r2, 'decline')[0]!);
    expect(commands(d, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: false }]);
    expect($$(r2, '.tr-offers li.of-card')).toHaveLength(0);
    expect(mineBox(r2).length + theirBox(r2).length).toBe(0);
    expect(thread(d, `gm:${offer.from}`).lines.find((l) => l.kind === 'offer')!.cards![0]!.state).toBe('declined');
  });

  it('Accept pressed twice sends one command', async () => {
    const o = open('offer');
    const root = await tradesAt(o, ['offer', String(trades(o, null).offers[0]!.id)]);
    const accept = onDeal<HTMLButtonElement>(root, 'accept')[0]!;
    accept.click();
    accept.click();
    await flush();
    expect(commands(o, 'answerOffer')).toHaveLength(1);
  });

  it('a stale offer: the refusal\'s words show and the card reads lapsed', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await tradesAt(o, ['offer', String(offer.id)]);
    // The man it asks for is traded away after the page was drawn.
    const wanted = offer.card.deal.gets.find((a) => a.kind === 'player')!;
    const gone = ready(o, { kind: 'player', id: idOf(wanted) }, offer.from);
    expect(o.call<TradeReply>({ type: 'proposeTrade', deal: gone }).yes).toBe(true);
    await click(onDeal(root, 'accept')[0]!);
    expect(text($(root, '[data-rule]'))).toBe('Not his');
    expect($(root, '.of-card .tc-state').getAttribute('data-state')).toBe('lapsed');
    expect(text($(root, '.of-card .tc-state'))).toBe('Lapsed');
    expect(onDeal(root, 'accept')).toHaveLength(0);
    // Decline is still there and drops it.
    await click(onDeal(root, 'decline')[0]!);
    expect($$(root, '.tr-offers li.of-card')).toHaveLength(0);
  });
});

describe('the block', () => {
  it('the block: add and remove', async () => {
    const o = open('start');
    const v = trades(o, null);
    const root = await tradesAt(o);
    expect($$(root, '.tr-block-row')).toHaveLength(0);
    await click(act(root, 'block-add')[0]!);
    expect(o.went.at(-1)).toBe('#/trades/add/block');
    const man = v.mine.players[3]!;
    const candidates = act(root, 'add-block');
    expect(candidates).toHaveLength(v.mine.players.length);
    await click(candidates.find((b) => b.dataset.id === keyOf(man.asset))!);
    expect(text(act(root, 'add-done')[0]!)).toBe('Add to block · 1');
    await click(act(root, 'add-done')[0]!);
    expect($(root, '#trade-blocks').hidden).toBe(false);
    expect(commands(o, 'tradeBlock')).toEqual([{ type: 'tradeBlock', player: idOf(man.asset), on: true }]);
    expect($$(root, '.tr-block-row')).toHaveLength(1);
    expect(text($(root, '.tr-block-row'))).toContain(man.text);
    const rails = $$(root, '#trade-blocks .tr-vbar');
    expect(rails.length).toBe(v.blocks.length + 1);
    expect(new Set(rails.map(rail => rail.style.getPropertyValue('--zero'))).size).toBe(1);
    expect(trades(o, null).myBlock).toEqual([idOf(man.asset)]);
    await click($(root, '[data-act="block-remove"]'));
    expect(commands(o, 'tradeBlock')).toHaveLength(2);
    expect($$(root, '.tr-block-row')).toHaveLength(0);
    expect(trades(o, null).myBlock).toEqual([]);
    // With a team chosen the other team's box stays when the block changes.
    pickTeam(root, 'TOR');
    await flush();
    await click(act(root, 'block-add')[0]!);
    await click(act(root, 'add-block')[0]!);
    await click(act(root, 'add-done')[0]!);
    expect(text($(root, '.tr-box.theirs .tc-name'))).toBe('Toronto');
  });

  it('a row of another block opens that team with the man on its side', async () => {
    const o = open('start');
    const b = trades(o, null).blocks[0]!;
    const root = await tradesAt(o);
    await click($(root, `.tr-others [data-act="load"][data-block="${b.id}"]`));
    expect(teamAt(root)).toBe(b.team);
    expect(theirBox(root)).toHaveLength(1);
    expect(text(theirBox(root)[0]!)).toContain(b.name);
    // The filter shows one team's men only.
    pickTeam(root, b.team, 'block-team');
    expect($$(root, '.tr-others .tr-row').length).toBe(trades(o, null).blocks.filter((x) => x.team === b.team).length);
  });
});

describe('the window', () => {
  it('window closed: no Propose, the words show', async () => {
    const o = open('closed');
    const v = trades(o, 'TOR');
    expect(v.open).toBe(false);
    const man = v.other!.players.find((p) => p.blocked === undefined)!;
    const root = await withDeal(o, { from: 'VAN', to: 'TOR', gives: [v.mine.picks[0]!.asset], gets: [man.asset] });
    expect(text($(root, '[data-problem]'))).toBe('Window closed');
    expect(act<HTMLButtonElement>(root, 'propose')[0]!.disabled).toBe(true);
    await click(act(root, 'propose')[0]!);
    expect(commands(o, 'proposeTrade')).toHaveLength(0);
    // Asking still gets an answer.
    await click(act(root, 'clear')[0]!);
    await click(act(root, 'add-theirs')[0]!);
    await click($$(root, '[data-act="add-theirs"][data-id]').find((b) => b.dataset.id === keyOf(man.asset))!);
    await click(act(root, 'add-done')[0]!);
    await click(act(root, 'ask')[0]!);
    expect(commands(o, 'whatItTakes')).toHaveLength(1);
    expect($(root, '.tr-answer .tr-line')).not.toBeNull();
    expect(text($(root, '[data-problem]'))).toBe('Window closed');
  });
});

describe('Talk', () => {
  it('Talk: an offer\'s card with three buttons; Accept from the thread makes the trade and the card reads done; Work on it opens Trades with it loaded', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const who = `gm:${offer.from}`;
    const root = await page(talkPage, o.app, [who]);
    const cards = $$(root, '.tc[data-offer]');
    expect(cards).toHaveLength(1);
    expect($$(cards[0]!, 'button').map((b) => b.dataset.act)).toEqual(['accept', 'decline', 'offer-open']);
    expect($$(cards[0]!, 'button').map(text)).toEqual(['Accept', 'Decline', 'Work on it']);
    expect(text($(cards[0]!, '.tc-state'))).toMatch(/^(Today|1 day|\d+ days)$/);
    expect($$(cards[0]!, '.tc-col')).toHaveLength(2);
    expect($$(cards[0]!, '.tc-col').map((c) => text($(c, '.tc-name')))).toEqual([expect.any(String), expect.any(String)]);
    // No default choice buttons under a GM's line.
    expect($$(root, '.tl-choices')).toHaveLength(0);

    // Work on it: goes to Trades with the offer, which opens loaded; a reload with the offer gone does not crash.
    await click($(cards[0]!, '[data-act="offer-open"]'));
    expect(o.went).toEqual([`#/trades/offer/${offer.id}`]);
    const loaded = await tradesAt(o, ['offer', String(offer.id)]);
    expect(onDeal(loaded, 'accept')).toHaveLength(1);
    expect(mineBox(loaded).length + theirBox(loaded).length).toBeGreaterThan(0);
    const missing = await tradesAt(o, ['offer', '9999']);
    expect(text($(missing, 'h1'))).toBe('Trades');
    expect(mineBox(missing)).toHaveLength(0);
    expect($$(missing, '.trade-rule')).toHaveLength(0);

    // Accept: the trade is made once and the thread repaints with the card done.
    await click($(cards[0]!, '[data-act="accept"]'));
    expect(commands(o, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: true }]);
    const card = $(root, '.tc[data-offer]');
    expect(card.dataset.state).toBe('done');
    expect($$(card, 'button')).toHaveLength(0);
    expect(text($(card, '.tc-state'))).toBe('Done');
    expect($$(root, '.tl').length).toBe(thread(o, who).lines.length);
    for (const a of offer.card.deal.gives.filter((x) => x.kind === 'player')) expect(o.handler.state()!.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === idOf(a))).toBe(true);
  });

  it('Talk: a stale offer is refused in the rule\'s words and its card reads lapsed', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await page(talkPage, o.app, [`gm:${offer.from}`]);
    const wanted = offer.card.deal.gets.find((a) => a.kind === 'player')!;
    const gone = ready(o, { kind: 'player', id: idOf(wanted) }, offer.from);
    expect(o.call<TradeReply>({ type: 'proposeTrade', deal: gone }).yes).toBe(true);
    await click($(root, '.tc[data-offer] [data-act="accept"]'));
    const card = $(root, '.tc[data-offer]');
    expect(card.dataset.state).toBe('lapsed');
    expect(text($(card, '.tl-status'))).toBe('Not his');
    expect($$(card, 'button')).toHaveLength(0);
  });

  it('Talk: a card of packages or a counter has Load, which opens Trades with it', async () => {
    const probe = open('start');
    const { team, deal, asked } = package1(probe);
    const o = open('start');
    o.call<TradeReply>({ type: 'whatItTakes', player: asked });
    const root = await page(talkPage, o.app, [`gm:${team}`]);
    const line = $$(root, '.tl').find((l) => $(l, '.tc') !== null)!;
    const load = $$(line, '.tc [data-act="load"]');
    expect(load.length).toBeGreaterThanOrEqual(1);
    await click(load[0]!);
    expect(o.went).toEqual([`#/trades/${team}`]);
    const r2 = await tradesAt(o, [team]);
    expect(mineBox(r2).length + theirBox(r2).length).toBe(deal.gives.length + deal.gets.length);
    // His no with a counter also has Load; his plain no has no card.
    const d = noDeal('start', true);
    const c = open('start');
    c.call<TradeReply>({ type: 'proposeTrade', deal: d });
    const r3 = await page(talkPage, c.app, [`gm:${d.to}`]);
    const lines = $$(r3, '.tl');
    const last = lines.at(-1)!;
    expect($$(last, '.tr-mark.no')).toHaveLength(1);
    expect($$(last, '.tc [data-act="load"]')).toHaveLength(1);
    expect($$(lines.at(-2)!, '.tc button')).toHaveLength(0);
  });
});

describe('the AI', () => {
  const sample = (words: string): Sample => async () => ({ text: words, truncated: false });
  const host = (s: Sample | null) => { (globalThis as { claude?: unknown }).claude = { use: async (n: string) => (n === 'sample' ? s : null) }; };

  it("the AI's line replaces the built-in one on the page and is kept; without the AI the built-in line stays", async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const builtin = offer.said!.text;
    expect(offer.said!.ask).not.toBeNull();
    host(sample('Mercer for Cotter, if you like.'));
    const root = await tradesAt(o);
    await flush();
    expect(text($(root, '.of-card .tr-line'))).toBe('Mercer for Cotter, if you like.');
    expect(commands(o, 'talkAi')).toHaveLength(1);
    expect(trades(o, null).offers[0]!.said!.text).toBe('Mercer for Cotter, if you like.');
    // A redraw (open the card) keeps the AI's words.
    await click($(root, '.of-card [data-act=\"offer-open\"]'));
    expect(text($(root, '.of-card .tr-line'))).toBe('Mercer for Cotter, if you like.');

    // No AI here, a refusing one and a failing one: the built-in words stay and nothing waits.
    for (const h of [null, (): Sample => async () => { throw new Error('down'); }, (): Sample => async () => { throw Object.assign(new Error('no'), { code: 'not_granted' }); }]) {
      forgetAsked();
      host(h === null ? null : h());
      const n = open('offer');
      const r = await tradesAt(n);
      await flush();
      expect(text($(r, '.of-card .tr-line'))).toBe(builtin);
      expect(commands(n, 'talkAi')).toHaveLength(0);
      expect(act<HTMLButtonElement>(r, 'offer-open')[0]!.disabled).toBe(false);
    }
    delete (globalThis as { claude?: unknown }).claude;
    forgetAsked();
    const bare = await tradesAt(open('offer'));
    expect(text($(bare, '.of-card .tr-line'))).toBe(builtin);
  });

  it("an offer's line wears the writing mark while it is written, again after a redraw, and then the AI's words; never the built-in words", async () => {
    const o = open('offer');
    const builtin = trades(o, null).offers[0]!.said!.text;
    let answer: (t: string) => void = () => {};
    host((() => new Promise((ok) => { answer = (t) => ok({ text: t, truncated: false }); })) as Sample);
    const root = await tradesAt(o);
    await flush();
    expect($(root, '.of-card .tr-line .voice-wait')).not.toBeNull();
    expect(text($(root, '.of-card .tr-line'))).toBe('');
    await click($(root, '.of-card [data-act=\"offer-open\"]'));
    expect($(root, '.of-card .tr-line .voice-wait')).not.toBeNull();
    expect(root.textContent).not.toContain(builtin);
    answer('Mercer for Cotter, if you like.');
    await flush();
    expect(text($(root, '.of-card .tr-line'))).toBe('Mercer for Cotter, if you like.');
    expect(root.querySelector('.voice-wait')).toBeNull();
  });

  it('his answer to a proposal is asked of the AI once and kept', async () => {
    host(sample('Not at that price.'));
    const dNo = noDeal('start', false);
    const n = open('start');
    const r = await withDeal(n, dNo);
    await click(act(r, 'propose')[0]!);
    await flush();
    expect(text($(r, '.tr-answer .tr-line'))).toBe('Not at that price.');
    expect(commands(n, 'talkAi')).toHaveLength(1);
    expect(lastSaid(n, dNo.to).text).toBe('Not at that price.');
  });

  it("a refused no with no speaker is the rule's words alone", async () => {
    const o = open('start');
    const v = trades(o, 'TOR');
    // A deal the rules forbid is never sent; a no he did not say (a second "Not today") is shown as the rule's words with no mark.
    const dNo = noDeal('start', false);
    const n = open('start');
    const r = await withDeal(n, dNo);
    await click(act(r, 'propose')[0]!);
    // The second press the same day: his "Not today", said once, with the mark.
    await click(act(r, 'propose')[0]!);
    expect($$(r, '[data-rule]')).toHaveLength(0);
    expect($$(r, '.tr-answer .tr-mark.no')).toHaveLength(1);
    // The third: the league does not put it into words again, so the rule's words show and no one speaks.
    await click(act(r, 'propose')[0]!);
    const rule = $$(r, '[data-rule]');
    expect(rule).toHaveLength(1);
    expect($$(r, '.tr-answer .tr-mark')).toHaveLength(0);
    expect($$(r, '.tr-answer .tr-said')).toHaveLength(0);
    expect(text(rule[0]!)).toBe('Not today');
    expect(commands(n, 'proposeTrade')).toHaveLength(3);
    expect(v.other!.id).toBe('TOR');
  });
});

describe('looks and marks', () => {
  it('keyboard: a block row and an offer card open with Enter', async () => {
    const o = open('offer');
    const root = await tradesAt(o);
    const rows = [...$$(root, '.tr-others .tr-row'), ...$$(root, '.of-card button')];
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) {
      expect(r.tagName).toBe('BUTTON');
      expect((r as HTMLButtonElement).disabled).toBe(false);
      expect(r.getAttribute('tabindex')).not.toBe('-1');
    }
    // Lists are lists.
    for (const l of $$(root, '.tr-list, .hi-list, .of-list')) expect(l.tagName).toBe('UL');
    for (const l of $$(root, '.tr-list > *')) expect(l.tagName).toBe('LI');
    // A button's activation is a click: the offer opens.
    await click($(root, '.of-card [data-act=\"offer-open\"]'));
    expect($$(root, '.tr-box.theirs .tr-asset').length).toBeGreaterThan(0);
  });

  it('no "club" in the page\'s text; no raw ids', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await tradesAt(o, ['offer', String(offer.id)]);
    await click(act(root, 'add-theirs')[0]!);
    const all = [text(root), ...$$(root, '[title]').map((e) => e.getAttribute('title')!), ...$$(root, '[aria-label]').map((e) => e.getAttribute('aria-label')!)].join('\n');
    expect(all).not.toMatch(/\bclubs?\b/i);
    expect(all).not.toMatch(/gm:[A-Z]{3}/);
    expect(all).not.toMatch(/\b\d{6,}\b/);
    expect(all).not.toMatch(/\b[pr]:\d+/);
    const t = await page(talkPage, o.app, [`gm:${offer.from}`]);
    const tt = [text(t), ...$$(t, '[title]').map((e) => e.getAttribute('title')!)].join('\n');
    expect(tt).not.toMatch(/\bclubs?\b/i);
    expect(tt).not.toMatch(/gm:[A-Z]{3}/);
    expect(tt).not.toMatch(/\b\d{6,}\b/);
  });

  it('the nav has Trades first of the MOVES and the bottom bar has it', () => {
    const i = NAV.findIndex((n) => n.route === 'trades');
    expect(NAV[i]).toMatchObject({ label: 'Trades', group: 'MOVES' });
    expect(NAV[i - 1]!.group).not.toBe('MOVES');
    expect(TABS.map((t) => t.label)).toEqual(['Home', 'Inbox', 'Lineup', 'Trades', 'Menu']);
    const o = open('start');
    const bar = topBar(() => {}, () => {});
    bar.update(o.app.summary, 'trades');
    expect([...bar.bbar.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([['Home', '#/home'], ['Inbox', '#/inbox'], ['Lineup', '#/lines'], ['Trades', '#/trades'], ['Menu', '#/menu']]);
    expect([...bar.bbar.querySelectorAll('[aria-current="page"]')].map(text)).toEqual(['Trades']);
    expect([...bar.rail.querySelectorAll('a.rail-top')].map(text)).toEqual(['Home', 'Inbox', 'Calendar']);
  });

  it('the deadline shows in the top bar while the window is open in the season', () => {
    const o = open('start');
    const s = o.app.summary!;
    expect(s.trade!.deadline).toMatch(/^[A-Z][a-z]{2} \d+$/);
    const bar = topBar(() => {}, () => {});
    bar.update(s, 'home');
    const el = bar.el.querySelector('.bar-deadline') as HTMLElement;
    expect(text(el)).toBe(`Deadline ${s.trade!.deadline} · ${s.trade!.daysLeft} days`);
    // Past the deadline the mark is gone.
    const c = open('closed');
    bar.update(c.app.summary, 'home');
    expect(bar.el.querySelector('.bar-deadline')).toBeNull();
  });
});

describe('the small changes', () => {
  it('Contracts: kept salary shows beside dead money, as Kept; a buy-out as Buy-out', async () => {
    const r = market('resign');
    const patched = { ...r.app, client: { ...r.app.client, get: async (v: { kind: string }) => {
      const x = await r.app.client.get(v as never);
      if (v.kind === 'contracts') {
        const c = x as unknown as ContractsView;
        return { ...c, dead: [{ name: 'Kept Man', kept: true, hits: c.seasons.map((_, i) => (i < 3 ? 1_500_000 : null)) }, { name: 'Bought Man', kept: false, hits: c.seasons.map((_, i) => (i < 2 ? 700_000 : null)) }] };
      }
      return x;
    } } } as unknown as App;
    const root = await page(contractsPage, patched);
    const rows = $$(root, 'tr.dead-row');
    expect(rows).toHaveLength(2);
    expect(text(rows[0]!)).toContain('Kept');
    expect(text(rows[0]!)).toContain('Kept Man');
    expect(text(rows[0]!)).toContain('$1.5M');
    expect(text(rows[1]!)).toContain('Buy-out');
    expect(text(rows[1]!)).toContain('Bought Man');
  });

  it('the lottery says who holds a first-round pick and the picks list says where a pick is from', () => {
    const lot = lotteryList({ lotteryOf: 16, lottery: [{ club: 'CGY', name: 'Calgary Flames', before: 3, after: 2, mine: false, heldBy: 'TOR' }, { club: 'SEA', name: 'Seattle Kraken', before: 5, after: 5, mine: false }] } as never);
    const rows = $$(lot, 'li:not(.lot-hidden)');
    expect(rows).toHaveLength(2);
    const held = rows.find((r) => text(r).includes('Calgary'))!, plain = rows.find((r) => text(r).includes('Seattle'))!;
    expect(text(held)).toContain('held by');
    expect(text($(held, '.lot-held'))).toContain('TOR');
    expect(plain.querySelector('.lot-held')).toBeNull();
    const panel = picksPanel({
      picks: [{ round: 1, overall: 4, club: 'TOR', mine: false, from: 'CGY', prospect: { id: 'x1', name: 'A Kid', position: 'C', player: false } }, { round: 1, overall: 5, club: 'SEA', mine: false, prospect: { id: 'x2', name: 'B Kid', position: 'D', player: false } }],
    } as never)!;
    const li = $$(panel, 'li');
    expect(text($(li[1]!, '.pk-from'))).toBe('from CGY');
    expect(li[0]!.querySelector('.pk-from')).toBeNull();
  });

  it('the Player page: Trade beside a tradable man opens the deal with him; a man who has played for two teams lists them', async () => {
    const o = open('start');
    const probe = package1(o);
    const root = await page(playerPage, o.app, [probe.asked]);
    const btn = $<HTMLButtonElement>(root, 'button[data-act="trade"]');
    expect(text(btn)).toBe('Trade');
    expect(text($(root, '.pl-id h1'))).not.toContain('Trade');
    expect($(root, '.teams-season')).toBeNull();
    await click(btn);
    expect(o.went).toEqual(['#/trades']);
    const tp = await tradesAt(o, []);
    expect(teamAt(tp)).toBe(probe.team);
    expect(theirBox(tp)).toHaveLength(1);
    // One of the GM's own: in his box, no team yet.
    const mine = trades(o, null).mine.players[0]!;
    const mp = await page(playerPage, o.app, [idOf(mine.asset)]);
    await click($(mp, 'button[data-act="trade"]'));
    const tm = await tradesAt(o, []);
    expect(mineBox(tm)).toHaveLength(1);
    expect(teamAt(tm)).toBe('');
    // After a trade the man's page lists his teams this season (a save a few weeks into the season: he has a row with his old team).
    const m = open('offer');
    const played = (id: string) => ((m.call<{ regular: { gp: number } | null }>({ type: 'get', view: { kind: 'player', id } })).regular?.gp ?? 0) > 0;
    const gone = package1(m, played);
    expect(m.call<TradeReply>({ type: 'proposeTrade', deal: gone.deal }).yes).toBe(true);
    const after = await page(playerPage, m.app, [gone.asked]);
    expect($$(after, '.teams-season a')).toHaveLength(2);
    expect($$(after, '.teams-season a').map((a) => a.getAttribute('href'))).toContain(`#/club/${gone.team}`);
    // The closed window: no button.
    const c = open('closed');
    const cp = await page(playerPage, c.app, [probe.asked]);
    expect(cp.querySelector('button[data-act="trade"]')).toBeNull();
  });
});


describe('fix round 1', () => {
  it('picking another team keeps his side (with its kept salary), drops theirs and a loaded offer; a second pick wins', async () => {
    const o = open('start');
    const st = o.handler.state()!;
    const man = st.clubs.find((c) => c.id === 'VAN')!.players.filter((p) => p.contract !== null && p.contract.capHit >= 3_000_000)[0]!;
    const theirs = trades(o, 'TOR').other!.players.find((p) => p.blocked === undefined)!;
    const root = await withDeal(o, { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: man.id, keep: 0.25 }], gets: [theirs.asset] });
    expect(theirBox(root)).toHaveLength(1);
    // Two quick picks: the second wins, nothing of the first is left.
    pickTeam(root, 'CHI');
    pickTeam(root, 'EDM');
    await flush();
    expect(teamAt(root)).toBe('EDM');
    expect(text($(root, '.tr-box.theirs .tc-name'))).toBe('Edmonton');
    expect(theirBox(root)).toHaveLength(0);
    expect(mineBox(root)).toHaveLength(1);
    expect(keepAt(root)).toBe('25');
    expect(root.querySelector('.tr-box.theirs .dl-needs :last-child')?.textContent ?? '').toBe(trades(o, 'EDM').other!.needs.join(' · '));

    // A loaded offer is no longer that offer once the team changes.
    const f = open('offer');
    const offer = trades(f, null).offers[0]!;
    const r2 = await tradesAt(f, ['offer', String(offer.id)]);
    expect(onDeal(r2, 'accept')).toHaveLength(1);
    const other = offer.from === 'TOR' ? 'CHI' : 'TOR';
    pickTeam(r2, other);
    await flush();
    expect(onDeal(r2, 'accept')).toHaveLength(0);
    expect(act(r2, 'propose')).toHaveLength(1);
    expect(mineBox(r2)).toHaveLength(offer.card.deal.gets.length);
    expect(theirBox(r2)).toHaveLength(0);
  });

  it('Accept is off while a rule forbids the deal as it stands', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await tradesAt(o, ['offer', String(offer.id)]);
    expect(onDeal<HTMLButtonElement>(root, 'accept')[0]!.disabled).toBe(false);
    const wanted = offer.card.deal.gets.find((a) => a.kind === 'player')!;
    const gone = ready(o, { kind: 'player', id: idOf(wanted) }, offer.from);
    expect(o.call<TradeReply>({ type: 'proposeTrade', deal: gone }).yes).toBe(true);
    await click($(root, '.of-card [data-act=\"offer-open\"]'));
    expect(text($(root, '[data-problem]'))).toBe('Not his');
    expect(onDeal<HTMLButtonElement>(root, 'accept')[0]!.disabled).toBe(true);
    await click(onDeal(root, 'accept')[0]!);
    expect(commands(o, 'answerOffer')).toHaveLength(0);
  });

  it('Talk: a thrown Accept is shown on the status line and the card repaints', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    (o.app.client as unknown as { answerOffer: () => Promise<never> }).answerOffer = () => Promise.reject(new Error('Boom'));
    const root = await page(talkPage, o.app, [`gm:${offer.from}`]);
    await click($(root, '.tc[data-offer] [data-act="accept"]'));
    expect(o.statuses).toEqual(['Not done: Boom']);
    expect($(root, '.tc[data-offer]').dataset.state).toBe('open');
    expect(onDeal<HTMLButtonElement>(root, 'accept')[0]!.disabled).toBe(false);
  });

  it('a line said on the same stamp in an earlier season is not re-asked with today\'s facts', () => {
    const o = open('offer');
    const st = o.handler.state()!;
    const m = st.talk!.messages.filter((x) => x.kind === 'offer').at(-1)!;
    const stamped = { ...m, k: `trade|${tradeStamp(st)}|offer|${m.id}` };
    delete (stamped as { ai?: string }).ai;
    const now = gmFactsOf(st, { ...stamped, date: talkToday(st) });
    expect(now).not.toBeNull();
    expect(now!.direction).not.toBeNull();
    const old = gmFactsOf(st, { ...stamped, date: `${Number(talkToday(st).slice(0, 4)) - 1}${talkToday(st).slice(4)}` });
    expect(old!.direction).toBeNull();
    expect(old!.needs).toEqual([]);
    const summer = gmFactsOf(st, { ...stamped, date: talkToday(st), off: true });
    expect(summer!.direction).toBeNull();
  });

  it('a redraw keeps the inner scroll of On other blocks and the focus', async () => {
    const o = open('start');
    const root = await tradesAt(o);
    const list = $(root, '.tr-others .tr-scroll');
    list.scrollTop = 150;
    expect(list.scrollTop).toBe(150);
    const rows = $$(list, '.tr-row');
    await click(rows[5]!);
    expect($(root, '.tr-others .tr-scroll').scrollTop).toBe(150);
    // Focus goes back to the same control.
    await click(act(root, 'retention')[0]!);
    slide(act<HTMLInputElement>(root, 'keep')[0]!, 10);
    await flush();
    const more = act(root, 'keep-more')[0]!;
    more.focus();
    await click(more);
    const again = act(root, 'keep-more')[0]!;
    expect(again).not.toBe(more);
    expect(document.activeElement).toBe(again);
  });

  it('Accept with the window closed and an offer still listed: off, the words show, no command is sent, in Trades and in Talk', async () => {
    // The offers lapse when the engine's day runs with the window shut, so a listed offer in a closed window is made by putting one into the closed save.
    const j = JSON.parse(saves.closed!);
    const src = JSON.parse(saves.offer!).trade.offers[0];
    j.trade.offers = [{ ...src, until: j.day + 3 }];
    saves.heldClosed = JSON.stringify(j);
    const o = open('heldClosed');
    const v = trades(o, null);
    expect(v.open).toBe(false);
    expect(v.offers.length).toBeGreaterThan(0);
    const offer = v.offers[0]!;
    const root = await tradesAt(o, ['offer', String(offer.id)]);
    expect(text($(root, '[data-problem]'))).toBe('Window closed');
    expect(onDeal<HTMLButtonElement>(root, 'accept')[0]!.disabled).toBe(true);
    await click(onDeal(root, 'accept')[0]!);
    expect(commands(o, 'answerOffer')).toHaveLength(0);
    const t = await page(talkPage, o.app, [`gm:${offer.from}`]);
    const card = $(t, '.tc[data-offer]');
    const btn = $<HTMLButtonElement>(card, '[data-act="accept"]');
    expect(btn.disabled).toBe(true);
    expect(text($(card, '.tc-shut'))).toBe('Window closed');
    await click(btn);
    expect(commands(o, 'answerOffer')).toHaveLength(0);
  }, 120000);

  it('Load on a counter card puts the sides the right way round', async () => {
    const d = noDeal('start', true);
    const c = open('start');
    const reply = c.call<TradeReply>({ type: 'proposeTrade', deal: d });
    const root = await page(talkPage, c.app, [`gm:${d.to}`]);
    const last = $$(root, '.tl').at(-1)!;
    await click($(last, '.tc [data-act="load"]'));
    expect(c.went).toEqual([`#/trades/${d.to}`]);
    const tp = await tradesAt(c, [d.to]);
    expect(mineBox(tp)).toHaveLength(d.gives.length + 1);
    expect(theirBox(tp)).toHaveLength(d.gets.length);
    expect(theirBox(tp).map((x) => x.dataset.key)).toEqual(d.gets.map(keyOf));
    expect(mineBox(tp).map((x) => x.dataset.key)).toContain(keyOf(reply.counter!.asset));
  });

  it('a hand-off does not survive a failed entry', async () => {
    const o = open('start');
    const theirs = trades(o, 'TOR').other!.players.find((p) => p.blocked === undefined)!;
    carryDeal(cardOf({ from: 'VAN', to: 'TOR', gives: [], gets: [theirs.asset] }), 'VAN');
    const bad = { ...o.app, client: { ...o.app.client, get: async () => { throw new Error('down'); } } } as unknown as App;
    const failed = await page(tradesPage, bad, []);
    expect(text(failed)).toContain('down');
    const fresh = await tradesAt(o);
    expect(theirBox(fresh)).toHaveLength(0);
  });
});

describe('Contracts after a trade with salary kept', () => {
  it('the worker\'s contracts view has the kept row', () => {
    const probe = rig();
    probe.call({ type: 'load', json: saves.start! });
    let made: R | null = null;
    for (const t of trades(probe, null).teams) {
      for (const man of trades(probe, t.id).other!.players.filter((p) => p.blocked === undefined).slice(0, 3)) {
        const mine = trades(probe, null).mine.players.filter((p) => p.blocked === undefined && p.value >= man.value).slice(-3);
        for (const give of mine) {
          const deal: Deal = { from: 'VAN', to: t.id, gives: [{ kind: 'player', id: idOf(give.asset), keep: 0.5 }], gets: [man.asset] };
          if (check(probe, deal).problem !== null) continue;
          const r = rig();
          r.call({ type: 'load', json: saves.start! });
          if (r.call<TradeReply>({ type: 'proposeTrade', deal }).yes === true) { made = r; break; }
        }
        if (made !== null) break;
      }
      if (made !== null) break;
    }
    expect(made).not.toBeNull();
    const view = made!.call<ContractsView>({ type: 'get', view: { kind: 'contracts' } });
    expect(view.dead.some((d) => d.kept)).toBe(true);
  }, 120000);
});

describe('final fixes', () => {
  it('a man\'s row on the deal follows the share kept that is chosen for him', async () => {
    const o = open('start');
    const man = trades(o, null).mine.players.filter((p) => p.blocked === undefined).sort((a, b) => b.value - a.value)[0]!;
    const plain = check(o, { from: 'VAN', to: 'TOR', gives: [man.asset], gets: [] }).rows.gives[0]!.value;
    const kept = check(o, { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: idOf(man.asset), keep: 0.5 }], gets: [] });
    expect(kept.rows.gives[0]!.value).not.toBe(plain);
    const root = await withDeal(o, { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: idOf(man.asset), keep: 0.5 }], gets: [] });
    expect(text($(mineBox(root)[0]!, '.dl-worth b'))).toBe(String(kept.rows.gives[0]!.value));
    expect(text($(root, '[data-give]'))).toBe(String(kept.give));
  });

  it('a contract that weighs on him is flagged in the view and marked on the row; a bargain is not', async () => {
    const o = open('start');
    const all = [...trades(o, null).mine.players, ...trades(o, 'TOR').other!.players];
    const over = all.find((p) => p.over === true && p.blocked === undefined);
    const fair = all.find((p) => p.over === undefined);
    expect(over).toBeDefined();
    expect(fair).toBeDefined();
    expect(Object.keys(fair!)).not.toContain('over');
    const overMine = trades(o, null).mine.players.find((p) => p.over === true);
    expect(overMine).toBeDefined();
    const root = await withDeal(o, { from: 'VAN', to: 'TOR', gives: [overMine!.asset], gets: [] });
    expect($$(mineBox(root)[0]!, '.tr-over')).toHaveLength(1);
    expect($(mineBox(root)[0]!, '.tr-over').getAttribute('aria-label')).toBe('Contract');
    expect($(mineBox(root)[0]!, '.tr-over').hasAttribute('title')).toBe(false);
    const root2 = await withDeal(open('start'), { from: 'VAN', to: 'TOR', gives: [trades(o, null).mine.players.find((p) => p.over === undefined)!.asset], gets: [] });
    expect($$(mineBox(root2)[0]!, '.tr-over')).toHaveLength(0);
  });

  it('Who are you moving lists the men of his message, not the whole block', async () => {
    const o = open('start');
    const team = trades(o, null).blocks[0]!.team;
    const root = await tradesAt(o, [team]);
    await click(act(root, 'moving')[0]!);
    const gm = trades(o, team).other!.gm!;
    const line = thread(o, gm.id).lines.filter((l) => l.kind === 'moving').at(-1)!;
    const men = $$(root, '.tr-men li');
    expect(men).toHaveLength(line.men!.length);
    expect(men.map((m) => text($(m, 'b')))).toEqual(line.men!.map((m) => m.name));
  });

  it('a package card whose piece has moved shows no Load, in Talk', async () => {
    const o = open('start');
    const pk = package1(o);
    const fresh = thread(o, trades(o, pk.team).other!.gm!.id);
    const cardOf1 = fresh.lines.filter((l) => l.kind === 'packages').at(-1)!.cards![0]!;
    expect(cardOf1.stale).toBeUndefined();
    const mine = cardOf1.deal.gives[0]!;
    const to = trades(o, null).teams.map((t) => t.id).filter((t) => t !== pk.team);
    let sent = false;
    for (const t of to) {
      const gift: Deal = { from: 'VAN', to: t, gives: [mine], gets: [] };
      if (check(o, gift).problem !== null) continue;
      if (o.call<TradeReply>({ type: 'proposeTrade', deal: gift }).yes === true) { sent = true; break; }
    }
    expect(sent).toBe(true);
    const after = thread(o, trades(o, pk.team).other!.gm!.id).lines.filter((l) => l.kind === 'packages').at(-1)!.cards![0]!;
    expect(after.stale).toBe(true);
    const root = await page(talkPage, o.app, [`gm:${pk.team}`]);
    const cards = $$(root, '.tc[data-state]').length + $$(root, '.tc').length;
    expect(cards).toBeGreaterThan(0);
    const newest = $$(root, '.tl').filter((l) => l.querySelector('.tc') !== null).at(-1)!;
    expect($$(newest, '[data-act="load"]')).toHaveLength(0);
  });

  it('a delayed first pick does not win over the second', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['TOR']);
    const real = o.raw.client.get;
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    (o.raw.client as { get: unknown }).get = async (view: { kind: string; with?: string }) => { const r = await real(view); if (view.kind === 'trades' && view.with === 'CHI') await gate; return r; };
    pickTeam(root, 'CHI');
    pickTeam(root, 'EDM');
    await flush();
    release();
    await flush();
    expect(teamAt(root)).toBe('EDM');
    expect(root.querySelector('.tr-box.theirs .dl-needs :last-child')?.textContent ?? '').toBe(trades(o, 'EDM').other!.needs.join(' · '));
  });

  it('a failed team fetch puts the picker back on the team shown and says so', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['TOR']);
    const real = o.raw.client.get;
    (o.raw.client as { get: unknown }).get = async (view: { kind: string; with?: string }) => { if (view.kind === 'trades' && view.with === 'CHI') throw new Error('Down'); return real(view); };
    pickTeam(root, 'CHI');
    await flush();
    expect(teamAt(root)).toBe('TOR');
    expect(o.statuses).toEqual(['Not done: Down']);
  });

});
const v0 = (o: O): string => trades(o, null).blocks[0]!.team;

describe('follow-up', () => {
  it('keepScrolls puts back every list under one selector, not the first only', () => {
    const root = document.createElement('div');
    root.innerHTML = '<ul class="a"></ul><ul class="a"></ul>';
    const [x, y] = [...root.querySelectorAll<HTMLElement>('.a')];
    x!.scrollTop = 30; y!.scrollTop = 60;
    const restore = keepScrolls(root, ['.a']);
    root.innerHTML = '<ul class="a"></ul><ul class="a"></ul>';
    restore();
    expect([...root.querySelectorAll<HTMLElement>('.a')].map((e) => e.scrollTop)).toEqual([30, 60]);
  });

  it('a man the other team got by trade is marked not for sale in its list', () => {
    const o = open('start');
    const mine = trades(o, null).mine.players.filter((p) => p.blocked === undefined);
    let done: string | null = null;
    for (const t of trades(o, null).teams) {
      for (const man of mine.slice(0, 6)) {
        const gift: Deal = { from: 'VAN', to: t.id, gives: [man.asset], gets: [] };
        if (check(o, gift).problem !== null) continue;
        if (o.call<TradeReply>({ type: 'proposeTrade', deal: gift }).yes !== true) continue;
        const row = trades(o, t.id).other!.players.find((p) => idOf(p.asset) === idOf(man.asset))!;
        expect(row.blocked).toBe('Not for sale');
        done = t.id;
        break;
      }
      if (done !== null) break;
    }
    expect(done).not.toBeNull();
  });

  it('a card with a piece that has moved is stale, in an open window and a shut one; a good one is not', () => {
    for (const key of ['start', 'closed']) {
      const o = open(key);
      const st = o.handler.state()!;
      const man = st.clubs.find((c) => c.id === 'TOR')!.players[0]!;
      const mineMan = st.clubs.find((c) => c.id === 'VAN')!.players[0]!;
      expect(cardOfDeal(st, { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: man.id }], gets: [] }).stale).toBe(true);
      expect(cardOfDeal(st, { from: 'VAN', to: 'TOR', gives: [{ kind: 'player', id: mineMan.id }], gets: [{ kind: 'player', id: man.id }] }).stale).toBeUndefined();
    }
  });
});

describe('names are links', () => {
  /** A team with a prospect to ask for, and a man of its to ask for. */
  const withProspect = (o: O): { team: string; prospect: Asset; man: Asset; pickA: Asset } => {
    for (const t of trades(o, null).teams) {
      const v = trades(o, t.id);
      if (v.other!.prospects.length > 0) return { team: t.id, prospect: v.other!.prospects[0]!.asset, man: v.other!.players.find((p) => p.blocked === undefined)!.asset, pickA: v.mine.picks[0]!.asset };
    }
    throw new Error('no team with a prospect');
  };

  it('a piece in the box: a man and a prospect are links to their pages, a pick is not', async () => {
    const o = open('start');
    const w = withProspect(o);
    const mineRow = trades(o, null).mine.players[0]!;
    const root = await withDeal(o, { from: 'VAN', to: w.team, gives: [mineRow.asset, w.pickA], gets: [w.prospect, w.man] });
    const mine = mineBox(root), theirs = theirBox(root);
    const a0 = $<HTMLAnchorElement>(mine[0]!, 'a.plink');
    expect(a0.getAttribute('href')).toBe(`#/player/${idOf(mineRow.asset)}`);
    expect(a0.textContent).toBe(mineRow.text);
    expect($$(mine[1]!, 'a')).toHaveLength(0);
    expect($(theirs[0]!, 'a.plink').getAttribute('href')).toBe(`#/prospect/${idOf(w.prospect)}`);
    expect($(theirs[1]!, 'a.plink').getAttribute('href')).toBe(`#/player/${idOf(w.man)}`);
  });

  it('an Add page row: the name is a link apart from the tick, a pick has no link, and the tick adds him', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-mine')[0]!);
    const man = trades(o, null).mine.players[2]!;
    const box = act(root, 'add-mine').find((b) => b.dataset.id === keyOf(man.asset))!;
    const a = $<HTMLAnchorElement>(box.closest('li')!, 'a.plink');
    expect(a.getAttribute('href')).toBe(`#/player/${idOf(man.asset)}`);
    expect(a.textContent).toBe(man.text);
    expect(a.contains(box)).toBe(false);
    const pickBox = $$(root, '[data-act="add-mine"][data-id^="k:"]')[0]!;
    expect($$(pickBox.closest('li')!, 'a')).toHaveLength(0);
    await click(box);
    await click(act(root, 'add-done')[0]!);
    expect(mineBox(root)).toHaveLength(1);
  });

  it('an Add page row with a name: the link holds the whole name and nothing else repeats it; the link does not tick him, the tick does', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-theirs')[0]!);
    const man = trades(o, 'TOR').other!.players.find((p) => p.blocked === undefined)!;
    const box = act<HTMLInputElement>(root, 'add-theirs').find((b) => b.dataset.id === keyOf(man.asset))!;
    const li = box.closest('li')!;
    const a = $<HTMLAnchorElement>(li, 'a.plink');
    expect(a.textContent).toBe(man.text);
    expect(box.getAttribute('aria-label')).toBe(`Add ${man.text}`);
    expect(text(li).split(man.text)).toHaveLength(2);
    await click(a);
    expect(box.checked).toBe(false);
    await click(box);
    await click(act(root, 'add-done')[0]!);
    expect(theirBox(root)).toHaveLength(1);
  });

  it("the block, the block picker and another team's block: names link, the buttons still work", async () => {
    const o = open('start');
    const v = trades(o, null);
    const root = await tradesAt(o);
    const b = v.blocks[0]!;
    const other = $(root, `.tr-others [data-act="load"][data-block="${b.id}"]`);
    const link = $<HTMLAnchorElement>(other.closest('li')!, 'a.plink');
    expect(link.getAttribute('href')).toBe(`#/player/${b.id}`);
    expect(link.textContent).toBe(b.name);
    expect(link.closest('button')).toBeNull();
    expect($$(root, '.tr-others .tr-list > li').every((li) => li.querySelector('a.plink') !== null)).toBe(true);
    await click(act(root, 'block-add')[0]!);
    const man = v.mine.players[3]!;
    const cand = act(root, 'add-block').find((x) => x.dataset.id === keyOf(man.asset))!;
    expect($(cand.closest('li')!, 'a.plink').getAttribute('href')).toBe(`#/player/${idOf(man.asset)}`);
    await click(cand);
    await click(act(root, 'add-done')[0]!);
    expect($(root, '.tr-block-row a.plink').getAttribute('href')).toBe(`#/player/${idOf(man.asset)}`);
    await click($(root, `.tr-others [data-act="load"][data-block="${b.id}"]`));
    expect(teamAt(root)).toBe(b.team);
    expect(theirBox(root)).toHaveLength(1);
  });

  it("an offer's card in Talk, a package and a counter name their men as links", async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await page(talkPage, o.app, [`gm:${offer.from}`]);
    const card = $(root, '.tc[data-offer]');
    const all = [...offer.card.deal.gives, ...offer.card.deal.gets];
    const men = all.filter((a) => a.kind !== 'pick');
    expect(men.length).toBeGreaterThan(0);
    expect($$(card, '.tc-lines a.plink').map((a) => a.getAttribute('href'))).toEqual(men.map((a) => (a.kind === 'player' ? `#/player/${idOf(a)}` : `#/prospect/${idOf(a)}`)));
    expect($$(card, '.tc-lines li').filter((l) => l.querySelector('a') === null)).toHaveLength(all.length - men.length);

    const probe = open('start');
    const { team, asked } = package1(probe);
    const p = open('start');
    const page2 = await tradesAt(p, [team]);
    await click(act(page2, 'add-theirs')[0]!);
    await click($$(page2, '[data-act="add-theirs"][data-id]').find((b) => b.dataset.id === `p:${asked}`)!);
    await click(act(page2, 'add-done')[0]!);
    await click(act(page2, 'ask')[0]!);
    expect($$(page2, '.tr-packages .tc-lines a.plink').length).toBeGreaterThan(0);

    const d = noDeal('start', true);
    const c = open('start');
    const page3 = await withDeal(c, d);
    await click(act(page3, 'propose')[0]!);
    const reply = open('start').call<TradeReply>({ type: 'proposeTrade', deal: d });
    expect($$(page3, '.tr-counter a.plink')).toHaveLength(reply.counter!.asset.kind === 'pick' ? 0 : 1);
  });
});

describe('the deal is kept', () => {
  const build = async (o: O) => {
    const v = trades(o, 'TOR');
    const mine = v.mine.players.find((p) => p.blocked === undefined)!;
    const theirs = v.other!.players.find((p) => p.blocked === undefined)!;
    const root = await tradesAt(o, ['TOR']);
    await click(act(root, 'add-mine')[0]!);
    await click($$(root, '[data-act="add-mine"][data-id]').find((b) => b.dataset.id === keyOf(mine.asset))!);
    await click(act(root, 'add-done')[0]!);
    await click(act(root, 'add-theirs')[0]!);
    await click($$(root, '[data-act="add-theirs"][data-id]').find((b) => b.dataset.id === keyOf(theirs.asset))!);
    await click(act(root, 'add-done')[0]!);
    await click($(root, '.tr-box.mine [data-act="retention"]'));
    slide($(root, '.tr-box.mine [data-act="keep"]'), 25);
    await flush();
    return { root, mine, theirs };
  };
  const teamOf = (root: HTMLElement) => teamAt(root);

  it('coming back to #/trades puts the team, the pieces and the kept share back and asks for the check', async () => {
    const o = open('start');
    const { mine, theirs } = await build(o);
    const before = o.asked.filter((a) => a.kind === 'dealCheck').length;
    const again = await tradesAt(o);
    expect(teamOf(again)).toBe('TOR');
    expect(mineBox(again).map((l) => l.dataset.key)).toEqual([keyOf(mine.asset)]);
    expect(theirBox(again).map((l) => l.dataset.key)).toEqual([keyOf(theirs.asset)]);
    expect(keepAt(again)).toBe('25');
    expect(o.asked.filter((a) => a.kind === 'dealCheck').length).toBe(before + 1);
    expect(text($(again, '[data-get]'))).not.toBe('0');
  });

  it('Clear drops it; a team in the address, a new game or a hand-off wins over it', async () => {
    const o = open('start');
    const { root } = await build(o);
    await click(act(root, 'clear')[0]!);
    const cleared = await tradesAt(o);
    expect(teamOf(cleared)).toBe('');
    expect($$(cleared, '.tr-asset')).toHaveLength(0);

    const p = open('start');
    await build(p);
    const other = await tradesAt(p, ['CHI']);
    expect(teamOf(other)).toBe('CHI');
    expect($$(other, '.tr-asset')).toHaveLength(0);

    const q = open('start');
    await build(q);
    q.raw.summary = { ...q.raw.summary!, seed: 99 };
    const fresh = await tradesAt(q);
    expect($$(fresh, '.tr-asset')).toHaveLength(0);

    const r = open('start');
    await build(r);
    const man = trades(r, null).mine.players[1]!.asset;
    const handed = await withDeal(r, { from: 'VAN', to: 'CHI', gives: [man], gets: [] });
    expect(teamOf(handed)).toBe('CHI');
    expect(mineBox(handed)).toHaveLength(1);
    expect(theirBox(handed)).toHaveLength(0);
  });

  it('a proposal he takes drops it; so does declining the loaded offer; a new game or a load in the client does too', async () => {
    const probe = open('start');
    const { deal } = package1(probe);
    const o = open('start');
    await click(act(await withDeal(o, deal), 'propose')[0]!);
    expect($$(await tradesAt(o), '.tr-asset')).toHaveLength(0);

    const d = open('offer');
    const offer = trades(d, null).offers[0]!;
    const root = await tradesAt(d, ['offer', String(offer.id)]);
    expect(onDeal(root, 'decline')).toHaveLength(1);
    await click(onDeal(root, 'decline')[0]!);
    const back = await tradesAt(d);
    expect(teamOf(back)).toBe('');
    expect($$(back, '.tr-asset')).toHaveLength(0);
  });

  it('the address of the draft\'s own team, or of the offer it was worked from, restores it; another team or offer does not', async () => {
    const o = open('start');
    const { mine, theirs } = await build(o);
    const same = await tradesAt(o, ['TOR']);
    expect(teamOf(same)).toBe('TOR');
    expect(mineBox(same).map((l) => l.dataset.key)).toEqual([keyOf(mine.asset)]);
    expect(theirBox(same).map((l) => l.dataset.key)).toEqual([keyOf(theirs.asset)]);
    expect(keepAt(same)).toBe('25');
    const other = await tradesAt(o, ['CHI']);
    expect(teamOf(other)).toBe('CHI');
    expect($$(other, '.tr-asset')).toHaveLength(0);

    const p = open('offer');
    const offers = trades(p, null).offers;
    const offer = offers[0]!;
    const loadedPage = await tradesAt(p, ['offer', String(offer.id)]);
    // He worked on it: one piece off his side.
    await click($(loadedPage, '.tr-box.mine [data-act="remove"]'));
    const worked = mineBox(loadedPage).length;
    expect(worked).toBe(offer.card.deal.gets.length - 1);
    const back = await tradesAt(p, ['offer', String(offer.id)]);
    expect(mineBox(back)).toHaveLength(worked);
    expect(teamOf(back)).toBe(offer.from);
    // Another offer's address loads that offer as sent.
    const q = open('offer');
    const qo = trades(q, null).offers[0]!;
    const fresh = await tradesAt(q, ['offer', String(qo.id)]);
    await click($(fresh, '.tr-box.mine [data-act="remove"]'));
    // The draft was worked from another offer: this offer's address loads this offer as sent, not the draft.
    const gameKey = `VAN|${q.app.summary!.seed}|${q.app.summary!.season}`;
    const d = readTradeDraft(q.app, gameKey)!;
    expect(d.origin).toBe(qo.id);
    saveTradeDraft(q.app, gameKey, { ...d, origin: qo.id + 1 });
    const sent = await tradesAt(q, ['offer', String(qo.id)]);
    expect(mineBox(sent)).toHaveLength(qo.card.deal.gets.length);
    expect(theirBox(sent)).toHaveLength(qo.card.deal.gives.length);
  });

  it('the address follows the team the page shows (no navigation); an offer worked on keeps its own address until another team is picked', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['ANA']);
    pickTeam(root, 'CHI');
    await flush();
    expect(o.replaced.at(-1)).toBe('#/trades/CHI');
    expect(o.went).toEqual([]);
    const viewsBefore = o.asked.filter((a) => a.kind === 'trades').length;
    const again = await tradesAt(o, ['CHI']);
    expect(teamOf(again)).toBe('CHI');
    expect(o.asked.filter((a) => a.kind === 'trades').length).toBe(viewsBefore + 2);

    const p = open('offer');
    const offer = trades(p, null).offers[0]!;
    const r2 = await tradesAt(p, ['offer', String(offer.id)]);
    await click($(r2, '.tr-box.mine [data-act="remove"]'));
    expect(p.replaced.at(-1)).toBe(`#/trades/offer/${offer.id}`);
    pickTeam(r2, offer.from === 'CHI' ? 'TOR' : 'CHI');
    await flush();
    expect(p.replaced.at(-1)).toBe(`#/trades/${offer.from === 'CHI' ? 'TOR' : 'CHI'}`);
  });

  it('after Clear, an Accept, a Decline or a Propose that went through, the address is the team\'s, and the next change does not bring the offer\'s back', async () => {
    const addMine = async (o: O, root: HTMLElement) => {
      const man = trades(o, null).mine.players.find((p) => p.blocked === undefined && !mineBox(root).some((l) => l.dataset.key === keyOf(p.asset)))!;
      await click(act(root, 'add-mine')[0]!);
      await click($$(root, '[data-act="add-mine"][data-id]').find((b) => b.dataset.id === keyOf(man.asset))!);
      await click(act(root, 'add-done')[0]!);
    };
    for (const how of ['clear', 'accept', 'decline', 'propose'] as const) {
      const o = open('offer');
      const offer = trades(o, null).offers[0]!;
      const root = await tradesAt(o, ['offer', String(offer.id)]);
      if (how === 'propose') {
        // Less for him: the other team takes it.
        await click($(root, '.tr-box.theirs [data-act="remove"]'));
        expect(o.replaced.at(-1)).toBe(`#/trades/offer/${offer.id}`);
        await click(act(root, 'propose')[0]!);
        expect(commands(o, 'proposeTrade')).toHaveLength(1);
        expect(mineBox(root).length + theirBox(root).length).toBe(0);
      } else {
        if (how === 'clear') await click($(root, '.tr-box.mine [data-act="remove"]'));
        await click(onDeal(root, how)[0]!);
      }
      expect(o.replaced.at(-1), how).toBe(`#/trades/${offer.from}`);
      await addMine(o, root);
      expect(mineBox(root).length, how).toBeGreaterThan(0);
      expect(o.replaced.at(-1), how).toBe(`#/trades/${offer.from}`);
    }
  });

  it('an offer accepted drops it', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await tradesAt(o, ['offer', String(offer.id)]);
    expect(mineBox(root).length + theirBox(root).length).toBeGreaterThan(0);
    await click(onDeal(root, 'accept')[0]!);
    expect(commands(o, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: true }]);
    const back = await tradesAt(o);
    expect(teamOf(back)).toBe('');
    expect($$(back, '.tr-asset')).toHaveLength(0);
  });
});

it.each([
  { picker: 'Find', args: ['find'], selector: '.tr-add-name a[href^="#/prospect/"]' },
  { picker: 'Add', args: ['add', 'mine'], selector: '.tr-add-name a[href^="#/player/"]' },
  { picker: 'Offers', args: ['offers'], selector: '.of-card a.plink' },
])('$picker restores page scroll after attaching the page on return from a profile', async ({ args, selector }) => {
  const o = open(args[0] === 'offers' ? 'offer' : 'start');
  const root = await tradesAt(o, args);
  const visit = (panel: HTMLElement) => {
    const link = $(panel, selector);
    link.addEventListener('click', e => e.preventDefault());
    vi.stubGlobal('scrollY', 1280);
    link.click();
    vi.stubGlobal('scrollY', 0);
  };
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    visit(root);
    const back = document.createElement('div');
    await tradesPage(o.app, back, args);
    expect(scroll).not.toHaveBeenCalled();
    document.body.replaceChildren(back);
    await new Promise(requestAnimationFrame);
    expect(scroll).toHaveBeenCalledWith(0, 1280);

    scroll.mockClear();
    visit(back);
    o.app.setSummary({ ...o.app.summary! });
    await tradesAt(o, args);
    await new Promise(requestAnimationFrame);
    expect(scroll).not.toHaveBeenCalled();
  } finally {
    scroll.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('positions the inspected offer after the router attaches the returning page', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['find']);
  const star = trades(o, null).mine.players[0]!;
  await click(act(root, 'find-pick').find(b => b.dataset.id === keyOf(star.asset))!);
  await click(act(root, 'find')[0]!);
  const offer = $$(root, '.tr-found > li')[1]!;
  const link = $(offer, 'a.plink');
  link.addEventListener('click', e => e.preventDefault());
  link.click();

  // boot.route awaits the page before appending it. jsdom has no layout.
  const back = document.createElement('div');
  await tradesPage(o.app, back, ['find']);
  const track = $(back, '.tr-found');
  Object.defineProperty(track, 'clientWidth', { get: () => track.isConnected ? 332 : 0 });
  track.scrollTo = (options: ScrollToOptions | number = {}) => {
    track.scrollLeft = typeof options === 'number' ? options : options.left ?? 0;
  };
  document.body.replaceChildren(back);
  await new Promise(requestAnimationFrame);
  expect(track.scrollLeft).toBe(332);
  expect(text(track.children[track.scrollLeft / track.clientWidth]!)).toBe(text(offer));
  expect(document.activeElement).toBe(track);
});

it('Find keeps a filtered package and the inspected offer across a profile, but not a changed game', async () => {
  const o = open('start');
  const star = trades(o, null).mine.players[0]!;
  const root = await tradesAt(o, ['find']);
  const search = $<HTMLInputElement>(root, '.tr-find input[type=search]');
  search.value = star.text;
  search.dispatchEvent(new Event('input'));
  await click(act(root, 'find-pick').find(b => b.dataset.id === keyOf(star.asset))!);
  expect(root.querySelectorAll('.tr-package button:not(.tr-tray-keep)')).toHaveLength(1);
  await click(act(root, 'find')[0]!);
  const visit = (a: HTMLElement) => {
    a.addEventListener('click', e => e.preventDefault());
    a.click();
  };
  visit($($$(root, '.tr-found > li')[1]!, 'a.plink'));
  const back = await tradesAt(o, ['find']);
  expect($<HTMLInputElement>(back, '.tr-find input[type=search]').value).toBe(star.text);
  expect(text($(back, '.tr-found-at'))).toMatch(/^2 \/ /);
  expect(commands(o, 'findTrade')).toHaveLength(1);
  await click(act(back, 'found-close')[0]!);
  expect($$(back, '.tr-find input:checked')).toHaveLength(1);
  visit($(back, '.tr-find .tr-add-name a.plink'));
  o.app.setSummary({ ...o.app.summary! });
  const fresh = await tradesAt(o, ['find']);
  expect($$(fresh, '.tr-find input:checked')).toHaveLength(0);
  expect(fresh.querySelector('.tr-sheet')).toBeNull();
});

it('two Find draws during Back can both restore a mixed selection', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['find']);
  const boxes = act<HTMLInputElement>(root, 'find-pick');
  for (const kind of ['p:', 'k:']) await click(boxes.find(b => !b.disabled && b.dataset.id!.startsWith(kind))!);
  const link = $(root, '.tr-find .tr-add-name a.plink');
  link.addEventListener('click', e => e.preventDefault());
  link.click();
  const pages = await Promise.all([tradesAt(o, ['find']), tradesAt(o, ['find'])]);
  for (const p of pages) expect($$(p, '.tr-find input:checked')).toHaveLength(2);
  await click($(pages[1]!, '.tr-package button'));
  expect($$(await tradesAt(o, ['find']), '.tr-find input:checked')).toHaveLength(0);
});

it('block search keeps checked names through filtering and sorting', async () => {
  const root = await tradesAt(open('start'), ['add', 'block']);
  const search = $<HTMLInputElement>(root, '.tr-addpage input[type=search]');
  await click(act<HTMLInputElement>(root, 'add-block').find(b => !b.disabled)!);
  search.value = 'zzzzzz';
  search.dispatchEvent(new Event('input'));
  expect(text($(root, '.tr-addpage [role=status]'))).toBe('No matches');
  search.value = '';
  search.dispatchEvent(new Event('input'));
  await click($(root, '.tr-addpage [data-sort=value]'));
  expect($$(root, '.tr-addpage input:checked')).toHaveLength(1);
});

it('incoming offers show every asset from the user perspective before opening the deal', async () => {
  const o = open('offer');
  const offers = trades(o, null).offers;
  const root = await tradesAt(o, ['offers']);
  expect(offers.length).toBeGreaterThan(0);
  for (const offer of offers) {
    const sides = $$($(root, `.of-card[data-offer="${offer.id}"]`), '.of-side');
    expect(sides.map(side => text($(side, '.of-side-head span')))).toEqual(['You get', 'You send']);
    expect(sides.map(side => $$(side, 'li > span:first-child').map(text)))
      .toEqual([offer.card.gives, offer.card.gets].map(lines => lines.length ? lines : []));
  }
});

it('Find can reorder picks without losing the chosen pick', async () => {
  const root = await tradesAt(open('start'), ['find']);
  await click($(root, '[data-chip="Picks"]'));
  const boxes = () => act<HTMLInputElement>(root, 'find-pick');
  const first = boxes().find(b => !b.disabled)!;
  await click(first);
  const ids = () => boxes().map(b => b.dataset.id);
  const before = ids();
  await click($(root, '.tr-find [data-sort=value]'));
  expect(ids()).not.toEqual(before);
  expect(boxes().find(b => b.checked)?.dataset.id).toBe(first.dataset.id);
  await click($(root, '.tr-find [data-sort=name]'));
  const names = $$(root, '.tr-find .tr-add-name').map(text);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
});

// The goalies stand in a list of their own under the skaters: each list is in the chosen order.
const net = (b: TradesView['blocks'][number]): boolean => b.row.player!.pos === 'G';
const inLists = <T,>(blocks: TradesView['blocks'], of: (b: TradesView['blocks'][number]) => T, by: (a: T, b: T) => number): T[] =>
  [blocks.filter((b) => !net(b)), blocks.filter(net)].flatMap((list) => list.map(of).sort(by));

it('sorts rival listings by player and keeps that order when filtering by team', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['blocks']);
  const blocks = trades(o, null).blocks;
  const names = () => $$(root, '.tr-others a.plink').map(text);
  const az = (a: string, b: string) => a.localeCompare(b);
  await click($(root, '.tr-others [data-metric=name]'));
  expect(names()).toEqual(inLists(blocks, b => b.name, az));
  const team = blocks[0]!.team;
  pickTeam(root, team, 'block-team');
  expect(names()).toEqual(inLists(blocks.filter(b => b.team === team), b => b.name, az));
});

describe('Find a trade for another team’s assets', () => {
  const choose = async (root: HTMLElement, team: string) => {
    pickTeam(root, team, 'find-team');
    await flush();
  };

  it('previews a rival player without asking the GM and loads payment on our side after inspecting a profile', async () => {
    const { team, deal, asked } = package1(open('start'));
    const o = open('start');
    const root = await tradesAt(o, ['find']);
    await choose(root, team);
    const box = act<HTMLInputElement>(root, 'find-pick').find(b => b.dataset.id === 'p:' + asked)!;
    await click(box.closest('li')!);
    expect(box.checked).toBe(true);
    await click(act(root, 'find')[0]!);
    const card = $(root, '.tr-found > li');
    expect(card.dataset.team).toBe(team);
    const link = $(card, 'a.plink');
    link.addEventListener('click', e => e.preventDefault());
    link.click();
    const back = await tradesAt(o, ['find']);
    expect(teamAt(back, 'find-team')).toBe(team);
    expect($<HTMLInputElement>(back, '.tr-find input:checked').dataset.id).toBe('p:' + asked);
    await click($(back, '.tr-found [data-act="load"]'));
    expect(theirBox(back).map(row => row.dataset.key)).toEqual(['p:' + asked]);
    expect(mineBox(back).map(row => row.dataset.key).sort()).toEqual(deal.gives.map(keyOf).sort());
    expect(o.sent).toHaveLength(0);
  });

  it('searches a rival pick with its original owner intact and clears the selection when returning to our team', async () => {
    const o = open('start');
    const team = 'TOR';
    const view = trades(o, team);
    const picks = view.other!.picks;
    const target = picks.find(p => p.asset.kind === 'pick' && p.asset.original !== team) ?? picks[0]!;
    const root = await tradesAt(o, ['find']);
    await choose(root, team);
    const boxes = act<HTMLInputElement>(root, 'find-pick');
    expect(boxes.map(b => b.dataset.id).sort()).toEqual(rowsOf(view).map(r => keyOf(r.asset)).sort());
    await click(boxes.find(b => b.dataset.id === keyOf(target.asset))!);
    await click(act(root, 'find')[0]!);
    expect(o.asked).toContainEqual({ kind: 'tradeTargets', team, assets: [target.asset] });
    const result = $(root, '.tr-found > li');
    expect(result.dataset.team).toBe(team);
    await click($(result, '[data-act="load"]'));
    expect(theirBox(root).map(row => row.dataset.key)).toEqual([keyOf(target.asset)]);
    expect(mineBox(root).length).toBeGreaterThan(0);
    await click($(root, '[data-tab="find"]'));
    await choose(root, 'VAN');
    expect($$(root, '.tr-find input:checked')).toHaveLength(0);
    expect(act<HTMLButtonElement>(root, 'find')[0]!.disabled).toBe(true);
    expect(o.sent).toHaveLength(0);
  });
});

it('rejects unavailable or duplicate targets without changing the league', async () => {
  const o = open('start');
  const team = 'TOR';
  const view = trades(o, team);
  const pick = view.other!.picks[0]!.asset;
  const blocked = view.other!.players.find(p => p.blocked !== undefined)!;
  const save = () => o.call<string>({ type: 'get', view: { kind: 'save' } });
  const before = save();
  for (const assets of [[pick, pick], [view.mine.picks[0]!.asset], [blocked.asset, pick]]) {
    const result = await o.app.client.get({ kind: 'tradeTargets', team, assets });
    expect(result.cards).toHaveLength(0);
  }
  expect(save() === before).toBe(true);
});

it('starts with teams together, and sorts the block numerically in both directions', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['blocks']);
  const blocks = trades(o, null).blocks;
  const rows = () => $$(root, '.tr-others button[data-block]').map(b => blocks.find(e => e.id === b.dataset.block)!);
  for (const list of [rows().filter(b => !net(b)), rows().filter(net)]) {
    const teams = list.map(r => r.team);
    expect(teams.filter((t, i) => !i || t !== teams[i - 1])).toEqual([...new Set(teams)]);
  }
  await click($(root, '.tr-others [data-metric=age]'));
  const ages = () => rows().map(b => b.row.player!.age);
  expect(ages()).toEqual(inLists(blocks, b => b.row.player!.age, (a, b) => b - a));
  await click($(root, '.tr-others [data-metric=age]'));
  expect(ages()).toEqual(inLists(blocks, b => b.row.player!.age, (a, b) => a - b));
});

it('taps on a stat or crest toggle the player once and leave profile links and locks independent', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['find']);
  pickTeam(root, 'TOR', 'find-team');
  await flush();
  const row = $(root, '.tr-find li.tr-add-row:not(.locked)');
  const box = $<HTMLInputElement>(row,'input');
  await click($(row, '.tr-col-age'));
  expect(box.checked).toBe(true);
  await click($(row, '.tr-portrait'));
  expect(box.checked).toBe(false);
  // The empty part of the name column belongs to the row, even beside a wrapped link.
  const title = $(row, '.tr-add-title');
  expect($(title, 'a.plink')).toBe($(row, 'a.plink'));
  await click(title);
  expect(box.checked).toBe(true);
  await click(title);
  expect(box.checked).toBe(false);
  const link = $(row,'a.plink');
  link.addEventListener('click', e => e.preventDefault());
  await click(link);
  expect(box.checked).toBe(false);
  const locked = $(root, '.tr-find li.locked');
  await click(locked);
  expect($<HTMLInputElement>(locked, 'input').checked).toBe(false);
});

it('keeps the tapped player in place when the selected assets change height', async () => {
  const root = await tradesAt(open('start'), ['find']);
  const row = $(root, '.tr-find li.tr-add-row:not(.locked)');
  const box = $<HTMLInputElement>(row, 'input');
  const strip = $(root, '.tr-find .tr-package');
  const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  try {
    // jsdom has no layout. Only the first selection adds a row above the list.
    box.getBoundingClientRect = () => new DOMRect(0, strip.childElementCount ? 354 : 300, 18, 18);
    await click($(row, '.tr-add-title'));
    expect(scroll.mock.calls).toEqual([[0, 54]]);
    await click($(row, '.tr-portrait'));
    expect(scroll.mock.calls).toEqual([[0, 54], [0, -54]]);
  } finally {
    scroll.mockRestore();
  }
});

it('a two-wing player stays selected across position filters and only appears once', async () => {
  const root = await tradesAt(open('start'), ['find']);
  const player = '.tr-find li[data-key="p:8478444"]';
  const box = () => $<HTMLInputElement>(root, player + ' input');
  expect($(root, player + ' .tr-col-pos').textContent).toBe('RW/LW');
  await click($(root, '[data-chip="LW"]'));
  await click($(root, player + ' .tr-col-pos'));
  expect(box().checked).toBe(true);
  await click($(root, '[data-chip="C"]'));
  expect($$(root, player)).toHaveLength(0);
  await click($(root, '[data-chip="RW"]'));
  expect(box().checked).toBe(true);
  await click($(root, '[data-chip="All"]'));
  expect($$(root, player)).toHaveLength(1);
  expect(box().checked).toBe(true);
});

it('Trade block headings sort the displayed ratings and a profile visit keeps the filters', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['blocks']);
  const sortOf = (page: ParentNode) => page.querySelector<HTMLElement>('.tr-others .tr-market-head [aria-pressed=true]')?.dataset.metric;
  const search = '.tr-others input[type=search]';
  const ratings = () => $$(root, '.tr-others .tr-market-stats strong').map(el => Number(el.lastChild!.textContent));
  const ovr = $(root, '.tr-others [data-metric=ovr]');
  await click(ovr);
  expect(sortOf(root)).toBe('ovr');
  const listed = trades(o, null).blocks;
  expect(ratings()).toEqual(inLists(listed, b => b.row.player!.ovr, (a, b) => b - a));
  await click(ovr);
  expect(ratings()).toEqual(inLists(listed, b => b.row.player!.ovr, (a, b) => a - b));
  const player = trades(o, null).blocks[0]!;
  pickTeam(root, player.team, 'block-team');
  const input = $<HTMLInputElement>(root, search);
  input.value = player.name;
  input.dispatchEvent(new Event('input'));
  const visit = (page: HTMLElement) => {
    const link = $(page, '.tr-others a.plink');
    link.addEventListener('click', e => e.preventDefault());
    link.click();
  };
  visit(root);
  const back = await tradesAt(o, ['blocks']);
  expect($<HTMLInputElement>(back, search).value).toBe(player.name);
  expect(teamAt(back, 'block-team')).toBe(player.team);
  expect(sortOf(back)).toBe('ovr');
  expect($(back, '.tr-others [data-metric=ovr]').title).toBe('Ascending');
  expect($$(back, '.tr-others a.plink').map(text)).toEqual([player.name]);
  expect(o.sent).toEqual([]);
  visit(back);
  o.app.setSummary({ ...o.app.summary! });
  const fresh = await tradesAt(o, ['blocks']);
  expect($<HTMLInputElement>(fresh, search).value).toBe('');
  expect(sortOf(fresh)).toBe('team');
});

describe('comparing packages', () => {
  it('restores separate Details and Compare all scroll positions after inspecting a pick’s original team', async () => {
    const o = open('start');
    const root = await tradesAt(o, ['find']);
    const player = trades(o, null).mine.players.find(r => r.text === 'Tom Willander')!;
    for (const key of [keyOf(player.asset), 'k:2027:1:VAN']) {
      await click(act(root, 'find-pick').find(b => b.dataset.id === key)!);
    }
    await click($(root, '.tr-find-retain [data-act="retention"]'));
    slide($(root, '.tr-tray [data-act="keep"]'), 50);
    await click(act(root, 'find')[0]!);
    await click(act(root, 'compare')[0]!);
    const quotes = $$(root, '.tr-compare > li').map(text);
    $(root, '.tr-compare').scrollTop = 344;
    await click(act(root, 'compare')[0]!);
    $(root, '.tr-found .tc-cols').scrollTop = 42;
    await click(act(root, 'found-next')[0]!);
    const offer = $$(root, '.tr-found > li')[1]!;
    $(offer, '.tc-cols').scrollTop = 96;
    await click($(offer, '.tr-pick-team'));
    expect(o.went.at(-1)).toBe('#/club/VAN');

    const back = document.createElement('div');
    await tradesPage(o.app, back, ['find']);
    document.body.replaceChildren(back);
    await new Promise(requestAnimationFrame);
    expect(text($(back, '.tr-found-at'))).toMatch(/^2 \/ /);
    const details = $$(back, '.tr-found .tc-cols').map(el => el.scrollTop);
    await click(act(back, 'compare')[0]!);
    expect($$(back, '.tr-compare > li').map(text)).toEqual(quotes);
    expect(commands(o, 'findTrade')).toHaveLength(1);
    expect({ details, compare: $(back, '.tr-compare').scrollTop }).toEqual({
      details: [42, 96, ...quotes.slice(2).map(() => 0)], compare: 344,
    });
    await click(act(back, 'compare')[0]!);
    expect($$(back, '.tr-found .tc-cols').map(el => el.scrollTop)).toEqual(details);
    await click(act(back, 'found-close')[0]!);
    await click(act(back, 'find')[0]!);
    expect($$(back, '.tr-found .tc-cols').map(el => el.scrollTop)).toEqual(quotes.map(() => 0));
    await click(act(back, 'compare')[0]!);
    expect($(back, '.tr-compare').scrollTop).toBe(0);
  });

  it('loads a retained draft from all Find results without sending it', async () => {
    const o = open('start');
    const star = trades(o, null).mine.players[0]!;
    const root = await tradesAt(o, ['find']);
    await click(act(root, 'find-pick').find(b => b.dataset.id === keyOf(star.asset))!);
    await click($(root, '.tr-find-retain [data-act="retention"]'));
    slide($(root, '.tr-tray [data-act="keep"]'), 50);
    await click(act(root, 'find')[0]!);
    const count = $$(root, '.tr-found > li').length;
    expect(count).toBeGreaterThan(1);
    await click(act(root, 'compare')[0]!);
    expect($$(root, '.tr-compare > li')).toHaveLength(count);
    const first = $(root, '.tr-compare > li');
    const [back, out] = $$(first, '.tr-compare-side');
    expect(text(out!).match(/50% retained/g)).toHaveLength(1);
    // Load the draft and compare with the builder's live valuation, including retention.
    const displayed = [back!, out!].map(side => ({
      total: text($(side, '.tr-compare-sum')),
      pieces: $$(side, '.tr-compare-value').map(text),
    }));
    const net = text($(first, '.tr-compare-net'));
    await click($(root, '.tr-compare [data-act="load"]'));
    expect(keepAt(root)).toBe('50');
    expect(displayed).toEqual([
      { total: text($(root, '[data-get]')), pieces: theirBox(root).map(row => text($(row, '.dl-worth b'))) },
      { total: text($(root, '[data-give]')), pieces: mineBox(root).map(row => text($(row, '.dl-worth b'))) },
    ]);
    expect(net).toBe('Net ' + (Number(displayed[0]!.total) - Number(displayed[1]!.total) > 0 ? '+' : '') +
      String(Number(displayed[0]!.total) - Number(displayed[1]!.total)).replace('-', '−'));
    expect(commands(o, 'proposeTrade')).toHaveLength(0);
  });

  it('suppresses totals and net on incomplete or stale comparisons', async () => {
    const o = open('offer');
    const real = o.raw.client.get;
    let stale = false;
    o.raw.client.get = async (view: unknown) => {
      const result = await real(view);
      if ((view as { kind: string }).kind === 'trades') {
        const card = (result as TradesView).offers[0]!.card;
        const player = card.deal.gets.find(a => a.kind === 'player')!;
        if (player.kind === 'player') player.keep = 0.25;
        if (stale) card.stale = true;
        else card.values!.gives.push(100);
      }
      return result;
    };
    for (stale of [false, true]) {
      const root = await tradesAt(o, ['offers']);
      const first = $(root, '.of-card');
      expect($(first, '.of-net')).toBeNull();
      expect($$(first, '.of-side-head b')).toHaveLength(0);
      expect($<HTMLButtonElement>(first, '[data-act="offer-open"]').disabled).toBe(stale);
      expect(text(first).includes('Unavailable')).toBe(stale);
      expect(text($$(first, '.of-side')[1]!).match(/25% retained/g)).toHaveLength(1);
    }
  });

  it('an offer reads from our side, and Work on it never accepts', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const root = await tradesAt(o, ['offers']);
    const [back, out] = $$($(root, '.of-card'), '.of-side');
    const checked = check(o, offer.card.deal);
    for (const [side, lines, rows, sum] of [[back!, offer.card.gives, checked.rows.gives, checked.give], [out!, offer.card.gets, checked.rows.gets, checked.get]] as const) {
      expect($$(side, 'li')).toHaveLength(lines.length);
      expect($$(side, 'li > .num').map(text)).toEqual(rows.map((x) => String(x.value)));
      expect(text($(side, '.of-side-head b'))).toBe(String(sum));
    }
    await click($(root, '.of-card [data-act="offer-open"]'));
    expect(mineBox(root)).toHaveLength(offer.card.deal.gets.length);
    expect(theirBox(root)).toHaveLength(offer.card.deal.gives.length);
    expect(commands(o, 'answerOffer')).toHaveLength(0);
  });
});

describe('the teams, the offers and the shares', () => {
  it('the left and right keys step the teams on the deal and on Find; not from a field, a table or an open list', async () => {
    const o = open('start');
    const ids = trades(o, null).teams.map((t) => t.id);
    const root = await tradesAt(o, [ids[0]!]);
    const press = async (from: Element, key: string) => { from.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await flush(); };
    await press($(root, 'h1'), 'ArrowRight');
    expect(teamAt(root)).toBe(ids[1]);
    // A redraw can leave the focus on nothing: the next press counts too.
    await press(document.body, 'ArrowRight');
    expect(teamAt(root)).toBe(ids[2]);
    await press(document.body, 'ArrowLeft');
    await press($(root, 'h1'), 'ArrowLeft');
    expect(teamAt(root)).toBe(ids[0]);
    act(root, 'team')[0]!.click();
    await press($(root, '.tr-sheet button'), 'ArrowRight');
    expect(teamAt(root)).toBe(ids[0]);
    await press($(root, '.tr-sheet button'), 'Escape');
    expect(root.querySelector('.tr-sheet')).toBeNull();
    expect((document.activeElement as HTMLElement).dataset.act).toBe('team');
    await click($(root, '[data-tab="find"]'));
    await press($(root, '.tr-find input[type=search]'), 'ArrowRight');
    expect(teamAt(root, 'find-team')).toBe('VAN');
    await press($(root, 'h1'), 'ArrowRight');
    expect(teamAt(root, 'find-team')).toBe(ids[0]);
  });

  it('the list of teams says where each stands, its cap room and where it is going', async () => {
    const o = open('start');
    const v = trades(o, null);
    const root = await tradesAt(o, ['TOR']);
    act(root, 'team')[0]!.click();
    const rows = $$(root, '.tr-sheet .dl-teams button');
    expect(rows.map((b) => b.dataset.team).sort()).toEqual(v.teams.map((t) => t.id).sort());
    const chi = v.teams.find((t) => t.id === 'CHI')!;
    const row = text(rows.find((b) => b.dataset.team === 'CHI')!);
    expect(row).toContain(v.standing.CHI!.record);
    expect(row).toContain(capRoom(chi.space!));
    expect(row).toContain(chi.direction!);
    expect(rows.find((b) => b.getAttribute('aria-pressed') === 'true')!.dataset.team).toBe('TOR');
  });

  it('an offer can be declined on its card, and the deal he was building stays', async () => {
    const o = open('offer');
    const offer = trades(o, null).offers[0]!;
    const man = trades(o, null).mine.players[0]!;
    const root = await withDeal(o, { from: 'VAN', to: offer.from === 'TOR' ? 'CHI' : 'TOR', gives: [man.asset], gets: [] });
    await click($(root, '[data-tab="offers"]'));
    await click($(root, `.of-card[data-offer="${offer.id}"] [data-act="decline"]`));
    expect(commands(o, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: false }]);
    expect(root.querySelector(`.of-card[data-offer="${offer.id}"]`)).toBeNull();
    expect(mineBox(root).map((l) => l.dataset.key)).toEqual([keyOf(man.asset)]);
  });

  it('a share set on Find goes with the question; one not set is left to the other team', async () => {
    const o = open('start');
    const men = trades(o, null).mine.players.filter((p) => p.blocked === undefined && p.player!.clause === null).slice(0, 2);
    const root = await tradesAt(o, ['find']);
    for (const m of men) await click(act<HTMLInputElement>(root, 'find-pick').find((b) => b.dataset.id === keyOf(m.asset))!);
    await click($(root, `.tr-tray [data-act="retention"][data-id="${keyOf(men[0]!.asset)}"]`));
    slide($(root, '.tr-tray [data-act="keep"]'), 15);
    await flush();
    await click(act(root, 'find')[0]!);
    const sent = commands(o, 'findTrade')[0] as { assets: { id: string; keep?: number }[] };
    expect(sent.assets.map((a) => [a.id, a.keep])).toEqual([[idOf(men[0]!.asset), 0.15], [idOf(men[1]!.asset), undefined]]);
    // Back to "If needed".
    await click(act(root, 'found-close')[0]!);
    await click($(root, '.tr-tray [data-act="keep-auto"]'));
    expect(text($(root, `.tr-tray [data-act="retention"][data-id="${keyOf(men[0]!.asset)}"]`))).toBe('Retain');
  });
});

it('goalies have their own columns, and what he is looking at stays when he flips to the next team', async () => {
  const o = open('start');
  const root = await tradesAt(o, ['find']);
  pickTeam(root, 'TOR', 'find-team');
  await flush();
  await click($(root, '.tr-find [data-chip=G]'));
  const heads = () => $$(root, '.tr-find .tr-add-headrow .tr-col').map(text);
  expect(heads().slice(-4)).toEqual(['GP', 'W', 'SV%', 'GAA']);
  expect($$(root, '.tr-find .tr-add-list .tr-col-pos').every((e) => text(e) === 'G')).toBe(true);
  await click($(root, '.tr-find [data-sort=age]'));
  const before = $$(root, '.tr-find .tr-add-list a.plink').map(text);
  await click($(root, '[data-act=find-team-next]'));
  await flush();
  expect(teamAt(root, 'find-team')).not.toBe('TOR');
  expect($(root, '.tr-find [data-chip=G]').getAttribute('aria-pressed')).toBe('true');
  expect($(root, '.tr-find [data-sort=age]').getAttribute('aria-sort')).toBe('descending');
  expect($$(root, '.tr-find .tr-add-list a.plink').map(text)).not.toEqual(before);
  expect(heads().slice(-4)).toEqual(['GP', 'W', 'SV%', 'GAA']);
  // A skater keeps his.
  await click($(root, '.tr-find [data-chip=C]'));
  expect(heads().slice(-4)).toEqual(['GP', 'G', 'A', 'P']);
});
