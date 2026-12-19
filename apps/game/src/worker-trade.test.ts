/** The trade commands through the worker's requests: propose, ask, who is moving, find a trade, answer an offer, the block, the window, and a game's switch to trades. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import { cannotTrade, type Deal, type LeagueFile, type PicksFile, type ProspectsFile } from '@hockey/league';
import type { FromWorker, Request, Summary, TalkAiReply, TalkListView, TalkThreadView, TradeReply, TradesView } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const PICKS = picksJson as unknown as PicksFile;

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS, undefined, PICKS);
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
const trades = (r: R, team: string | null) => r.call<TradesView>({ type: 'get', view: { kind: 'trades', with: team } });
const thread = (r: R, who: string) => r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } });
const idOf = (a: unknown): string => (a as { id: string }).id;

const saves: Record<string, string> = {};
const load = (key: string): R => { const r = rig(); r.call({ type: 'load', json: saves[key]! }); return r; };

/** The first package any team would make for a man of its that can be asked for. */
function package1(r: R): { team: string; deal: Deal; asked: string } {
  for (const t of trades(r, null).teams) {
    for (const p of trades(r, t.id).other!.players.filter((x) => x.blocked === undefined).slice(0, 8)) {
      const a = r.call<TradeReply>({ type: 'whatItTakes', player: idOf(p.asset) });
      if (a.yes === true) return { team: t.id, deal: a.packages![0]!.deal, asked: idOf(p.asset) };
    }
  }
  throw new Error('no package found');
}

beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  saves.start = r.call<string>({ type: 'get', view: { kind: 'save' } });
  for (let i = 0; i < 30 && r.handler.state()!.trade!.offers.length === 0; i++) r.call({ type: 'sim', stop: 'week' });
  saves.offer = r.call<string>({ type: 'get', view: { kind: 'save' } });
  const c = load('start');
  c.call({ type: 'sim', stop: { date: '2027-03-10' } });
  saves.closed = c.call<string>({ type: 'get', view: { kind: 'save' } });
}, 240000);

