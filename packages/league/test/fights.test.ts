/**
 * Penalties-real Task 3, the league's part: fights in the players' sums and totals (a save from before has none: read as 0),
 * and the heat the league gives each game (a rivalry; a playoff series, game by game).
 */
import { describe, expect, it } from 'vitest';
import { TUNING as SIM } from '@hockey/sim';
import type { GameSimulator, SimResult, SimSetup } from '@hockey/sim';
import { loadFromJson, newLeague, saveToJson, simUntil, skaterTotals, type LeagueState } from '../src/index';
import { addGame } from '../src/stats';
import { fakeSim, leagueFile } from './helpers';

/** The fake simulator, with every fight made by the first two skaters of each side (one each) and each setup's heat noted. */
function sims(heats: { id: string; home: string; away: string; kind: string; heat: number | undefined }[]): GameSimulator {
  const base = fakeSim();
  return (setup: SimSetup) => {
    heats.push({ id: String(setup.seed), home: setup.home.abbr, away: setup.away.abbr, kind: setup.kind, heat: setup.heat });
    const r = base(setup);
    for (const side of ['home', 'away'] as const) { const l = r.skaters.find((x) => x.side === side)!; l.fights = 1; l.pim = 5; }
    return r;
  };
}

describe('fights in the players\' totals', () => {
  const file = leagueFile();
  const play = (): LeagueState => {
    const st = newLeague(file, file.clubs[0]!.id, 1);
    return simUntil(st, sims([]), { date: st.schedule[40]!.date }, () => {});
  };

  it('sums the fights of each game into the skater\'s sums and totals', () => {
    const st = play();
    const total = skaterTotals(st);
    expect(total.length).toBeGreaterThan(0);
    const fights = total.reduce((a, t) => a + t.fights, 0);
    expect(fights).toBeGreaterThan(0);
    for (const t of total) expect(t.fights).toBe(st.stats.regular.skaters[t.id]!.fights);
    expect(fights).toBe(Object.values(st.stats.regular.skaters).reduce((a, s) => a + (s.fights ?? 0), 0));
  });

  it('reads a save from before (no fights in its sums) as 0, and goes on counting from there', () => {
    const st = play();
    const old = JSON.parse(saveToJson(st)) as { stats: { regular: { skaters: Record<string, Record<string, unknown>> }; playoffs: { skaters: Record<string, Record<string, unknown>> } } };
    for (const book of [old.stats.regular, old.stats.playoffs]) for (const s of Object.values(book.skaters)) delete s.fights;
    const loaded = loadFromJson(JSON.stringify(old));
    for (const t of skaterTotals(loaded)) expect(t.fights).toBe(0);
    const more = simUntil(loaded, sims([]), { date: loaded.schedule[80]!.date }, () => {});
    const after = skaterTotals(more);
    expect(after.some((t) => t.fights > 0)).toBe(true);
    for (const t of after) expect(Number.isFinite(t.fights)).toBe(true);
  });

  it('adds a game to sums that lack fights without making NaN', () => {
    const r = { skaters: [{ id: 'p1', side: 'home', goals: 0, assists: 0, plusMinus: 0, pim: 5, fights: 2, ppGoals: 0, ppAssists: 0, shGoals: 0, shAssists: 0, gwg: 0, shots: 0, hits: 0, blocks: 0, faceoffsWon: 0, faceoffsLost: 0, giveaways: 0, takeaways: 0, toi: 0, toiPp: 0, toiSh: 0 }], goalies: [] } as unknown as SimResult;
    const book = { skaters: { p1: { club: 'x', gp: 0, g: 0, a: 0, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 0, toiPp: 0, toiSh: 0 } }, goalies: {} };
    addGame(book, r, { home: 'x', away: 'y' }, false);
    addGame(book, r, { home: 'x', away: 'y' }, false);
    expect(book.skaters.p1).toMatchObject({ fights: 4, pim: 10 });
  });
});

describe('the heat the league gives a game', () => {
  const file = leagueFile();

  it('gives two clubs of one division the rivalry heat and other pairs none, in the regular season', () => {
    const heats: Parameters<typeof sims>[0] = [];
    const st = newLeague(file, file.clubs[0]!.id, 1);
    simUntil(st, sims(heats), { date: st.schedule[300]!.date }, () => {});
    const division = new Map(file.clubs.map((c) => [c.id, c.division]));
    let rivals = 0, others = 0;
    expect(heats.length).toBeGreaterThan(200);
    for (const h of heats) {
      if (division.get(h.home) === division.get(h.away)) { rivals++; expect(h.heat).toBe(SIM.heat.rival); }
      else { others++; expect(h.heat ?? 0).toBe(0); }
    }
    expect(rivals).toBeGreaterThan(0);
    expect(others).toBeGreaterThan(0);
  });

  it('adds the series heat for each game of a playoff series already played', () => {
    const heats: Parameters<typeof sims>[0] = [];
    const st = newLeague(file, file.clubs[0]!.id, 1);
    simUntil(st, sims(heats), 'end', () => {});
    const division = new Map(file.clubs.map((c) => [c.id, c.division]));
    const playoff = heats.filter((h) => h.kind === 'playoff');
    expect(playoff.length).toBeGreaterThan(20);
    // The n-th game between two clubs of a series has played n-1 games before it.
    const seen = new Map<string, number>();
    let later = 0;
    for (const h of playoff) {
      const key = [h.home, h.away].sort().join('|');
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const rival = division.get(h.home) === division.get(h.away) ? SIM.heat.rival : 0;
      expect(h.heat).toBeCloseTo(rival + SIM.heat.series * n, 9);
      if (n > 0) later++;
    }
    expect(later).toBeGreaterThan(0);
  });
});
