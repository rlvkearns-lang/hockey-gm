/**
 * What the page is told of a prospect: the staff's numbers, the report and the games, and nothing else. Run on a league played four months (the staff has watched
 * some of the class), a fresh league (nobody watched), a closed season (the summer step) and a save from before scouting.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import { TUNING, isRealProspect, newLeague, simUntil, type CompPlayer, type LeagueFile, type LeagueState, type ProspectsFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { draftBoardView, prospectPanelView, prospectView, prospectsView } from './views-prospects';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const PAST = (compsJson as unknown as { players: CompPlayer[] }).players;
const fresh = (): LeagueState => newLeague(FILE, 'VAN', 1, { growth: true, prospects: PROS });
const keysDeep = (x: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(x)) x.forEach((e) => keysDeep(e, out));
  else if (x !== null && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.add(k); keysDeep(v, out); }
  return out;
};
/** Fields that are the league's own secrets: a view never has one of these keys, at any depth. */
const SECRET = ['value', 'level', 'ceil', 'ability', 'leaning', 'primary', 'secondary', 'noise', 'gNoise'];

let four: LeagueState;
beforeAll(() => { four = simUntil(fresh(), simulateQuick, { date: '2027-02-10' }); }, 120000);

describe('an unscouted row', () => {
  const st = fresh();
  const rows = draftBoardView(st).rows;
  it('carries no stars, range, role, type, level now or confidence, and shows how often he was seen: never', () => {
    expect(rows.length).toBe(300);
    for (const r of rows) {
      expect(r).toMatchObject({ scouted: false, seen: 0, stars: null, range: null, role: null, type: null, now: null, sure: null, gem: false, word: false, sent: false });
    }
  });
  it('his panel says he is not scouted, has no report and offers to send a scout', () => {
    const v = prospectPanelView(st, rows[0]!.id, PAST);
    expect(v.headline).toEqual(['NOT SCOUTED']);
    expect(v).toMatchObject({ report: null, ourRank: null, consensus: null, canSend: true, canDraft: false, real: false });
    expect(v.row.rank).toBe(1);
  });
  it('the same on the Prospects page and the card, for a man the team holds', () => {
    const held = prospectsView(st, 'TOR', PAST).rows;
    expect(held.length).toBeGreaterThan(3);
    expect(held.every((r) => !r.scouted && r.stars === null && r.range === null)).toBe(true);
    expect(prospectView(st, held[0]!.id, PAST)).toMatchObject({ scouted: false, stars: null });
  });
});