describe('propose', () => {
  it('propose through the worker: yes changes both rosters, the view and his thread; no gives his line and the counter', () => {
    const r = load('start');
    const { team, deal, asked } = package1(r);
    const before = r.handler.state()!;
    const unread = r.call<Summary>({ type: 'get', view: { kind: 'summary' } }).unread;
    const yes = r.call<TradeReply>({ type: 'proposeTrade', deal });
    expect(yes.yes).toBe(true);
    expect(yes.refused).toBeUndefined();
    expect(yes.said!.text).not.toBe('');
    const st = r.handler.state()!;
    const mine = st.clubs.find((c) => c.id === 'VAN')!, his = st.clubs.find((c) => c.id === team)!;
    expect(mine.players.some((p) => p.id === asked)).toBe(true);
    expect(his.players.some((p) => p.id === asked)).toBe(false);
    for (const a of deal.gives) if (a.kind === 'player') expect(his.players.some((p) => p.id === a.id)).toBe(true);
    // The reply's view is the page after the trade.
    expect(yes.trades.other!.id).toBe(team);
    expect(yes.trades.mine.players.some((x) => idOf(x.asset) === asked)).toBe(true);
    expect(yes.trades.recent[0]!.text).toContain(before.clubs.find((c) => c.id === 'VAN')!.name);
    expect(yes.summary.unread).toBeGreaterThan(unread);
    const t = thread(r, 'gm:' + team);
    expect(t.lines.map((l) => l.kind)).toEqual(expect.arrayContaining(['ask', 'packages', 'proposal', 'answer']));
    const last = t.lines.at(-1)!;
    expect(last.kind).toBe('answer');
    expect(last.yes).toBe(true);
    expect(last.text).toBe(yes.said!.text);
    // The trade is in the Home news and the league's last trades.
    expect(r.call<{ news: { kind: string }[] }>({ type: 'get', view: { kind: 'home' } }).news.some((n) => n.kind === 'trade')).toBe(true);

    // A no: his line, the engine's no as a mark; now and then with the piece he would add.
    const q = load('start');
    let plain: TradeReply | null = null, counter: TradeReply | null = null;
    for (const tm of trades(q, null).teams) {
      const v = trades(q, tm.id);
      for (const man of v.other!.players.filter((p) => p.blocked === undefined).slice(0, 4)) {
        const give = v.mine.players.filter((p) => p.blocked === undefined).at(-1)!;
        const d: Deal = { from: 'VAN', to: tm.id, gives: [give.asset, v.mine.picks.at(-1)!.asset], gets: [man.asset] };
        if (q.call<{ problem: string | null }>({ type: 'get', view: { kind: 'dealCheck', deal: d } }).problem !== null) continue;
        const a = q.call<TradeReply>({ type: 'proposeTrade', deal: d });
        if (a.yes === true) q.call({ type: 'load', json: saves.start! });
        else if (a.counter !== undefined) counter ??= a;
        else if (a.said !== undefined) plain ??= a;
      }
      if (counter !== null && plain !== null) break;
    }
    expect(plain).not.toBeNull();
    expect(plain!.yes).toBe(false);
    expect(plain!.said!.text).not.toBe('');
    expect(plain!.counter).toBeUndefined();
    expect(counter).not.toBeNull();
    expect(counter!.said!.text).not.toBe('');
    expect(counter!.counter!.text).not.toBe('');
    expect(Number.isInteger(counter!.counter!.value)).toBe(true);
    const who = q.handler.state()!.talk!.messages.find((m) => m.id === counter!.said!.id)!.who;
    const no = thread(q, who).lines.find((l) => l.id === counter!.said!.id)!;
    expect(no.yes).toBe(false);
    expect(no.reason).toBeDefined();
    expect(no.cards).toHaveLength(1);
  });

  it('a deal a rule forbids is not sent: the rule says so, nothing is said', () => {
    const r = load('start');
    const v = trades(r, 'TOR');
    const talk = r.handler.state()!.talk!.next;
    const rep = r.call<TradeReply>({ type: 'proposeTrade', deal: { from: 'VAN', to: 'TOR', gives: [], gets: [] } });
    expect(rep.refused).toBe('Nothing to trade');
    expect(rep.said).toBeUndefined();
    expect(r.handler.state()!.talk!.next).toBe(talk);
    expect(v.other!.id).toBe('TOR');
    // A plain error of the league is a refusal in its words; a team that is not there too.
    expect(r.call<TradeReply>({ type: 'proposeTrade', deal: { from: 'TOR', to: 'VAN', gives: [], gets: [] } }).refused).toBe('Not your team');
  });
});

