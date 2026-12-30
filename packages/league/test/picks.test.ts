/** Owned draft picks: the data file, the start, the draft by owner, the roll, a save in the middle. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PicksFile as DataPicks } from '@hockey/data';
import { draftPick, draftSim, loadFromJson, newLeague, onClock, openSummer, saveToJson, setDraftAuto, simUntil, type LeagueState, type ProspectsFile } from '../src/index';
import { ownerOf, picksOf, startPicks } from '../src/picks';
import type { PicksFile } from '../src/types';
import { fakeSim, leagueFile, picksFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const opts = { growth: true, prospects: file, market: true, trades: true, picks: picksFile() };
const mk = (seed = 3): LeagueState => newLeague(leagueFile(), 'VAN', seed, opts);
const ids = leagueFile().clubs.map((c) => c.id);

let summer: LeagueState;
beforeAll(() => { summer = openSummer(simUntil(mk(), fakeSim(), 'end')); }, 120000);

describe('the data file', () => {
  it('gives every pick one owner', () => {
    const f = picksFile();
    const keys = f.picks.map((p) => `${p.year}/${p.round}/${p.original}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of f.picks) {
      expect(ids).toContain(p.owner);
      expect(ids).toContain(p.original);
      expect(p.owner).not.toBe(p.original);
      expect(p.year).toBeGreaterThanOrEqual(2027);
      expect(p.year).toBeLessThanOrEqual(2029);
      expect(p.round).toBeGreaterThanOrEqual(1);
      expect(p.round).toBeLessThanOrEqual(7);
    }
    expect(f.picks.length).toBeGreaterThanOrEqual(40);
  });
  it('is restated in the league types exactly', () => {
    const same: [PicksFile] extends [DataPicks] ? ([DataPicks] extends [PicksFile] ? true : false) : false = true;
    expect(same).toBe(true);
  });
});

describe('the start', () => {
  it('a new league owns three drafts', () => {
    const st = mk();
    const picks = st.trade!.picks;
    expect(picks.length).toBe(672);
    expect(new Set(picks.map((p) => p.year))).toEqual(new Set([2027, 2028, 2029]));
    const sorted = picks.slice().sort((a, b) => a.year - b.year || a.round - b.round || (a.original < b.original ? -1 : 1));
    expect(picks).toEqual(sorted);
    const listed = picksFile().picks[0]!;
    expect(ownerOf(st, listed.year, listed.round, listed.original)).toBe(listed.owner);
    expect(ownerOf(st, 2027, 1, 'VAN')).toBe(picksFile().picks.find((p) => p.year === 2027 && p.round === 1 && p.original === 'VAN')?.owner ?? 'VAN');
    expect(ids.reduce((n, id) => n + picksOf(st, id).length, 0)).toBe(672);
    expect(st.trade).toMatchObject({ offers: [], block: [], done: [], refused: { day: -1, keys: [] }, got: {}, next: 1 });
  });
  it('trades need the market', () => {
    expect(() => newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, trades: true })).toThrow('trades need the market');
  });
  it('without the switch there is no trade state', () => {
    expect(newLeague(leagueFile(), 'VAN', 3, { growth: true, prospects: file, market: true }).trade).toBeUndefined();
    expect(startPicks({ season: '2026-27', clubs: mk().clubs }, undefined).every((p) => p.owner === p.original)).toBe(true);
  });
});

describe('the draft', () => {
  it('uses the owners', () => {
    const d = summer.draft!;
    expect(d.picks.length).toBe(224);
    for (const pk of d.picks) {
      const original = pk.from ?? pk.club;
      expect(pk.club).toBe(ownerOf(summer, d.year, pk.round, original));
      expect(pk.from === undefined).toBe(pk.club === original);
    }
    const traded = d.picks.find((pk) => pk.round === 1 && pk.from !== undefined);
    expect(traded).toBeDefined();
    const lotteryClubs = new Set(d.lottery.map((l) => l.club));
    expect(d.lottery.length).toBe(16);
    for (const c of lotteryClubs) expect(ids).toContain(c);
    const after = draftSim(setDraftAuto(summer, true), 'end');
    const idx = d.picks.indexOf(traded!);
    const taken = after.prospects!.find((p) => p.id === after.draft!.picks[idx]!.prospect);
    // Teams trade picks at the draft: the man goes to the team that holds the pick when it is made.
    expect(taken!.club).toBe(after.draft!.picks[idx]!.club);
  });
  it('the lottery keeps the original teams', () => {
    const d = summer.draft!;
    const originals = new Set(d.picks.filter((pk) => pk.round === 1).map((pk) => pk.from ?? pk.club));
    expect(originals.size).toBe(32);
    for (const l of d.lottery) expect(originals.has(l.club)).toBe(true);
  });
  it('the picks roll', () => {
    const after = draftSim(setDraftAuto(summer, true), 'end');
    const picks = after.trade!.picks;
    expect(picks.length).toBe(672);
    expect(picks.some((p) => p.year === summer.draft!.year)).toBe(false);
    expect(new Set(picks.map((p) => p.year))).toEqual(new Set([2028, 2029, 2030]));
    for (const p of picks.filter((x) => x.year === 2030)) expect(p.owner).toBe(p.original);
    expect(picks.filter((x) => x.year === 2030).length).toBe(224);
    const before = summer.trade!.picks.filter((p) => p.year > 2027);
    // The same picks in the same order; one has another owner only where a trade at the draft moved it.
    const later = picks.filter((p) => p.year < 2030);
    const bare = (l: typeof later) => l.map((p) => [p.year, p.round, p.original]);
    expect(bare(later)).toEqual(bare(before));
    const moved = later.filter((p, i) => p.owner !== before[i]!.owner);
    const inTrades = after.trade!.done.slice(summer.trade!.done.length).flatMap((r) => [...r.gives, ...r.gets]).filter((a) => a.kind === 'pick' && !a.text.startsWith('2027')).length;
    expect(moved.length).toBeLessThanOrEqual(inTrades);
  });
  it('a save in the middle of the draft with a traded pick to come finishes the same', () => {
    const auto = setDraftAuto(summer, true);
    const straight = draftSim(auto, 'end');
    let mid = auto;
    while (mid.draft!.at < 10) mid = draftSim(mid, 'next');
    expect(mid.draft!.at).toBe(10);
    expect(onClock(mid)).not.toBeNull();
    expect(mid.draft!.picks.slice(mid.draft!.at).some((pk) => pk.from !== undefined)).toBe(true);
    const loaded = loadFromJson(saveToJson(mid), leagueFile());
    expect(saveToJson(draftSim(loaded, 'end'))).toBe(saveToJson(draftSim(mid, 'end')));
    expect(saveToJson(draftSim(mid, 'end'))).toBe(saveToJson(straight));
  });
});
