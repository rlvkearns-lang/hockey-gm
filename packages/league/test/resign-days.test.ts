/** The re-signing window runs five days: each computer team signs on its own day, the close is the same as the one-step close, thinking men answer before it. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { advanceMarket, draftSim, loadFromJson, marketSim, newLeague, offerResign, openSummer, saveToJson, setDraftAuto, simUntil, skipResign, teamResignDay, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { closeResign } from '../src/market';
import { needOf } from '../src/resign-talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const D = TUNING.market.resign.days;
const mk = (seed: number): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true });
const played = (st: LeagueState): LeagueState => simUntil(st, fakeSim(), 'end');
const summerOf = (seed: number): LeagueState => draftSim(setDraftAuto(openSummer(played(mk(seed))), true), 'end');
const men = (st: LeagueState) => st.clubs.flatMap((c) => c.players);
const van = (st: LeagueState) => st.clubs.find((c) => c.id === 'VAN')!;

const SEEDS = [3, 5, 8];
const drafted: Record<number, LeagueState> = {};
beforeAll(() => { for (const s of SEEDS) drafted[s] = summerOf(s); }, 300000);

/** Everything the close decides: the signed men and their terms, every team's men, the pool. */
const outcome = (st: LeagueState) => ({
  signed: st.market!.signed.filter((s) => s.kind === 'resign' || s.kind === 'qualify').map((s) => ({ id: s.id, to: s.to, years: s.years, capHit: s.capHit })).sort((a, b) => (a.id < b.id ? -1 : 1)),
  pool: (st.freeAgents ?? []).map((f) => ({ id: f.player.id, from: f.from, ask: f.ask, day: f.day })).sort((a, b) => (a.id < b.id ? -1 : 1)),
  clubs: st.clubs.map((c) => ({ id: c.id, men: c.players.map((p) => ({ id: p.id, contract: p.contract, expiring: p.expiring })).sort((a, b) => (a.id < b.id ? -1 : 1)), lines: c.lines })),
});