describe('ask, who is moving, find a trade', () => {
  it('whatItTakes, whoMoving and findTrade through the worker', () => {
    const r = load('start');
    const v = trades(r, null);
    // A man his team will not move: his no, in his words, in his thread.
    let no: TradeReply | null = null, noTeam = '';
    for (const t of v.teams) {
      const man = trades(r, t.id).other!.players.find((p) => p.blocked === 'Not for sale');
      if (man === undefined) continue;
      no = r.call<TradeReply>({ type: 'whatItTakes', player: idOf(man.asset) });
      noTeam = t.id;
      break;
    }
    expect(no).not.toBeNull();
    expect(no!.yes).toBe(false);
    expect(no!.said!.text).not.toBe('');
    expect(no!.packages).toBeUndefined();
    const nl = thread(r, 'gm:' + noTeam).lines.at(-1)!;
    expect(nl.kind).toBe('packages');
    expect(nl.reason).toBe('Not for sale');
    // A package: up to three cards.
    const { team, asked } = package1(r);
    const yes = r.call<TradeReply>({ type: 'whatItTakes', player: asked });
    expect(yes.yes).toBe(true);
    expect(yes.packages!.length).toBeGreaterThanOrEqual(1);
    expect(yes.packages!.length).toBeLessThanOrEqual(3);
    expect(yes.packages![0]!.deal.from).toBe('VAN');
    expect(yes.said!.id).toBeGreaterThan(0);
    // Who he is moving: his men with what he wants.
    const mv = r.call<TradeReply>({ type: 'whoMoving', team });
    expect(mv.said!.text).not.toBe('');
    const line = thread(r, 'gm:' + team).lines.at(-1)!;
    expect(line.kind).toBe('moving');
    expect(line.men!.length).toBeLessThanOrEqual(4);
    for (const m of line.men!) expect(trades(r, team).other!.block.map((b) => b.id)).toContain(m.id);
    // Find a trade: every team's best offer for one of mine, legal, and nothing written.
    const next = r.handler.state()!.talk!.next;
    const star = idOf(v.mine.players[0]!.asset);
    const f = r.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: star }] });
    expect(f.found!.length).toBeGreaterThan(0);
    expect(f.found!.length).toBeLessThanOrEqual(5);
    for (const o of f.found!) {
      expect(o.teamName.length).toBeGreaterThan(0);
      expect(cannotTrade(r.handler.state()!, o.card.deal)).toBeNull();
      expect(o.card.gives.length).toBeGreaterThan(0);
    }
    expect(r.handler.state()!.talk!.next).toBe(next);
    expect(f.said).toBeUndefined();
    // The league's refusals in their words.
    expect(r.call<TradeReply>({ type: 'whatItTakes', player: 'nobody' }).refused).toBe('Gone');
    expect(r.call<TradeReply>({ type: 'whatItTakes', player: star }).refused).toBe('Not his');
    expect(r.call<TradeReply>({ type: 'whoMoving', team: 'VAN' }).refused).toBe('Your team');
    expect(r.call<TradeReply>({ type: 'whoMoving', team: 'XXX' }).refused).toBe('No such team');
    expect(r.call<TradeReply>({ type: 'whoMoving', team: 'XXX' }).trades.other).toBeNull();
  });

  it('the window closed: asking still gets an answer, a proposal is refused and an offer cannot be taken', () => {
    const r = load('closed');
    const v = trades(r, 'TOR');
    expect(v.open).toBe(false);
    const man = v.other!.players.find((p) => p.blocked === undefined)!;
    const a = r.call<TradeReply>({ type: 'whatItTakes', player: idOf(man.asset) });
    expect(a.yes).toBe(false);
    expect(a.said!.text).not.toBe('');
    expect(thread(r, 'gm:TOR').lines.at(-1)!.reason).toBe('Window closed');
    const p = r.call<TradeReply>({ type: 'proposeTrade', deal: { from: 'VAN', to: 'TOR', gives: [v.mine.picks[0]!.asset], gets: [] } });
    expect(p.refused).toBe('Window closed');
    expect(p.said).toBeUndefined();
    expect(r.call<TradeReply>({ type: 'answerOffer', offer: 1, accept: true }).refused).toBeDefined();
    expect(r.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: idOf(v.mine.players[0]!.asset) }] }).found).toEqual([]);
  });
});

