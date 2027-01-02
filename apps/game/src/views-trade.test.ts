/**
 * The trade views: the Trades page (my assets and another team's, both with my staff's values), its GM, what a deal comes to, the GMs' threads and the prompt the AI is asked for a line,
 * a traded pick, kept salary, and the summary's window.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import { assetValue, capNext, cannotTrade, deadlineDay, gmOf, makeTrade, newLeague, type Asset, type Deal, type LeagueFile, type LeagueState, type PicksFile, type ProspectsFile } from '@hockey/league';
import type { DealCheck, DraftDayView, FromWorker, Request, Summary, TalkListView, TalkThreadView, TradeReply, TradesView, ContractsView, PlayerView } from './protocol';
import { createHandler } from './worker';
import { rankNews, summary } from './views';
import { playerView } from './views-club';
import { contractsView } from './views-market';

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
const check = (r: R, deal: Deal) => r.call<DealCheck>({ type: 'get', view: { kind: 'dealCheck', deal } });
const thread = (r: R, who: string) => r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who } });
const KEYS = /"(dev|ceil|level|teamPays|ability)"\s*:/;

const saves: Record<string, string> = {};
const load = (key: string): R => { const r = rig(); r.call({ type: 'load', json: saves[key]! }); return r; };

/** Ask the GM's own men with a clause in the deal; whether each said he would go. */
const askHis = (r: R, deal: Deal): boolean => deal.gives.every((a) => {
  if (a.kind !== 'player') return true;
  const got = r.call<TradeReply>({ type: 'askWaive', player: a.id, to: deal.to });
  return got.refused !== undefined || got.waive!.yes;
});
const asset = (kind: 'player', id: string): Asset => ({ kind, id });

beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 7 });
  saves.start = r.call<string>({ type: 'get', view: { kind: 'save' } });
  // A few weeks in, so the men have played and the scouts have written; then until a team offers a man.
  for (let i = 0; i < 30 && (i < 4 || !r.handler.state()!.trade!.offers[0]?.deal.gives.some((a) => a.kind === 'player')); i++) r.call({ type: 'sim', stop: 'week' });
  saves.offer = r.call<string>({ type: 'get', view: { kind: 'save' } });
  const c = load('start');
  c.call({ type: 'sim', stop: { date: '2027-03-10' } });
  saves.closed = c.call<string>({ type: 'get', view: { kind: 'save' } });
  const d = load('start');
  d.call({ type: 'sim', stop: 'end' });
  d.call({ type: 'lotteryReveal', all: true });
  saves.draft = d.call<string>({ type: 'get', view: { kind: 'save' } });
}, 240000);

