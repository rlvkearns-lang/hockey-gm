/** The Trades page and the trade cards in Talk: jsdom, the real worker. A save of a new game (VAN, seed 7), one with an offer waiting and one past the deadline. */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import type { Asset, Deal, LeagueFile, PicksFile, ProspectsFile } from '@hockey/league';
import { forgetAsked, type Sample } from '../ai-voice';
import type { ClubTag, ContractsView, DealCheck, FromWorker, Request, Summary, TalkThreadView, TradeReply, TradesView } from '../protocol';
import { createHandler } from '../worker';
import type { App } from './app';
import { contractsPage } from './contracts';
import { setClubTags } from './dom';
import { NAV, TABS, topBar } from './nav';
import { carryDeal } from './trade-card';
import { lotteryList } from './lottery';
import { picksPanel } from './draft';
import { playerPage } from './player';
import { capM } from '../format';
import { talkPage } from './talk';
import { keyOf, tradesPage } from './trades';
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
  for (let i = 0; i < 30 && r.handler.state()!.trade!.offers.length === 0; i++) r.call({ type: 'sim', stop: 'week' });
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
  const ask = <T,>(msg: Request): Promise<T> => { sent.push(msg); return Promise.resolve(r.call<T>(msg)); };
  const app = {
    client: {
      get: async (view: unknown) => { asked.push(view as { kind: string }); return r.call({ type: 'get', view } as never); },
      proposeTrade: (deal: Deal) => ask<TradeReply>({ type: 'proposeTrade', deal }),
      whatItTakes: (player: string) => ask<TradeReply>({ type: 'whatItTakes', player }),
      whoMoving: (team: string) => ask<TradeReply>({ type: 'whoMoving', team }),
      findTrade: (player: string) => ask<TradeReply>({ type: 'findTrade', player }),
      answerOffer: (offer: number, accept: boolean) => ask<TradeReply>({ type: 'answerOffer', offer, accept }),
      tradeBlock: (player: string, on: boolean) => ask<TradeReply>({ type: 'tradeBlock', player, on }),
      talkRead: (who: string) => ask({ type: 'talkRead', who }),
      talkAnswer: (msg: number, k: string) => ask({ type: 'talkAnswer', msg, key: k }),
      talkAi: (msg: number, k: string, t: string) => ask({ type: 'talkAi', msg, k, text: t }),
    },
    summary: null as Summary | null,
    setSummary(s: Summary | null) { app.summary = s; },
    from: null, refresh() {}, go: (hash: string) => { went.push(hash); }, status: (t: string) => { statuses.push(t); },
  };
  app.summary = r.call<Summary>({ type: 'get', view: { kind: 'summary' } });
  return { ...r, app: app as unknown as App, sent, went, asked, statuses, raw: app };
}
type O = ReturnType<typeof open>;
const trades = (r: { call: R['call'] }, team: string | null) => r.call<TradesView>({ type: 'get', view: { kind: 'trades', with: team } });
const check = (r: { call: R['call'] }, deal: Deal) => r.call<DealCheck>({ type: 'get', view: { kind: 'dealCheck', deal } });
const thread = (r: { call: R['call'] }, who: string) => r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } });
const commands = (o: O, type: string) => o.sent.filter((m) => m.type === type);
const act = <E extends Element = HTMLElement>(root: ParentNode, name: string) => $$<E>(root, `[data-act="${name}"]`);