describe('offers', () => {
  it('an offer is listed, accepted, gone; a stale one is refused in words', () => {
    const r = load('offer');
    const v = trades(r, null);
    expect(v.offers).toHaveLength(1);
    const o = v.offers[0]!;
    expect(o.card.deal.to).toBe('VAN');
    expect(o.card.state).toBe('open');
    expect(o.until).toMatch(/^[A-Z][a-z]{2} \d+$/);
    const got = o.card.deal.gives.filter((a) => a.kind === 'player').map(idOf);
    const accept = r.call<TradeReply>({ type: 'answerOffer', offer: o.id, accept: true });
    expect(accept.refused).toBeUndefined();
    expect(accept.said!.text).not.toBe('');
    expect(accept.trades.offers).toEqual([]);
    expect(accept.summary.trade!.offers).toBe(0);
    for (const id of got) expect(r.handler.state()!.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === id)).toBe(true);
    // Pressed twice: the second does nothing.
    const state = r.handler.state()!;
    const again = r.call<TradeReply>({ type: 'answerOffer', offer: o.id, accept: true });
    expect(again.refused).toBe('No such offer');
    expect(r.handler.state()).toBe(state);

    // A stale one: the man it asks for has been traded away since.
    const s = load('offer');
    const o2 = trades(s, null).offers[0]!;
    const wanted = o2.card.deal.gets.find((a) => a.kind === 'player');
    expect(wanted).toBeDefined();
    const gone = s.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: idOf(wanted) }] }).found![0]!;
    expect(s.call<TradeReply>({ type: 'proposeTrade', deal: gone.card.deal }).yes).toBe(true);
    const held = s.handler.state()!;
    const stale = s.call<TradeReply>({ type: 'answerOffer', offer: o2.id, accept: true });
    expect(stale.refused).toBe('Not his');
    expect(s.handler.state()).toBe(held);
    // Declining it is fine: it leaves the list and his thread marks it.
    const decline = s.call<TradeReply>({ type: 'answerOffer', offer: o2.id, accept: false });
    expect(decline.refused).toBeUndefined();
    expect(decline.trades.offers).toEqual([]);
    const line = thread(s, 'gm:' + o2.from).lines.find((l) => l.kind === 'offer')!;
    expect(line.picked).toBe('decline');
    expect(line.cards![0]!.state).toBe('declined');
  });

  it("the AI's line replaces the built-in one and is kept; no AI, the built-in stays", () => {
    const r = load('offer');
    const o = trades(r, null).offers[0]!;
    const builtin = o.said!.text;
    expect(o.said!.ask).not.toBeNull();
    // Nothing waits on the AI: the thread reads the same until it comes.
    expect(thread(r, 'gm:' + o.from).lines.find((l) => l.id === o.said!.id)!.text).toBe(builtin);
    const kept = r.call<TalkAiReply>({ type: 'talkAi', msg: o.said!.id, k: o.said!.ask!.k, text: 'Mercer for Cotter, if you like.' });
    expect(kept.kept).toBe(true);
    const line = thread(r, 'gm:' + o.from).lines.find((l) => l.id === o.said!.id)!;
    expect(line.text).toBe('Mercer for Cotter, if you like.');
    expect(line.ai).toBeNull();
    // A line for another key is not kept.
    expect(r.call<TalkAiReply>({ type: 'talkAi', msg: o.said!.id, k: 'other', text: 'Hello.' }).kept).toBe(false);
    expect(trades(r, null).offers[0]!.said!.text).toBe('Mercer for Cotter, if you like.');
    expect(builtin).not.toBe('');
  });
});

describe('the block', () => {
  it('the block round trip', () => {
    const r = load('start');
    const man = idOf(trades(r, null).mine.players[3]!.asset);
    expect(trades(r, null).myBlock).toEqual([]);
    const on = r.call<TradeReply>({ type: 'tradeBlock', player: man, on: true });
    expect(on.refused).toBeUndefined();
    expect(on.trades.myBlock).toEqual([man]);
    expect(r.call<TradeReply>({ type: 'tradeBlock', player: man, on: true }).trades.myBlock).toEqual([man]);
    expect(r.call<TradeReply>({ type: 'tradeBlock', player: man, on: false }).trades.myBlock).toEqual([]);
    expect(r.call<TradeReply>({ type: 'tradeBlock', player: 'nobody', on: true }).refused).toBe('Not your player');
    // A man on the block who is traded away leaves it.
    r.call({ type: 'tradeBlock', player: man, on: true });
    const f = r.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: man }] }).found![0]!;
    expect(r.call<TradeReply>({ type: 'proposeTrade', deal: f.card.deal }).trades.myBlock).toEqual([]);
  });
});