describe('the Trades view', () => {
  it("another team's young star can be asked for; a top man of 28 is still not for sale", () => {
    const data = JSON.parse(saves.start!) as { clubs: { id: string; players: { id: string; age: number; overall: number }[] }[] };
    const t = data.clubs.find((c) => c.id !== 'VAN')!;
    const ranked = t.players.slice().sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
    const top = ranked[0]!, star = ranked[8]!;
    top.age = 28;
    star.age = 23;
    star.overall = 92;
    const r = rig();
    r.call({ type: 'load', json: JSON.stringify(data) });
    const rows = trades(r, t.id).other!.players;
    expect(rows.find((p) => p.asset.kind === 'player' && p.asset.id === star.id)!.blocked).not.toBe('Not for sale');
    expect(rows.find((p) => p.asset.kind === 'player' && p.asset.id === top.id)!.blocked).toBe('Not for sale');
  });

  it("the view lists my assets with values and the other team's with my values of them", () => {
    const r = load('start');
    const st = r.handler.state()!;
    const v = trades(r, 'TOR');
    expect(v.open).toBe(true);
    expect(v.mine.id).toBe('VAN');
    expect(v.mine.gm).toBeNull();
    expect(v.mine.players).toHaveLength(st.clubs.find((c) => c.id === 'VAN')!.players.length);
    expect(v.other!.id).toBe('TOR');
    const rows = [...v.mine.players, ...v.mine.prospects, ...v.mine.picks, ...v.other!.players, ...v.other!.prospects, ...v.other!.picks];
    expect(v.mine.picks.length).toBeGreaterThan(0);
    expect(v.other!.picks.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(Number.isInteger(row.value)).toBe(true);
      expect(row.value).toBe(Math.round(assetValue(st, 'VAN', row.asset)));
      expect(typeof row.text).toBe('string');
      expect(Object.keys(row).every((k) => ['asset', 'text', 'sub', 'value', 'blocked', 'over', 'player', 'kid'].includes(k))).toBe(true);
      // Of a prospect: our staff's stars and how sure it is in a word, never his own numbers.
      if (row.kid !== undefined) { expect(Object.keys(row.kid).sort()).toEqual(['id', 'look', 'name', 'stars', 'sure']); expect(typeof row.kid.sure).not.toBe('number'); }
    }
    // They are my staff's values, not his: some of his men are worth something else to his own team.
    expect(v.other!.players.some((x) => Math.round(assetValue(st, 'TOR', x.asset)) !== x.value)).toBe(true);
    expect(v.mine.picks[0]!.sub).toMatch(/^(Own|From [A-Z]+)$/);
    expect(v.mine.players[0]!.sub).not.toMatch(/ to \d{4}/);
    expect(v.mine.players[0]!.sub).toMatch(/^[A-Z]+ · \d+ · \d+ · \$[\d.]+M · \d+ YR$/);
    // The league's last ten trades, newest first, and the kept contracts.
    expect(v.recent.length).toBeLessThanOrEqual(10);
    expect(v.kept).toEqual({ used: 0, max: 3 });
    expect(v.teams).toHaveLength(31);
    expect(v.blocks.every((b) => b.team !== 'VAN')).toBe(true);
  });

  it("the other team carries its GM's name", () => {
    const r = load('start');
    const st = r.handler.state()!;
    const o = trades(r, 'TOR').other!;
    expect(o.gm).toEqual({ id: 'gm:TOR', name: gmOf(st, 'TOR').name });
    expect(['Contending', 'On the bubble', 'Retooling', 'Rebuilding']).toContain(o.direction);
    for (const n of o.needs) expect(['Top-six forward', 'Bottom-six forward', 'Top-four defenceman', 'Third-pair defenceman', 'Starting goalie', 'Backup goalie', 'Picks']).toContain(n);
    expect(trades(r, null).other).toBeNull();
    expect(() => trades(r, 'VAN')).toThrow('Your team');
  });

  it('no hidden number leaves', () => {
    const r = load('offer');
    const st = r.handler.state()!;
    const offer = trades(r, null).offers[0]!;
    const all: unknown[] = [trades(r, 'TOR'), trades(r, offer.from), thread(r, 'gm:' + offer.from), r.call({ type: 'get', view: { kind: 'talkList' } }), r.call({ type: 'get', view: { kind: 'summary' } })];
    const tv = trades(r, 'TOR');
    const mine = trades(r, null).mine;
    const found = r.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: mine.players[0]!.asset.kind === 'player' ? (mine.players[0]!.asset as { id: string }).id : '' }] });
    all.push(found, check(r, found.found![0]!.card.deal));
    const man = tv.other!.players.find((p) => p.blocked === undefined)!;
    all.push(r.call({ type: 'whatItTakes', player: (man.asset as { id: string }).id }), r.call({ type: 'whoMoving', team: 'TOR' }), r.call({ type: 'tradeBlock', player: (mine.players[1]!.asset as { id: string }).id, on: true }));
    all.push(r.call({ type: 'proposeTrade', deal: { from: 'VAN', to: 'TOR', gives: [mine.picks.at(-1)!.asset], gets: [man.asset] } }));
    for (const x of all) expect(JSON.stringify(x)).not.toMatch(KEYS);
    // The other team's rows carry the GM's staff's values, not that team's own.
    const other = trades(r, 'TOR').other!;
    const rows = [...other.players, ...other.picks, ...other.prospects];
    for (const row of rows) expect(row.value).toBe(Math.round(assetValue(st, st.userClub, row.asset)));
    expect(rows.some((row) => row.value !== Math.round(assetValue(st, 'TOR', row.asset)))).toBe(true);
  });
});