describe('after four months', () => {
  it('some of the class is scouted: stars, a range inside 0 to 99, a role, a type, a level now and how sure', () => {
    const rows = draftBoardView(four, PAST).rows;
    const got = rows.filter((r) => r.scouted);
    expect(got.length).toBeGreaterThan(20);
    expect(got.length).toBeLessThan(300);
    for (const r of got) {
      expect(r.seen).toBeGreaterThan(0);
      expect(r.stars).toBeGreaterThanOrEqual(0.5);
      expect(r.range![0]).toBeLessThanOrEqual(r.range![1]);
      expect(r.range![1]).toBeLessThanOrEqual(99);
      expect(typeof r.role).toBe('string');
      expect(['low', 'medium', 'high']).toContain(r.sure);
      expect(r.now).toBeGreaterThan(0);
      // The type is the report's, earned by viewings: known from the reveal step on, null before it (a real prospect has none).
      if (r.seen >= TUNING.scouting.reveal.type) expect(typeof r.type).toBe('string');
      else expect(r.type).toBeNull();
    }
    expect(rows.filter((r) => !r.scouted).every((r) => r.stars === null && r.type === null && r.seen === 0)).toBe(true);
    // The public rank is the public rank: 1..n in order.
    expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
  });
  it('has gems, scout\'s words and statistics beyond points', () => {
    const rows = draftBoardView(four, PAST).rows;
    expect(rows.some((r) => r.gem)).toBe(true);
    expect(rows.some((r) => r.word)).toBe(true);
    const sk = rows.filter((r) => r.position !== 'G' && r.gp > 0);
    expect(sk.length).toBeGreaterThan(100);
    expect(sk.every((r) => r.s !== null && r.s >= 0 && r.pim !== null && r.pim >= 0 && r.plusMinus !== null)).toBe(true);
    expect(sk.some((r) => r.s! > 0)).toBe(true);
  });
  it('a row\'s word is true exactly when the lead scout has a note on him; a man with a note has a prompt', () => {
    const rows = draftBoardView(four, PAST).rows.filter((r) => r.scouted);
    for (const r of rows.slice(0, 60)) {
      const v = prospectPanelView(four, r.id, PAST);
      expect(r.word, r.id).toBe(v.report !== null && v.report.said !== null);
      expect(v.ai === null, r.id).toBe(!r.word);
    }
    expect(rows.some((r) => !r.word)).toBe(true);
  });
  it('the call column: a gem has the spots above the lists, a bust the spots below as a negative, the rest null; the headline never says OVERRATED', () => {
    const rows = draftBoardView(four, PAST).rows;
    for (const r of rows) {
      expect(r.gem && r.bust).toBe(false);
      if (r.gem) { expect(r.call!).toBeGreaterThan(0); expect(r.gemKind).not.toBeNull(); }
      else if (r.bust) { expect(r.call!).toBeLessThan(0); expect(r.gemKind).toBeNull(); }
      else expect(r.call).toBeNull();
    }
    expect(rows.some((r) => r.gem)).toBe(true);
    for (const r of rows.filter((x) => x.scouted).slice(0, 80)) {
      const v = prospectPanelView(four, r.id, PAST);
      expect(v.headline.join(' ')).not.toContain('OVERRATED');
      if (v.report !== null) expect(r.bust).toBe(v.report.bust);
    }
  });
  it('no row, panel or card carries a secret key, at any depth', () => {
    const board = draftBoardView(four, PAST);
    const ids = board.rows.filter((r) => r.scouted).slice(0, 25).map((r) => r.id);
    const panels = ids.map((id) => prospectPanelView(four, id, PAST));
    const all: unknown[] = [board, prospectsView(four, 'VAN', PAST), prospectView(four, ids[0]!, PAST), ...panels];
    for (const x of all) {
      const keys = keysDeep(x);
      for (const k of SECRET) expect(keys.has(k), k).toBe(false);
      // A confidence is only ever a word (a scout's own `sure` is a number and never leaves the league).
      expect(JSON.stringify(x)).not.toMatch(/"sure":\d/);
    }
    expect(panels.every((p) => ['low', 'medium', 'high', null].includes(p.row.sure as never))).toBe(true);
  });
  it('a gem\'s panel opens with the mark, the kind and how many places higher, then seen and the scout', () => {
    const gem = draftBoardView(four, PAST).rows.find((r) => r.gem)!;
    const v = prospectPanelView(four, gem.id, PAST);
    expect(v.headline[0]).toMatch(/^◆ (BOOM OR BUST|READY EARLY|SLEEPER|LATE BLOOMER)$/);
    expect(v.headline[1]).toMatch(/^\d+ SPOTS HIGHER$/);
    expect(v.headline[2]).toBe(`SEEN ${gem.seen}×`);
    expect(v.headline[3]).toMatch(/ SCOUT$|^[A-Z .'-]+$/);
    expect(v.ourRank!).toBeLessThan(v.consensus!);
    expect(v.canSend).toBe(true);
    expect(v.report).not.toBeNull();
  });
  it('a scouted class member\'s panel carries the report, the games with the seen dots and the season cells', () => {
    const r = draftBoardView(four, PAST).rows.find((x) => x.scouted && x.position !== 'G' && x.gp > 8 && x.seen > 3)!;
    const v = prospectPanelView(four, r.id, PAST);
    expect(v.report!.type).toBe(r.type);
    expect(v.report!.strengths.length).toBeGreaterThan(0);
    expect(v.games).toHaveLength(7);
    expect(v.season.map((c) => c.k)).toEqual(['GP', 'G', 'A', 'P', '+/−']);
    expect(v.season[0]!.v).toBe(String(r.gp));
    expect(v.league).toMatchObject({ name: r.league, grade: r.grade });
    expect(v.league.ppg).toBe((r.p / r.gp).toFixed(2));
    expect(v.bio.height).toBeGreaterThan(60);
  });
  it('a goalie\'s season cells are games and save percentage; his games are shots against and goals against', () => {
    const r = draftBoardView(four, PAST).rows.find((x) => x.position === 'G' && x.gp > 8)!;
    const v = prospectPanelView(four, r.id, PAST);
    expect(v.season.map((c) => c.k)).toEqual(['GP', 'SV%']);
    expect(v.league.ppg).toBe('—');
    expect(v.games.every((g) => g.sa > 0 && g.toi === '60:00')).toBe(true);
  });
  it('the report names a comp, a past player as plain text (no id) and a league player with an id', () => {
    const reports = draftBoardView(four, PAST).rows.filter((r) => r.scouted && !isRealProspect({ id: r.id } as never)).map((r) => prospectPanelView(four, r.id, PAST).report!);
    const comps = reports.map((r) => r.comp).filter((c) => c !== null);
    expect(comps.length).toBeGreaterThan(0);
    for (const c of comps) expect(c!.name.length).toBeGreaterThan(2);
    // Past players come only from the file handed in: without it every comp is a player of the league now.
    const without = draftBoardView(four).rows.filter((r) => r.scouted).map((r) => prospectPanelView(four, r.id).report).filter((r) => r !== null);
    expect(without.every((r) => r!.comp === null || r!.comp.id !== null)).toBe(true);
    expect(comps.some((c) => c!.id === null)).toBe(true);
  });
});

describe('a real prospect', () => {
  it('with thirty viewings has numbers and no written part, on the board, the page and the panel', () => {
    const real = four.prospects!.find((p) => isRealProspect(p) && p.club !== null)!;
    const st: LeagueState = { ...four, viewings: { ...four.viewings, [real.id]: [30, ...(four.scouts ?? []).slice(1).map(() => 0)] } };
    const v = prospectPanelView(st, real.id, PAST);
    expect(v.real).toBe(true);
    expect(v.report).toBeNull();
    expect(v.row).toMatchObject({ scouted: true, seen: 30, type: null, word: false });
    expect(v.row.range).not.toBeNull();
    expect(v.headline.join(' ')).toContain('SEEN 30×');
    // A held man of an older class has no rank, real or made up (ledger S.33): the board of his draft year has moved on.
    expect(st.draft?.year ?? 0).not.toBe(real.year);
    expect(v.ourRank).toBeNull();
    expect(v.consensus).toBeNull();
    const held = prospectsView(st, real.club!, PAST).rows.find((r) => r.id === real.id)!;
    expect(held).toMatchObject({ scouted: true, type: null, word: false });
    const card = prospectView(st, real.id, PAST);
    expect(card.type).toBeNull();
    expect(v.headline).toEqual(['SEEN 30\u00D7', expect.stringMatching(/ SCOUT$|^[A-Z .'-]+$/)]);
    expect(held.gem).toBe(false);
    const keys = keysDeep(v);
    // The row's own `comp` is the new key: null for a real prospect, who has no written part.
    expect(v.row.comp).toBeNull();
    for (const k of ['traits', 'likes', 'worries', 'character', 'take']) expect(keys.has(k), k).toBe(false);
  });
});

describe('Send a scout is offered only while a monthly step is left before the draft', () => {
  const unscouted = (st: LeagueState): string => draftBoardView(st, PAST).rows.filter((r) => !r.scouted && !r.sent).at(-1)!.id;
  it('offered with months left, not once April\'s step has run, not in the playoffs or the summer', () => {
    expect(prospectPanelView(fresh(), unscouted(fresh()), PAST).canSend).toBe(true);
    expect(prospectPanelView(four, unscouted(four), PAST).canSend).toBe(true);
    const late = simUntil(four, simulateQuick, { date: '2027-04-02' });
    expect(late.phase).toBe('regular');
    expect(prospectPanelView(late, unscouted(late), PAST)).toMatchObject({ canSend: false, row: { scouted: false, sent: false }, headline: ['NOT SCOUTED'] });
    const po = simUntil(late, simulateQuick, 'end');
    expect(prospectPanelView(po, unscouted(po), PAST).canSend).toBe(false);
  }, 120000);
});

describe('a held man of an older class has no rank and no gem line', () => {
  let gemId: string | undefined, rankedId: string | undefined;
  beforeAll(() => {
    const rows = draftBoardView(four, PAST).rows.filter((r) => r.scouted && !r.real);
    gemId = rows.find((r) => r.gem)?.id; rankedId = rows.find((r) => r.ourRank !== null)?.id;
  });
  /** The man taken by the user's team, on draft day (this season) or after the next season has begun. */
  const held = (id: string, season?: string): LeagueState => ({
    ...four, ...(season === undefined ? {} : { season }), prospects: four.prospects!.map((p) => (p.id === id ? { ...p, club: 'VAN', picked: [1, 5] as [number, number] } : p)),
  });
  it('the cases exist: a scouted man with a gem and one with a rank', () => {
    expect(gemId).toBeDefined(); expect(rankedId).toBeDefined();
  });
  it('on draft day and the rest of that summer he still has them', () => {
    const st = held(gemId!);
    const row = prospectsView(st, 'VAN', PAST).rows.find((r) => r.id === gemId)!;
    expect(row.gem).toBe(true); expect(row.ourRank).not.toBeNull();
    const v = prospectPanelView(st, gemId!, PAST);
    expect(v.ourRank).not.toBeNull(); expect(v.consensus).not.toBeNull();
    expect(v.headline.some((l) => l.startsWith('◆'))).toBe(true);
  });
  it('after the next season has begun: no rank, no consensus, no gem, no flag, on his row, his card and his panel', () => {
    for (const id of [gemId!, rankedId!]) {
      const st = held(id, '2027-28');
      const row = prospectsView(st, 'VAN', PAST).rows.find((r) => r.id === id)!;
      expect(row).toMatchObject({ gem: false, ourRank: null, scouted: true });
      expect(prospectView(st, id, PAST)).toMatchObject({ gem: false, ourRank: null });
      const v = prospectPanelView(st, id, PAST);
      expect(v).toMatchObject({ ourRank: null, consensus: null });
      expect(v.row).toMatchObject({ gem: false, ourRank: null });
      expect(v.headline.some((l) => /◆|SPOTS|OVERRATED|SAFE PICK|SLEEPER/.test(l))).toBe(false);
    }
  });
});