describe('the switch', () => {
  it("a new game has trades; an old save gets them on load and keeps its scouts' threads", () => {
    const r = rig();
    const s = r.call<Summary>({ type: 'new', club: 'VAN', seed: 3 });
    expect(s.trade).toMatchObject({ open: true, offers: 0 });
    const st = r.handler.state()!;
    expect(st.trade).toBeDefined();
    // The bundled picks file: some picks are held by a team other than the one that places them.
    expect(st.trade!.picks.some((p) => p.owner !== p.original)).toBe(true);

    // An old save: the market and the scouts' threads, no trades and no GM thread.
    const json = JSON.parse(saves.offer!);
    const scouts = new Set<string>(json.talk.messages.filter((m: { who: string }) => !m.who.startsWith('gm:')).map((m: { who: string }) => m.who));
    expect(scouts.size).toBeGreaterThan(0);
    delete json.trade;
    json.talk.messages = json.talk.messages.filter((m: { who: string }) => !m.who.startsWith('gm:'));
    const o = rig();
    const sum = o.call<Summary>({ type: 'load', json: JSON.stringify(json) });
    expect(sum.trade).toMatchObject({ open: true, offers: 0 });
    const got = o.handler.state()!;
    expect(got.trade!.offers).toEqual([]);
    expect(got.trade!.picks.some((p) => p.owner !== p.original)).toBe(true);
    const list = o.call<TalkListView>({ type: 'get', view: { kind: 'talkList' } });
    expect(new Set(list.threads.map((t) => t.who))).toEqual(scouts);
    expect(trades(o, 'TOR').other!.gm).not.toBeNull();
  });

  it("an old save in a summer that has the market but no trades gets trades on load and keeps its scouts' threads", () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    for (let i = 0; i < 10; i++) r.call({ type: 'sim', stop: 'week' });
    r.call({ type: 'sim', stop: 'end' });
    const json = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } }));
    expect(json.market).toBeDefined();
    const scouts = new Set<string>(json.talk.messages.filter((m: { who: string }) => !m.who.startsWith('gm:')).map((m: { who: string }) => m.who));
    expect(scouts.size).toBeGreaterThan(0);
    delete json.trade;
    json.talk.messages = json.talk.messages.filter((m: { who: string }) => !m.who.startsWith('gm:'));
    const o = rig();
    const sum = o.call<Summary>({ type: 'load', json: JSON.stringify(json) });
    expect(sum.phase).toBe('offseason');
    expect(sum.trade).toMatchObject({ open: true, offers: 0 });
    const v = trades(o, 'TOR');
    expect(v.open).toBe(true);
    expect(v.other!.gm).not.toBeNull();
    expect(new Set(o.call<TalkListView>({ type: 'get', view: { kind: 'talkList' } }).threads.map((t) => t.who))).toEqual(scouts);
  });

  it('a save in a summer made without the market waits: no trades yet, nothing thrown', () => {
    const r = rig();
    r.call({ type: 'new', club: 'VAN', seed: 7 });
    r.call({ type: 'sim', stop: 'end' });
    const json = JSON.parse(r.call<string>({ type: 'get', view: { kind: 'save' } }));
    delete json.market; delete json.freeAgents; delete json.trade;
    for (const c of json.clubs) for (const p of c.players) delete p.expiring;
    const o = rig();
    expect(o.call<Summary>({ type: 'load', json: JSON.stringify(json) }).trade).toBeNull();
    expect(o.handler.state()!.trade).toBeUndefined();
    expect(() => trades(o, null)).toThrow('Trades are off');
  });
});

it('reverse Find Trade previews legal packages without contacting the rival GM or changing the save', () => {
  const { team, asked } = package1(load('start'));
  const r = load('start');
  const snapshot = () => r.call<string>({ type: 'get', view: { kind: 'save' } });
  const before = snapshot();
  const { found } = r.call<TradeReply>({ type: 'findTrade', player: asked, acquire: true });
  expect(found!.length).toBeGreaterThan(0);
  for (const offer of found!) {
    expect(offer.team).toBe(team);
    expect(offer.card.deal.gets).toEqual([{ kind: 'player', id: asked }]);
    expect(offer.check?.problem).toBeNull();
    expect(offer.check?.rows.gives).toHaveLength(offer.card.deal.gives.length);
    expect(cannotTrade(r.handler.state()!, offer.card.deal)).toBeNull();
  }
  expect(snapshot()).toBe(before);
}, 30000);

it('prices a traded pick with its current owner and rejects the original team', () => {
  const r = load('start');
  const before = r.call<string>({ type: 'get', view: { kind: 'save' } });
  const st = r.handler.state()!;
  const k = st.trade!.picks.find(p => p.owner !== p.original && p.owner !== st.userClub && p.original !== st.userClub)!;
  const pick = { kind: 'pick' as const, year: k.year, round: k.round, original: k.original };
  const ask = (team: string) => r.call<TradeReply>({ type: 'findTrade', acquire: true, team, pick });
  expect(ask(k.original).refused).toBe('Pick unavailable');
  const offers = ask(k.owner).found!;
  expect(offers.length).toBeGreaterThan(0);
  for (const f of offers) {
    expect(f.team).toBe(k.owner);
    expect(f.card.deal.gets).toEqual([pick]);
    expect(cannotTrade(st, f.card.deal)).toBeNull();
  }
  expect(r.call<string>({ type: 'get', view: { kind: 'save' } })).toBe(before);
});