describe('what a deal comes to', () => {
  it("dealCheck gives the sums, the cap before and after and the rule's words", () => {
    const r = load('start');
    const st = r.handler.state()!;
    const mine = trades(r, null).mine;
    const star = mine.players[0]!.asset as { id: string };
    const found = r.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: star.id }] }).found!;
    expect(found.length).toBeGreaterThan(0);
    const deal = found[0]!.card.deal;
    expect(deal.from).toBe('VAN');
    const c = check(r, deal);
    expect(c.problem).toBeNull();
    const sum = (list: Asset[]) => list.reduce((s, a) => s + Math.round(assetValue(st, 'VAN', a)), 0);
    expect(c.give).toBe(sum(deal.gives));
    expect(c.get).toBe(sum(deal.gets));
    // The cap before is the cap now; after is what the trade leaves (made on a copy: the same numbers).
    const after = makeTrade(st, deal);
    expect(c.cap.mine).toEqual([capNext(st, 'VAN'), capNext(after, 'VAN')]);
    expect(c.cap.other).toEqual([capNext(st, deal.to), capNext(after, deal.to)]);
    // A deal a rule bars says the rule's words, as `cannotTrade` does.
    const bad: Deal = { from: 'VAN', to: deal.to, gives: [], gets: [] };
    expect(check(r, bad).problem).toBe('Nothing to trade');
    const same: Deal = { from: 'VAN', to: 'VAN', gives: [deal.gives[0]!], gets: [] };
    expect(check(r, same).problem).toBe(cannotTrade(st, same));
  });

  it('a clause is told with the rule it brings', () => {
    const r = load('start');
    const st = r.handler.state()!;
    let found: { team: string; id: string; name: string } | null = null;
    for (const c of st.clubs) {
      if (c.id === 'VAN' || found !== null) continue;
      const p = c.players.find((x) => x.contract?.clause != null && x.contract.clause !== null);
      if (p !== undefined) found = { team: c.id, id: p.id, name: p.name };
    }
    expect(found).not.toBeNull();
    const c = check(r, { from: 'VAN', to: found!.team, gives: [], gets: [asset('player', found!.id)] });
    expect(c.clause).toHaveLength(1);
    expect(c.clause[0]!.name).toBe(found!.name);
    expect(c.clause[0]!.text).toMatch(/^(No-move|No-trade) · will (not )?waive$|^No-trade list · .+ (is|is not) on it$/);
  });

  it('window closed: dealCheck says so', () => {
    const r = load('closed');
    const v = trades(r, 'TOR');
    expect(v.open).toBe(false);
    expect(v.deadline).toBeNull();
    expect(v.daysLeft).toBeNull();
    const deal: Deal = { from: 'VAN', to: 'TOR', gives: [v.mine.picks[0]!.asset], gets: [] };
    expect(check(r, deal).problem).toBe('Window closed');
    expect(r.call<Summary>({ type: 'get', view: { kind: 'summary' } }).trade).toMatchObject({ open: false, deadline: null, daysLeft: null });
  });
});