describe('the five days', () => {
  it('the window is five days and then free agency opens', () => {
    let st = drafted[3]!;
    expect(st.market!.step).toBe('resign');
    const seen: number[] = [st.market!.day];
    for (let i = 0; i < D - 1; i++) { st = advanceMarket(st, { staff: true }); expect(st.market!.step).toBe('resign'); seen.push(st.market!.day); }
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(men(st).filter((p) => p.expiring === true).length).toBeGreaterThan(50);
    st = advanceMarket(st, { staff: true });
    expect(st.market!.step).toBe('fa');
    expect(st.market!.day).toBe(1);
    expect(st.freeAgents!.length).toBeGreaterThan(50);
  });

  it('every computer team signs on its own day and the days are spread', () => {
    let st = drafted[3]!;
    const days = new Set<number>();
    const counts: number[] = [];
    for (let d = 1; d <= D; d++) {
      const before = st.market!.signed.length;
      st = advanceMarket(st, { staff: true });
      const today = st.market!.signed.slice(before).filter((s) => s.kind === 'resign');
      counts.push(new Set(today.map((s) => s.to)).size);
      for (const s of today) {
        if (s.to === 'VAN') { expect(d).toBe(D); continue; }
        // A man a team signed on a day before the last is on that team's own day; the last day holds its own and nobody else's.
        expect(s.day).toBe(teamResignDay(drafted[3]!, s.to));
        expect(s.day).toBe(d);
        days.add(s.day);
      }
    }
    expect(days.size).toBeGreaterThanOrEqual(3);
    expect(counts.every((n) => n > 0)).toBe(true);
    for (const c of drafted[3]!.clubs) { const t = teamResignDay(drafted[3]!, c.id); expect(t).toBeGreaterThanOrEqual(1); expect(t).toBeLessThanOrEqual(D); expect(teamResignDay(drafted[3]!, c.id)).toBe(t); }
  });

  it('the same men are kept, on the same terms, and the same men reach the pool as a one-step closing', () => {
    for (const seed of SEEDS) {
      const st = drafted[seed]!;
      expect(st.market!.day).toBe(1);
      const stepped = skipResign(st, { staff: true });
      const once = closeResign(st, true);
      const a = outcome(stepped), b = outcome(once);
      expect(a.signed.length).toBeGreaterThan(50);
      expect(a.signed, `signed ${seed}`).toEqual(b.signed);
      expect(a.pool, `pool ${seed}`).toEqual(b.pool);
      expect(a.clubs, `clubs ${seed}`).toEqual(b.clubs);
    }
  });

  it('the staff act on the last day', () => {
    let st = drafted[3]!;
    for (let d = 1; d < D; d++) st = advanceMarket(st, { staff: true });
    expect(st.market!.day).toBe(D);
    expect(st.market!.signed.some((s) => s.to === 'VAN')).toBe(false);
    expect(van(st).players.filter((p) => p.expiring === true).length).toBeGreaterThan(0);
    st = advanceMarket(st, { staff: true });
    expect(st.market!.step).toBe('fa');
    const mine = st.market!.signed.filter((s) => s.to === 'VAN' && s.kind === 'resign');
    expect(mine.length).toBeGreaterThan(0);
    for (const s of mine) expect(s.day).toBe(D);
    // Without the staff nothing is signed for him.
    let plain = drafted[3]!;
    for (let d = 1; d <= D; d++) plain = advanceMarket(plain);
    expect(plain.market!.signed.some((s) => s.to === 'VAN' && s.kind === 'resign')).toBe(false);
  });

  it('an old save in the window is day 1', () => {
    const st = drafted[3]!;
    const old = { ...st, market: { ...st.market!, day: 0 } };
    const loaded = loadFromJson(saveToJson(old), leagueFile(), undefined, file);
    expect(loaded.market!.step).toBe('resign');
    expect(loaded.market!.day).toBe(1);
    // A save of a later day, and one with day 1, come back as they were written.
    const day3 = advanceMarket(advanceMarket(st));
    for (const s of [day3, st]) {
      const text = saveToJson(s);
      expect(saveToJson(loadFromJson(text, leagueFile(), undefined, file))).toBe(text);
    }
    expect(saveToJson(loaded)).toBe(saveToJson(st));
  });

  it('a save on day 3 with a man thinking gives the same answer', () => {
    let st = advanceMarket(advanceMarket(drafted[3]!));
    expect(st.market!.day).toBe(3);
    // The best expiring man of VAN who has room, a hit just under what he takes.
    const mine = van(st).players.filter((p) => p.expiring === true).sort((a, b) => b.overall - a.overall);
    let thinking: LeagueState | null = null;
    for (const p of mine) {
      const need = needOf(st, p);
      const terms = { years: 2, capHit: Math.floor((need - 1) / 25_000) * 25_000 };
      try { const out = offerResign(st, p.id, terms); if (out.market!.talks.find((t) => t.player === p.id)?.thinking !== undefined) { thinking = out; break; } } catch { /* next */ }
    }
    expect(thinking).not.toBeNull();
    st = thinking!;
    const text = saveToJson(st);
    const back = loadFromJson(text, leagueFile(), undefined, file);
    expect(back.market!.day).toBe(3);
    expect(back.market!.talks.some((t) => t.thinking !== undefined)).toBe(true);
    const direct = advanceMarket(st);
    const loaded = advanceMarket(loadFromJson(text, leagueFile(), undefined, file));
    expect(saveToJson(loaded)).toBe(saveToJson(direct));
    expect(direct.market!.day).toBe(4);
    expect(loaded.market!.talks.some((t) => t.thinking !== undefined)).toBe(false);
    expect(direct.market!.talks.some((t) => t.thinking !== undefined)).toBe(false);
  });

  it('skipResign closes the window', () => {
    const st = drafted[5]!;
    const out = skipResign(st, { staff: true });
    expect(out.market!.step).toBe('fa');
    expect(out.market!.day).toBe(1);
    expect(skipResign(out)).toBe(out);
  });

  it('marketSim still finishes the summer', () => {
    const out = marketSim(drafted[8]!, { staff: true });
    expect(out.market!.step).toBe('done');
    expect(men(out).filter((p) => p.expiring === true)).toHaveLength(0);
  });
});
