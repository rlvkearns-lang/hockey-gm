/**
 * Draft day in the worker: the season closes with the draft open, the lottery is turned over a place at a time, the GM picks by hand or hands the rest
 * to the staff, a refused pick changes nothing, the summer finishes, and what is shown never runs ahead of what is turned over or made.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import type { LeagueFile, ProspectsFile } from '@hockey/league';
import type { DraftBoardView, DraftReply, FromWorker, HomeView, OffseasonView, Request, Summary, TickersView } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;

function rig() {
  const handler = createHandler(undefined, FILE, undefined, undefined, PROS);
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
const board = (r: R) => r.call<DraftBoardView>({ type: 'get', view: { kind: 'draftBoard' } });
const day = (r: R) => board(r).day!;
const off = (r: R) => r.call<OffseasonView>({ type: 'get', view: { kind: 'offseason' } });
const save = (r: R) => r.call<string>({ type: 'get', view: { kind: 'save' } });
const reveal = (r: R, all = false) => r.call<DraftReply>({ type: 'lotteryReveal', ...(all ? { all } : {}) });
const sim = (r: R, until: 'mine' | 'end' | 'next') => r.call<DraftReply>({ type: 'draftSim', until });
const nameOf = (r: R, id: string): string => r.handler.state()!.clubs.find((c) => c.id === id)!.name;
const keysDeep = (x: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(x)) x.forEach((e) => keysDeep(e, out));
  else if (x !== null && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.add(k); keysDeep(v, out); }
  return out;
};

let closed: string;
beforeAll(() => {
  const r = rig();
  r.call({ type: 'new', club: 'VAN', seed: 14 });
  expect(r.call<{ summary: Summary }>({ type: 'sim', stop: 'end' }).summary.phase).toBe('offseason');
  closed = save(r);
}, 120000);
/** A fresh worker holding the season just closed, the draft open and nothing turned over. */
const open = (): R => { const r = rig(); r.call({ type: 'load', json: closed }); return r; };

describe('draft day: the season closes with the draft open', () => {
  it('the off-season view carries an open draft with nothing turned over and nothing given away', () => {
    const r = open();
    const v = off(r);
    expect(v.draft).toMatchObject({ year: 2027, lotteryOf: 16, lottery: [], picks: [], at: 0, onClock: null, mineNext: null, auto: false, done: false });
    expect(v.drafted).toBeUndefined();
    expect(v.rookies).toEqual([]);
    expect(r.handler.state()!.draft!.done).toBe(false);
    expect(board(r).day).toEqual(v.draft);
    expect(board(r).rows).toHaveLength(300);
  });

  it('turns the lottery over from the 16th place up, one at a time, and "Reveal all" turns over the rest', () => {
    const r = open();
    let v = reveal(r).board.day!;
    expect(v.lottery.map((l) => l.after)).toEqual([16]);
    expect(v.picks).toEqual([]);
    v = reveal(r).board.day!;
    expect(v.lottery.map((l) => l.after)).toEqual([16, 15]);
    v = reveal(r, true).board.day!;
    expect(v.lottery.map((l) => l.after)).toEqual(Array.from({ length: 16 }, (_, i) => 16 - i));
    expect(new Set(v.lottery.map((l) => l.club)).size).toBe(16);
    expect(v.lottery.every((l) => l.name.length > 3 && typeof l.before === 'number')).toBe(true);
    // All turned over: the order and the first pick on the clock show.
    expect(v.picks).toHaveLength(224);
    expect(v.onClock).toMatchObject({ round: 1, overall: 1 });
    expect(v.picks[0]!.club).toBe(v.lottery[15]!.club);
    expect(reveal(r).board.day!.lottery).toHaveLength(16);
  });

  it('the places turned over survive a save and a load, and a hidden place is not in the save-driven view either', () => {
    const r = open();
    for (let i = 0; i < 5; i++) reveal(r);
    const json = save(r);
    const b = rig();
    expect(b.call<Summary>({ type: 'load', json }).phase).toBe('offseason');
    const v = day(b);
    expect(v.lottery).toHaveLength(5);
    expect(v.lottery.map((l) => l.after)).toEqual([16, 15, 14, 13, 12]);
    expect(b.handler.state()!.draft!.shown).toBe(5);
    expect(v.picks).toEqual([]);
  });

  it('carries nothing hidden: no level, no ceiling', () => {
    const r = open();
    reveal(r, true);
    sim(r, 'next');
    expect(keysDeep(board(r)).has('level')).toBe(false);
    expect(keysDeep(board(r)).has('ceil')).toBe(false);
    expect(keysDeep(off(r)).has('level')).toBe(false);
  });
});