describe("a GM's thread", () => {
  it("a GM's thread lists by name and job; its rows carry cards and an open offer's choices", () => {
    const r = load('offer');
    const st = r.handler.state()!;
    const offer = trades(r, null).offers[0]!;
    expect(offer.card.state).toBe('open');
    expect(offer.gm).toBe(gmOf(st, offer.from).name);
    expect(offer.said!.text).not.toBe('');
    const list = r.call<TalkListView>({ type: 'get', view: { kind: 'talkList' } });
    const row = list.threads.find((t) => t.who === 'gm:' + offer.from)!;
    expect(row.name).toBe(offer.gm);
    expect(row.job).toBe(`GM, ${offer.fromName}`);
    const t = thread(r, 'gm:' + offer.from);
    expect(t.name).toBe(offer.gm);
    expect(t.job).toBe(`GM, ${offer.fromName}`);
    const line = t.lines.find((l) => l.kind === 'offer')!;
    expect(line.mine).toBe(false);
    expect(line.cards).toHaveLength(1);
    expect(line.cards![0]!.state).toBe('open');
    expect(line.cards![0]!.offer).toBe(offer.id);
    expect(line.cards![0]!.gives).toEqual(offer.card.gives);
    expect(line.choices.map((c) => c.key)).toEqual(['accept', 'decline', 'work']);
    // Once taken, the card reads done and the choices are gone.
    const done = r.call<TradeReply>({ type: 'answerOffer', offer: offer.id, accept: true });
    expect(done.refused).toBeUndefined();
    const after = thread(r, 'gm:' + offer.from).lines.find((l) => l.kind === 'offer')!;
    expect(after.picked).toBe('accept');
    expect(after.choices).toEqual([]);
    expect(after.cards![0]!.state).toBe('done');
    // A scout's thread is as it was (no cards, no kind).
    const scout = list.threads.find((x) => !x.who.startsWith('gm:') && !x.who.startsWith('player:'));
    if (scout !== undefined) expect(thread(r, scout.who).lines.every((l) => l.cards === undefined && l.kind === undefined)).toBe(true);
  });

  it("the GM prompt holds the deal's lines and the reason, no values, no \"club\"", () => {
    const r = load('start');
    const v = trades(r, null);
    // A package (his man for ours): the lines of both sides and the man asked about.
    let said: TradeReply | null = null;
    for (const t of v.teams) {
      for (const p of trades(r, t.id).other!.players.filter((x) => x.blocked === undefined).slice(0, 6)) {
        const a = r.call<TradeReply>({ type: 'whatItTakes', player: (p.asset as { id: string }).id });
        if (a.yes && said === null) said = a;
      }
      if (said !== null) break;
    }
    expect(said).not.toBeNull();
    const prompt = said!.said!.ask!.prompt;
    const card = said!.packages![0]!;
    for (const line of [...card.gives, ...card.gets].filter((l) => !/^\d{4} /.test(l))) expect(prompt).toContain(line);
    for (const line of [...card.gives, ...card.gets].filter((l) => /^\d{4} /.test(l))) expect(prompt).toContain(`-round pick in ${line.slice(0, 4)} (`);
    // A no, with its reason in plain words.
    const reasons: string[] = [];
    for (const t of v.teams) {
      const tv = trades(r, t.id).other!;
      const man = tv.players.find((p) => p.blocked === 'He will not waive');
      if (man === undefined) continue;
      const a = r.call<TradeReply>({ type: 'whatItTakes', player: (man.asset as { id: string }).id });
      if (a.said?.ask != null) { reasons.push(a.said.ask.prompt); break; }
    }
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain('will not agree to go');
    const prompts = [prompt, ...reasons];
    for (const p of prompts) {
      expect(p).not.toMatch(/club/i);
      expect(p).not.toMatch(/\bvalue\b|\boverall\b|\brating\b/i);
      // Below the instructions, the only numbers are years.
      for (const line of p.split('\n').slice(1)) expect(line.replace(/\b\d{4}\b/g, '')).not.toMatch(/\d/);
      expect(p).toMatch(/^You are .+, general manager of .+, on the phone with the general manager of Vancouver Canucks/);
    }
  });
});