/** The first package any team would make for a man of its that can be asked for. */
function package1(r: { call: R['call'] }, where: (id: string) => boolean = () => true): { team: string; deal: Deal; asked: string } {
  for (const t of trades(r, null).teams) {
    for (const p of trades(r, t.id).other!.players.filter((x) => x.blocked === undefined && where(idOf(x.asset))).slice(0, 8)) {
      const a = r.call<TradeReply>({ type: 'whatItTakes', player: idOf(p.asset) });
      if (a.yes === true) return { team: t.id, deal: a.packages![0]!.deal, asked: idOf(p.asset) };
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

describe('the page lists', () => {
  it('the page lists offers, blocks, needs and recent trades', async () => {
    const o = open('offer');
    const v = trades(o, null);
    expect(v.offers.length).toBeGreaterThan(0);
    const root = await tradesAt(o);
    expect(text($(root, 'h1'))).toBe('Trades');
    expect(text($(root, '.tr-offers h2'))).toBe(`Offers to you · ${v.offers.length}`);
    expect($$(root, '.tr-offers button.tr-offer')).toHaveLength(v.offers.length);
    const first = $(root, '.tr-offers button.tr-offer');
    expect(text(first)).toContain(v.offers[0]!.gm);
    expect(text(first)).toContain(v.offers[0]!.said!.text);
    expect($(first, '.tc-state, .tr-offer-head .badge').textContent).toMatch(/^(Today|1 day|\d days)$/);
    expect(text($(root, '.tr-block h2'))).toBe('Your trade block');
    expect($$(root, '.tr-others .tr-row')).toHaveLength(v.blocks.length);
    expect(v.blocks.length).toBeGreaterThan(0);
    expect($$(root, '.tr-around .tr-recent li')).toHaveLength(v.recent.length);
    expect(text($(root, '.tr-around li'))).toContain(v.recent[0]!.date);
    expect(text($(root, '.tr-needs.me h2'))).toBe('What you need');
    expect($$(root, '.tr-needs.me li').map(text)).toEqual(v.mine.needs);
    expect(text($(root, '.tr-needs.me .tr-direction'))).toBe(v.mine.direction);
    // No team chosen yet: no box of theirs, no needs of theirs.
    expect($(root, '.tr-needs.them')).toBeNull();
    // The page asks for the view once, on entering, and sends no command.
    expect(o.asked).toEqual([{ kind: 'trades', with: null }]);
    expect(o.sent).toEqual([]);
  });

  it("the other team's box names its GM and links to his thread", async () => {
    const o = open('start');
    const root = await tradesAt(o);
    pick($(root, 'select[data-act="team"]'), 'TOR');
    await flush();
    const v = trades(o, 'TOR');
    expect($(root, '.tr-other .tc-name').textContent).toBe('Toronto');
    const a = $<HTMLAnchorElement>(root, '.tr-other a[data-act="gm-thread"]');
    expect(text(a)).toBe(v.other!.gm!.name);
    expect(a.getAttribute('href')).toBe('#/talk/gm%3ATOR');
    expect(text($(root, '.tr-needs.them h2'))).toBe('What Toronto needs');
    expect($$(root, '.tr-needs.them li').map(text)).toEqual(v.other!.needs);
    expect(text($(root, '.tr-needs.them .tr-direction'))).toBe(v.other!.direction);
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
    const mineBtn = $$(root, '[data-act="add-mine"][data-id]').find((b) => text(b).includes(mine.text))!;
    await click(mineBtn);
    expect($$(root, '.tr-box.mine .tr-asset')).toHaveLength(1);
    expect(text($(root, '.tr-box.mine .tr-asset'))).toContain(mine.text);
    expect(text($(root, '.tr-box.mine .tr-asset em'))).toBe(String(mine.value));
    expect(text($(root, '.tr-box.mine .tr-val'))).toBe(String(mine.value));
    expect($(root, '[data-give]').textContent).toBe(String(mine.value));
    await click(act(root, 'add-theirs')[0]!);
    await click($$(root, '[data-act="add-theirs"][data-id]').find((b) => text(b).includes(theirs.text))!);
    expect(text($(root, '.tr-box.theirs .tr-val'))).toBe(String(theirs.value));
    expect($(root, '[data-get]').textContent).toBe(String(theirs.value));
    const diff = theirs.value - mine.value;
    expect($(root, '.tr-diff').dataset.diff).toBe(String(diff));
    expect(text($(root, '.tr-diff'))).toBe(diff > 0 ? `+${diff} FOR YOU` : diff < 0 ? `−${-diff}` : '0');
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

describe('kept salary and clauses', () => {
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
    expect(text($(root, '[data-kept]'))).toBe('Kept contracts0 of 3');
    // Half of his salary kept: the team's room after the deal is smaller by that half.
    const select = $<HTMLSelectElement>(root, '.tr-box.mine select[data-act="keep"]');
    expect([...select.options].map(text)).toEqual(['None', '25%', '50%']);
    expect(select.value).toBe('0');
    pick(select, '50');
    await flush();
    const kept: Deal = { ...deal, gives: [{ kind: 'player', id: man.id, keep: 0.5 }] };
    const c1 = check(o, kept);
    expect(c1.cap.mine[1]).toBeGreaterThan(c0.cap.mine[1]);
    expect(line()).toContain(`${capM(v.mine.capSpace, 1)} → ${capM(space(c1), 1)}`);
    const sentCheck = o.asked.filter((a) => a.kind === 'dealCheck');
    expect(sentCheck.length).toBeGreaterThanOrEqual(2);
    expect($<HTMLSelectElement>(root, '.tr-box.mine select[data-act="keep"]').value).toBe('50');
    // Back to none.
    pick($(root, '.tr-box.mine select[data-act="keep"]'), '0');
    await flush();
    expect(line()).toContain(`${capM(space(c0), 1)}`);
  });

  it('a clause shows its box and blocks Propose', async () => {
    const o = open('start');
    const st = o.handler.state()!;
    const teams = trades(o, null).teams;
    let found: { man: string; team: string } | null = null;
    for (const p of st.clubs.find((c) => c.id === 'VAN')!.players) {
      if (p.contract === null || p.contract.clause === null) continue;
      for (const t of teams) {
        const c = check(o, { from: 'VAN', to: t.id, gives: [{ kind: 'player', id: p.id }], gets: [] });
        if (c.problem === 'He will not waive' && c.clause.length > 0) { found = { man: p.id, team: t.id }; break; }
      }
      if (found !== null) break;
    }
    expect(found).not.toBeNull();
    const root = await withDeal(o, { from: 'VAN', to: found!.team, gives: [{ kind: 'player', id: found!.man }], gets: [] });
    const box = $$(root, '.tr-clause');
    expect(box).toHaveLength(1);
    expect(text(box[0]!)).toMatch(/(No-trade|No-move)/);
    expect(text($(root, '[data-problem]'))).toBe('He will not waive');
    expect(act<HTMLButtonElement>(root, 'propose')[0]!.disabled).toBe(true);
    await click(act(root, 'propose')[0]!);
    expect(commands(o, 'proposeTrade')).toHaveLength(0);
  });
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
    expect(text($(root, '.tr-recent li'))).toContain('Vancouver');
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
    const block = trades(o, b.team).other!.block;
    expect(men).toHaveLength(block.length);
    expect(men.map(text).join('')).toContain(block[0]!.name);
    expect(text($(root, '.tr-answer .tr-line'))).toBe(lastSaid(o, b.team).text);
    // A man in the list loads into his side.
    await click($(men[0]!, '[data-act="load"]'));
    expect(theirBox(root)).toHaveLength(1);
    expect(text(theirBox(root)[0]!)).toContain(block[0]!.name);
  });

  it('Find a trade lists offers best first', async () => {
    const o = open('start');
    const v = trades(o, null);
    const star = v.mine.players[0]!;
    const root = await tradesAt(o);
    const sel = $<HTMLSelectElement>(root, 'select[aria-label="Player to shop"]');
    expect(sel.options).toHaveLength(v.mine.players.length);
    pick(sel, idOf(star.asset));
    await click(act(root, 'find')[0]!);
    const want = o.call<TradeReply>({ type: 'findTrade', player: idOf(star.asset) }).found!;
    expect(want.length).toBeGreaterThan(0);
    const items = $$(root, '.tr-found > li');
    expect(items.map((li) => li.dataset.team)).toEqual(want.map((f) => f.team));
    expect(text($(items[0]!, '.tr-found-head'))).toBe(want[0]!.teamName);
    await click($(items[0]!, '[data-act="load"]'));
    expect($(root, 'select[data-act="team"]').getAttribute('data-act')).toBe('team');
    expect(($(root, 'select[data-act="team"]') as HTMLSelectElement).value).toBe(want[0]!.team);
    expect(mineBox(root)).toHaveLength(want[0]!.card.deal.gives.length);
    expect(theirBox(root)).toHaveLength(want[0]!.card.deal.gets.length);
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
    expect(act(root, 'accept')).toHaveLength(1);
    expect(act(root, 'propose')).toHaveLength(0);
    expect(act(root, 'decline')).toHaveLength(1);
    const got = offer.card.deal.gives.filter((a) => a.kind === 'player').map(idOf);
    await click(act(root, 'accept')[0]!);
    expect(commands(o, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: true }]);
    expect($$(root, '.tr-offers button.tr-offer')).toHaveLength(0);
    expect(text($(root, '.tr-offers h2'))).toBe('Offers to you · 0');
    expect($(root, '.tr-answer .tr-mark.yes')).not.toBeNull();
    expect(text($(root, '.tr-answer .tr-line'))).toBe(lastSaid(o, offer.from).text);
    expect(mineBox(root).length + theirBox(root).length).toBe(0);
    for (const id of got) expect(o.handler.state()!.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === id)).toBe(true);

    // Decline: the card leaves the list and the thread marks it.
    const d = open('offer');
    const r2 = await tradesAt(d);
    await click($(r2, '[data-act="offer-open"]'));
    await click(act(r2, 'decline')[0]!);
    expect(commands(d, 'answerOffer')).toEqual([{ type: 'answerOffer', offer: offer.id, accept: false }]);
    expect($$(r2, '.tr-offers button.tr-offer')).toHaveLength(0);
    expect(mineBox(r2).length + theirBox(r2).length).toBe(0);
    expect(thread(d, `gm:${offer.from}`).lines.find((l) => l.kind === 'offer')!.cards![0]!.state).toBe('declined');
  });

  it('Accept pressed twice sends one command', async () => {
    const o = open('offer');
    const root = await tradesAt(o, ['offer', String(trades(o, null).offers[0]!.id)]);
    const accept = act<HTMLButtonElement>(root, 'accept')[0]!;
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
    const gone = o.call<TradeReply>({ type: 'findTrade', player: idOf(wanted) }).found![0]!;
    expect(o.call<TradeReply>({ type: 'proposeTrade', deal: gone.card.deal }).yes).toBe(true);
    await click(act(root, 'accept')[0]!);
    expect(text($(root, '[data-rule]'))).toBe('Not his');
    expect($(root, '.tr-offer .tc-state').getAttribute('data-state')).toBe('lapsed');
    expect(text($(root, '.tr-offer .tc-state'))).toBe('Lapsed');
    expect(act(root, 'accept')).toHaveLength(0);
    // Decline is still there and drops it.
    await click(act(root, 'decline')[0]!);
    expect($$(root, '.tr-offers button.tr-offer')).toHaveLength(0);
  });
});

describe('the block', () => {
  it('the block: add and remove', async () => {
    const o = open('start');
    const v = trades(o, null);
    const root = await tradesAt(o);
    expect($$(root, '.tr-block-row')).toHaveLength(0);
    const toggle = act(root, 'block-add').find((b) => b.dataset.id === undefined)!;
    expect($$(root, '.tr-pick [data-act="block-add"]')).toHaveLength(0);
    await click(toggle);
    const man = v.mine.players[3]!;
    const candidates = $$(root, '.tr-pick [data-act="block-add"][data-id]');
    expect(candidates).toHaveLength(v.mine.players.length);
    await click(candidates.find((b) => b.dataset.id === idOf(man.asset))!);
    expect(commands(o, 'tradeBlock')).toEqual([{ type: 'tradeBlock', player: idOf(man.asset), on: true }]);
    expect($$(root, '.tr-block-row')).toHaveLength(1);
    expect(text($(root, '.tr-block-row'))).toContain(man.text);
    expect(trades(o, null).myBlock).toEqual([idOf(man.asset)]);
    await click($(root, '[data-act="block-remove"]'));
    expect(commands(o, 'tradeBlock')).toHaveLength(2);
    expect($$(root, '.tr-block-row')).toHaveLength(0);
    expect(trades(o, null).myBlock).toEqual([]);
    // With a team chosen the other team's box stays when the block changes.
    pick($(root, 'select[data-act="team"]'), 'TOR');
    await flush();
    await click($$(root, '.tr-pick [data-act="block-add"][data-id]')[0]!);
    expect(text($(root, '.tr-other .tc-name'))).toBe('Toronto');
  });

  it('a row of another block opens that team with the man on its side', async () => {
    const o = open('start');
    const b = trades(o, null).blocks[0]!;
    const root = await tradesAt(o);
    await click($(root, `.tr-others [data-act="load"][data-block="${b.id}"]`));
    expect(($(root, 'select[data-act="team"]') as HTMLSelectElement).value).toBe(b.team);
    expect(theirBox(root)).toHaveLength(1);
    expect(text(theirBox(root)[0]!)).toContain(b.name);
    // The filter shows one team's men only.
    const sel = $<HTMLSelectElement>(root, 'select[data-filter]');
    pick(sel, b.team);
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
    expect(act(loaded, 'accept')).toHaveLength(1);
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
    const gone = o.call<TradeReply>({ type: 'findTrade', player: idOf(wanted) }).found![0]!;
    expect(o.call<TradeReply>({ type: 'proposeTrade', deal: gone.card.deal }).yes).toBe(true);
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
    expect(text($(root, '.tr-offer .tr-line'))).toBe('Mercer for Cotter, if you like.');
    expect(commands(o, 'talkAi')).toHaveLength(1);
    expect(trades(o, null).offers[0]!.said!.text).toBe('Mercer for Cotter, if you like.');
    // A redraw (open the card) keeps the AI's words.
    await click($(root, '.tr-offer'));
    expect(text($(root, '.tr-offer .tr-line'))).toBe('Mercer for Cotter, if you like.');

    // No AI here, a refusing one and a failing one: the built-in words stay and nothing waits.
    for (const h of [null, (): Sample => async () => { throw new Error('down'); }, (): Sample => async () => { throw Object.assign(new Error('no'), { code: 'not_granted' }); }]) {
      forgetAsked();
      host(h === null ? null : h());
      const n = open('offer');
      const r = await tradesAt(n);
      await flush();
      expect(text($(r, '.tr-offer .tr-line'))).toBe(builtin);
      expect(commands(n, 'talkAi')).toHaveLength(0);
      expect(act<HTMLButtonElement>(r, 'offer-open')[0]!.disabled).toBe(false);
    }
    delete (globalThis as { claude?: unknown }).claude;
    forgetAsked();
    const bare = await tradesAt(open('offer'));
    expect(text($(bare, '.tr-offer .tr-line'))).toBe(builtin);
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
    const rows = [...$$(root, '.tr-others .tr-row'), ...$$(root, '.tr-offer')];
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) {
      expect(r.tagName).toBe('BUTTON');
      expect((r as HTMLButtonElement).disabled).toBe(false);
      expect(r.getAttribute('tabindex')).not.toBe('-1');
    }
    // Lists are lists.
    for (const l of $$(root, '.tr-list, .tr-recent, .tr-need-list')) expect(l.tagName).toBe('UL');
    for (const l of $$(root, '.tr-list > *')) expect(l.tagName).toBe('LI');
    // A button's activation is a click: the offer opens.
    await click($(root, '.tr-offer'));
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

  it('the nav has Trades after Lineup and the bottom bar has it', () => {
    const i = NAV.findIndex((n) => n.route === 'trades');
    expect(NAV[i]).toMatchObject({ label: 'Trades', group: null });
    expect(NAV[i - 1]!.route).toBe('lines');
    expect(TABS.map((t) => t.label)).toEqual(['Home', 'Calendar', 'Lineup', 'Trades', 'Menu']);
    const o = open('start');
    const bar = topBar(() => {}, () => {});
    bar.update(o.app.summary, 'trades');
    expect([...bar.bbar.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([['Home', '#/home'], ['Calendar', '#/schedule'], ['Lineup', '#/lines'], ['Trades', '#/trades'], ['Menu', '#/menu']]);
    expect([...bar.bbar.querySelectorAll('[aria-current="page"]')].map(text)).toEqual(['Trades']);
    expect([...bar.rail.querySelectorAll('a.rail-top')].map(text)).toEqual(['Home', 'Calendar', 'Lineup', 'Trades']);
  });

  it('the deadline shows in the top bar while the window is open in the season', () => {
    const o = open('start');
    const s = o.app.summary!;
    expect(s.trade!.deadline).toMatch(/^[A-Z][a-z]{2} \d+$/);
    const bar = topBar(() => {}, () => {});
    bar.update(s, 'home');
    const el = bar.rail.querySelector('.bar-deadline') as HTMLElement;
    expect(el.hidden).toBe(false);
    expect(text(el)).toBe(`Deadline ${s.trade!.deadline} · ${s.trade!.daysLeft} days`);
    // Past the deadline the mark is gone.
    const c = open('closed');
    bar.update(c.app.summary, 'home');
    expect((bar.rail.querySelector('.bar-deadline') as HTMLElement).hidden).toBe(true);
    expect(text(bar.rail.querySelector('.bar-deadline')!)).toBe('');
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
    expect(($(tp, 'select[data-act="team"]') as HTMLSelectElement).value).toBe(probe.team);
    expect(theirBox(tp)).toHaveLength(1);
    // One of the GM's own: in his box, no team yet.
    const mine = trades(o, null).mine.players[0]!;
    const mp = await page(playerPage, o.app, [idOf(mine.asset)]);
    await click($(mp, 'button[data-act="trade"]'));
    const tm = await tradesAt(o, []);
    expect(mineBox(tm)).toHaveLength(1);
    expect(($(tm, 'select[data-act="team"]') as HTMLSelectElement).value).toBe('');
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