describe('draft day: picks', () => {
  it('"Next pick" makes exactly one pick, by the team on the clock; a rival\'s pick appears as a fact', () => {
    const r = open();
    reveal(r, true);
    const first = day(r).picks[0]!;
    expect(first.mine).toBe(false);
    const a = sim(r, 'next').board.day!;
    expect(a.at).toBe(1);
    expect(a.picks.filter((p) => p.prospect !== null)).toHaveLength(1);
    expect(a.picks[0]!.prospect).toMatchObject({ name: expect.any(String), position: expect.any(String), id: expect.any(String) });
    expect(a.picks[0]!.club).toBe(first.club);
    expect(a.onClock).toMatchObject({ overall: 2 });
    // The pick left the board.
    expect(sim(r, 'next').board.rows.some((x) => x.id === a.picks[0]!.prospect!.id)).toBe(false);
  });

  it('"Sim to my pick" stops with the GM on the clock, and "Next pick" there does nothing', () => {
    const r = open();
    const a = sim(r, 'mine').board.day!;
    expect(a.onClock!.mine).toBe(true);
    expect(a.onClock!.club).toBe('VAN');
    expect(a.mineNext).toEqual({ round: a.onClock!.round, overall: a.onClock!.overall });
    const again = sim(r, 'next').board.day!;
    expect(again.at).toBe(a.at);
    expect(again.picks).toEqual(a.picks);
    // Everything before his pick was made, nothing after it.
    expect(a.picks.slice(0, a.at).every((p) => p.prospect !== null)).toBe(true);
    expect(a.picks.slice(a.at).every((p) => p.prospect === null)).toBe(true);
  });

  it('"Draft" on a row makes that pick; the next rivals\' picks are not made until asked', () => {
    const r = open();
    const a = sim(r, 'mine').board;
    const want = a.rows[3]!;
    const d = r.call<DraftReply>({ type: 'draftPick', prospect: want.id });
    expect(d.refused).toBeUndefined();
    const v = d.board.day!;
    expect(v.at).toBe(a.day!.at + 1);
    expect(v.picks[a.day!.at]!.prospect).toMatchObject({ id: want.id, name: want.name, position: want.position });
    expect(v.picks[a.day!.at]!.mine).toBe(true);
    expect(v.picks.slice(v.at).every((p) => p.prospect === null)).toBe(true);
    expect(d.board.rows.some((x) => x.id === want.id)).toBe(false);
    expect(d.board.rows).toHaveLength(a.rows.length - 1);
  });

  it('a second "Draft" on a man who is gone is refused and the view is unchanged', () => {
    const r = open();
    const a = sim(r, 'mine').board;
    const want = a.rows[0]!;
    const first = r.call<DraftReply>({ type: 'draftPick', prospect: want.id });
    const next = sim(r, 'next').board;
    expect(next.day!.at).toBe(first.board.day!.at + 1);
    const before = JSON.stringify(board(r));
    // The GM is not on the clock now (a rival is): refused, and so is a man who is gone.
    const stateBefore = JSON.stringify(r.handler.state());
    const late = r.call<DraftReply>({ type: 'draftPick', prospect: a.rows[1]!.id });
    expect(late.refused).toBeDefined();
    expect(JSON.stringify(late.board)).toBe(before);
    expect(JSON.stringify(r.handler.state())).toBe(stateBefore);
    const gone = r.call<DraftReply>({ type: 'draftPick', prospect: want.id });
    expect(gone.refused).toBeDefined();
    expect(JSON.stringify(gone.board)).toBe(before);
    expect(JSON.stringify(r.handler.state())).toBe(stateBefore);
  });

  it('a pick of his own is refused while a man is gone even with his team on the clock', () => {
    const r = open();
    const a = sim(r, 'mine').board;
    expect(a.day!.onClock!.mine).toBe(true);
    expect(a.day!.at).toBeGreaterThan(0);
    // A man a rival really took: not on the board now.
    const taken = a.day!.picks[0]!.prospect!;
    expect(a.rows.some((x) => x.id === taken.id)).toBe(false);
    const before = JSON.stringify(board(r));
    const stateBefore = JSON.stringify(r.handler.state());
    const reply = r.call<DraftReply>({ type: 'draftPick', prospect: taken.id });
    expect(reply.refused).toMatch(/not available/);
    expect(JSON.stringify(reply.board)).toBe(before);
    expect(JSON.stringify(r.handler.state())).toBe(stateBefore);
  });

  it('a pick out of turn is refused with the league\'s words; one after the draft is over shows the board with no refusal; an unknown error surfaces', () => {
    const r = open();
    const early = r.call<DraftReply>({ type: 'draftPick', prospect: board(r).rows[0]!.id });
    expect(early.refused).toMatch(/on the clock/);
    sim(r, 'end');
    const late = r.call<DraftReply>({ type: 'draftPick', prospect: 'anybody' });
    expect(late.refused).toBeUndefined();
    expect(late.board.day!.done).toBe(true);
    const bad = open();
    sim(bad, 'mine');
    (bad.handler.state() as { prospects?: unknown }).prospects = undefined;
    expect(() => bad.call<DraftReply>({ type: 'draftPick', prospect: 'x' })).toThrow(/^(?!.*(on the clock|not available|draft is over|no draft))/);
  });

  it('"Auto draft" then "Sim to my pick" finishes the draft: seven picks of his, the new players listed', () => {
    const r = open();
    sim(r, 'mine');
    expect(r.call<DraftReply>({ type: 'draftAuto', on: true }).board.day!.auto).toBe(true);
    const end = sim(r, 'mine').board.day!;
    expect(end.done).toBe(true);
    expect(end.onClock).toBeNull();
    expect(end.picks.filter((p) => p.prospect === null)).toHaveLength(0);
    r.call({ type: 'marketSim' });
    const v = off(r);
    expect(v.drafted).toHaveLength(7);
    expect(v.drafted!.map((x) => x.round)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(v.drafted!.every((x) => x.name.length > 0 && x.position.length > 0 && x.overall >= 1)).toBe(true);
    expect(v.draft!.done).toBe(true);
    expect(v.rookies.length).toBeGreaterThanOrEqual(0);
    // Whoever was not picked stays on the board.
    expect(board(r).rows.length).toBeGreaterThan(0);
    expect(board(r).rows.every((x) => x.club === null)).toBe(true);
  });

  it('"Auto draft" off hands his picks back', () => {
    const r = open();
    r.call({ type: 'draftAuto', on: true });
    expect(r.call<DraftReply>({ type: 'draftAuto', on: false }).board.day!.auto).toBe(false);
    expect(sim(r, 'mine').board.day!.onClock!.mine).toBe(true);
  });

  it('the season cannot start with the draft open (or with the GM on the clock); once the staff finish it, it starts', () => {
    const r = open();
    expect(() => r.call({ type: 'nextSeason' })).toThrow('the draft is not finished');
    sim(r, 'end');
    expect(() => r.call({ type: 'nextSeason' })).toThrow('the summer is not finished');
    r.call({ type: 'marketSim' });
    expect(r.call<Summary>({ type: 'nextSeason' })).toMatchObject({ season: '2027-28', phase: 'regular' });
    expect(r.handler.state()!.draft).toBeUndefined();
    const b = open();
    sim(b, 'mine');
    expect(() => b.call({ type: 'nextSeason' })).toThrow('the draft is not finished');
    sim(b, 'end');
    b.call({ type: 'marketSim' });
    expect(b.call<Summary>({ type: 'nextSeason' }).phase).toBe('regular');
    const st = b.handler.state()!;
    expect(st.draft).toBeUndefined();
    expect(st.offseason).toBeNull();
  });

  it('a save made mid-draft loads on the same pick, with the same picks made', () => {
    const r = open();
    sim(r, 'mine');
    const m = r.call<DraftReply>({ type: 'draftPick', prospect: board(r).rows[2]!.id });
    sim(r, 'next');
    const was = m.board.day!.at;
    const here = day(r);
    const b = rig();
    b.call({ type: 'load', json: save(r) });
    const v = day(b);
    expect(v).toEqual(here);
    expect(v.at).toBe(was + 1);
    expect(sim(b, 'next').board.day!.at).toBe(v.at + 1);
  });

  it('with nobody of the class left and the GM on the clock, the staff finish the summer', () => {
    const r = open();
    const st = r.handler.state()!;
    const year = st.draft!.year;
    st.prospects = st.prospects!.map((p) => (p.year === year && p.club === null ? { ...p, club: 'BOS', picked: [7, 224] as [number, number] } : p));
    expect(board(r).rows).toEqual([]);
    const v = sim(r, 'mine').board.day!;
    expect(v.done).toBe(true);
    expect(v.onClock).toBeNull();
    expect(r.handler.state()!.draft!.done).toBe(true);
    expect(off(r).draft!.done).toBe(true);
  });
});

describe('draft day: the news', () => {
  const posts = (r: R) => r.call<TickersView>({ type: 'get', view: { kind: 'tickers' } }).posts;
  const news = (r: R) => r.call<HomeView>({ type: 'get', view: { kind: 'home' } }).news.map((n) => n.text);

  it('says nothing of the lottery before a place is turned over, and the league\'s own lottery line is not shown early', () => {
    const r = open();
    expect(news(r).filter((t) => /lottery|select/i.test(t))).toEqual([]);
    expect(posts(r).filter((p) => /lottery|select|pick/i.test(p.text))).toEqual([]);
  });

  it('tells a place only once it is turned over, as a plain fact', () => {
    const r = open();
    const winners = r.handler.state()!.draft!.lottery.filter((l) => l.after < l.before).map((l) => l.club);
    expect(winners.length).toBeGreaterThan(0);
    for (let i = 0; i < 15; i++) reveal(r);
    expect(news(r).filter((t) => /win the lottery/.test(t))).toEqual([]);
    reveal(r);
    const lines = news(r).filter((t) => /lottery|move up/.test(t));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((t) => /^[A-Z][A-Za-z.' -]+ (win the lottery|move up to \d+(st|nd|rd|th))$/.test(t))).toBe(true);
    const top = r.handler.state()!.draft!.lottery.find((l) => l.after === 1)!;
    if (top.before > 1) expect(lines).toContain(`${nameOf(r, top.club)} win the lottery`);
  });

  it('lines for picks appear only for picks already made', () => {
    const r = open();
    reveal(r, true);
    expect(news(r).filter((t) => / select /.test(t))).toEqual([]);
    sim(r, 'next');
    const v = day(r);
    expect(v.at).toBe(1);
    const made = v.picks[0]!;
    expect(news(r)).toContain(`${nameOf(r, made.club)} select ${made.prospect!.name}, 1st overall`);
    expect(news(r).filter((t) => / select /.test(t))).toHaveLength(1);
    const not = v.picks[1]!;
    expect(news(r).some((t) => t.startsWith(nameOf(r, not.club)) && / select /.test(t))).toBe(not.club === made.club);
    const say = posts(r).filter((p) => p.text.includes(made.prospect!.name));
    expect(say).toHaveLength(1);
    expect(say[0]!.text).not.toMatch(/\bclub\b/i);
    expect(say[0]!.text).not.toMatch(/\b(says?|said|told|according)\b/i);
  });
});

describe('a save from before the draft', () => {
  it('loads part-way through a season, plays on, drafts, closes and starts the next season without an error', () => {
    const maker = rig();
    maker.call({ type: 'new', club: 'VAN', seed: 11 });
    const old = JSON.parse(save(maker)) as Record<string, unknown>;
    for (const k of ['prospects', 'draft', 'starred', 'lotteryWins']) delete old[k];
    expect(old.version).toBe(3);
    const r = rig();
    r.call({ type: 'load', json: JSON.stringify(old) });
    r.call({ type: 'sim', stop: { date: '2027-01-20' } });
    expect(r.handler.state()!.prospects!.length).toBeGreaterThan(0);
    expect(r.call<{ summary: Summary }>({ type: 'sim', stop: 'end' }).summary.phase).toBe('offseason');
    const v = board(r);
    expect(v.rows.length).toBeGreaterThan(100);
    expect(v.day).toMatchObject({ lotteryOf: 16, done: false });
    reveal(r, true);
    expect(sim(r, 'end').board.day!.done).toBe(true);
    r.call({ type: 'marketSim' });
    expect(off(r).drafted!.length).toBeGreaterThan(0);
    const next = r.call<{ phase: string }>({ type: 'nextSeason' });
    expect(next).toBeDefined();
    expect(r.handler.state()!.offseason).toBeNull();
    expect(r.handler.state()!.season).toBe('2027-28');
    const now = board(r);
    expect(now.year).toBe(2028);
    expect(now.rows.length).toBeGreaterThan(100);
    const pools = r.call<{ rows: unknown[] }>({ type: 'get', view: { kind: 'prospects', club: 'VAN' } });
    expect(pools.rows.length).toBeGreaterThan(0);
  }, 240000);
});