describe("a GM's prompt is built from what the message holds", () => {
  it('the thanks after the GM takes his offer says what happened', () => {
    const r = load('offer');
    const o = trades(r, null).offers[0]!;
    const done = r.call<TradeReply>({ type: 'answerOffer', offer: o.id, accept: true });
    const prompt = done.said!.ask!.prompt;
    expect(prompt).toContain('You made him an offer and he took it.');
    expect(prompt).not.toMatch(/you said yes|put a deal to your team|you have answered/i);
    for (const line of [...o.card.gives, ...o.card.gets].filter((l) => !/^\d{4} /.test(l))) expect(prompt).toContain(line);
  });

  it('an old message: no direction or needs, no later line; a lapsed or declined offer is not asked for', () => {
    const r = load('start');
    const v = trades(r, null);
    const man = trades(r, v.teams[0]!.id).other!.players.find((p) => p.blocked === undefined)!;
    const team = v.teams[0]!.id;
    const first = r.call<TradeReply>({ type: 'whatItTakes', player: (man.asset as { id: string }).id });
    const fresh = first.said!.ask!.prompt;
    expect(fresh).toMatch(/Your team is /);
    const later = r.call<TradeReply>({ type: 'whoMoving', team });
    for (let i = 0; i < 2; i++) r.call({ type: 'sim', stop: 'week' });
    const line = thread(r, 'gm:' + team).lines.find((l) => l.id === first.said!.id)!;
    expect(line.ai).not.toBeNull();
    expect(line.ai!.prompt).not.toMatch(/Your team is |needs:/);
    expect(line.ai!.prompt).not.toContain(later.said!.text);
    // The one said today still has them.
    const today = r.call<TradeReply>({ type: 'whoMoving', team });
    expect(today.said!.ask!.prompt).toMatch(/Your team is /);

    // An offer that has lapsed, and one declined, are not asked for; an open one is.
    const o = load('offer');
    const offer = trades(o, null).offers[0]!;
    expect(thread(o, 'gm:' + offer.from).lines.find((l) => l.kind === 'offer')!.ai).not.toBeNull();
    o.call({ type: 'sim', stop: 'week' });
    const lapsed = thread(o, 'gm:' + offer.from).lines.find((l) => l.kind === 'offer')!;
    expect(lapsed.cards![0]!.state).toBe('lapsed');
    expect(lapsed.ai).toBeNull();
    const d = load('offer');
    d.call({ type: 'answerOffer', offer: offer.id, accept: false });
    expect(thread(d, 'gm:' + offer.from).lines.find((l) => l.kind === 'offer')!.ai).toBeNull();
  });
});

describe('the news', () => {
  it('an offer to the GM links to the Trades page', () => {
    const r = load('offer');
    const news = r.call<{ news: { kind: string; text: string; href?: string }[] }>({ type: 'get', view: { kind: 'home' } }).news.filter((n) => n.kind === 'trade');
    const offer = news.find((n) => / offer /.test(n.text));
    expect(offer).toBeDefined();
    expect(offer!.href).toBe('#/trades');
    for (const n of news.filter((x) => / trade /.test(x.text))) expect(n.href).toBeUndefined();
  });

  it('a stored trade item ranks between a milestone and a result', () => {
    const r = load('start');
    const st = r.handler.state()!;
    const item = (kind: 'result' | 'trade' | 'milestone', text: string) => ({ day: 5, date: '2026-10-06', kind, text, club: 'TOR' });
    const news = [item('result', 'R result'), item('trade', 'T trade'), item('milestone', 'M reaches 50 goals')];
    const out = rankNews({ ...st, news }, 12).map((n) => n.text);
    expect(out).toEqual(['M reaches 50 goals', 'T trade', 'R result']);
  });
});

describe('what else the page shows', () => {
  it('a traded pick reads "from"', () => {
    const r = load('draft');
    const st = r.handler.state()!;
    const day = r.call<DraftDayView>({ type: 'get', view: { kind: 'draftDay' } });
    expect(day.picks.length).toBeGreaterThan(0);
    const moved = day.picks.filter((k) => k.from !== undefined);
    expect(moved.length).toBeGreaterThan(0);
    for (const k of moved) expect(k.from).not.toBe(k.club);
    // The ones nobody traded carry nothing.
    expect(day.picks.some((k) => k.from === undefined)).toBe(true);
    // The lottery names the team that holds a team's first-round pick when it is another one.
    const held = day.lottery.filter((l) => l.heldBy !== undefined);
    for (const l of held) expect(st.trade!.picks.find((p) => p.year === day.year && p.round === 1 && p.original === l.club)!.owner).toBe(l.heldBy);
    for (const l of day.lottery.filter((x) => x.heldBy === undefined)) expect(st.trade!.picks.find((p) => p.year === day.year && p.round === 1 && p.original === l.club)?.owner ?? l.club).toBe(l.club);
  });

  it('the last trades read a date in the season and a word in the summer', () => {
    const r = load('offer');
    const season = trades(r, null).recent;
    expect(season.length).toBeGreaterThan(0);
    for (const x of season) expect(x.date).toMatch(/^[A-Z][a-z]{2} \d+$/);
    // The summer's trades share one calendar date: the step of the summer is said instead.
    const d = load('draft');
    const v = trades(d, null);
    expect(v.open).toBe(true);
    expect(v.deadline).toBeNull();
    const star = v.mine.players.find((p) => p.blocked === undefined)!;
    let made = false;
    for (const f of d.call<TradeReply>({ type: 'findTrade', assets: [{ kind: 'player', id: (star.asset as { id: string }).id }] }).found!) {
      if (askHis(d, f.card.deal) && d.call<TradeReply>({ type: 'proposeTrade', deal: f.card.deal }).yes === true) { made = true; break; }
    }
    expect(made).toBe(true);
    expect(trades(d, null).recent[0]!.date).toBe('Draft');
    // Older ones keep their own date.
    expect(trades(d, null).recent.slice(1).every((x) => /^[A-Z][a-z]{2} \d+$|^Draft$/.test(x.date))).toBe(true);
  });

  it("a traded man's page lists his teams this season, and only when there is more than one", () => {
    const r = load('offer');
    const st = r.handler.state()!;
    // A straight swap of two men who have played: a man with no game yet has no season line, so no teams to list.
    const plays = (p: { id: string }) => (st.stats.regular.skaters[p.id]?.gp ?? 0) > 20;
    const mine = st.clubs.find((c) => c.id === 'VAN')!.players.filter(plays);
    const deal = st.clubs.filter((c) => c.id !== 'VAN').flatMap((c) => c.players.filter(plays).flatMap((p) => mine.map((q): Deal => ({ from: 'VAN', to: c.id, gives: [asset('player', q.id)], gets: [asset('player', p.id)] }))))
      .find((d) => cannotTrade(st, d) === null)!;
    const id = (deal.gets[0] as { id: string }).id;
    expect(playerView(st, id)!.teams).toBeUndefined();
    const v = playerView(makeTrade(st, deal), id)!;
    expect(v.club).toBe('VAN');
    expect(v.teams).toEqual([deal.to, 'VAN']);
  });

  it('kept salary shows on the Contracts view', () => {
    const r = load('start');
    const st = r.handler.state()!;
    const me = st.clubs.find((c) => c.id === 'VAN')!;
    let deal: Deal | null = null;
    for (const p of me.players.slice().sort((a, b) => (b.contract?.capHit ?? 0) - (a.contract?.capHit ?? 0))) {
      for (const c of st.clubs) {
        if (deal !== null || c.id === 'VAN') continue;
        const d: Deal = { from: 'VAN', to: c.id, gives: [{ kind: 'player', id: p.id, keep: 0.5 }], gets: [] };
        if (cannotTrade(st, d) === null) deal = d;
      }
      if (deal !== null) break;
    }
    expect(deal).not.toBeNull();
    const man = me.players.find((p) => p.id === (deal!.gives[0] as { id: string }).id)!;
    const next: LeagueState = makeTrade(st, deal!);
    const v: ContractsView = contractsView(next);
    const row = v.dead.find((d) => d.kept);
    expect(row).toBeDefined();
    expect(row!.name).toBe(man.name);
    expect(row!.hits[0]).toBe(man.contract!.capHit - Math.round(man.contract!.capHit * 0.5));
    // An ordinary buy-out is not marked kept.
    expect(contractsView(st).dead.every((d) => !d.kept)).toBe(true);
    expect(trades(r, null).kept.used).toBe(0);
  });

  it('the summary carries the deadline and the days left, and null without trades', () => {
    const r = load('start');
    const st = r.handler.state()!;
    const s = r.call<Summary>({ type: 'get', view: { kind: 'summary' } });
    expect(s.trade).toEqual({ open: true, deadline: 'Mar 5', daysLeft: deadlineDay(st) - st.day, offers: 0 });
    const o = load('offer');
    const later = o.call<Summary>({ type: 'get', view: { kind: 'summary' } });
    expect(later.trade!.offers).toBe(1);
    expect(later.trade!.daysLeft).toBe(deadlineDay(o.handler.state()!) - o.handler.state()!.day);
    expect(later.trade!.daysLeft!).toBeLessThan(s.trade!.daysLeft!);
    // A league made without trades has none.
    const plain = newLeague(FILE, 'VAN', 5, { growth: true, prospects: PROS, market: true });
    expect(summary(plain).trade).toBeNull();
  });
});
