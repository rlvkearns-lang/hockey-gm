/** The lottery, the draft and the summer's last step (fake simulator, growth on, the real league and prospects files). */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { closeSeason, draftOrder, draftPick, draftSim, finishSummer, loadFromJson, lotteryOrder, newLeague, onClock, openSummer, saveToJson, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { drawLottery, draftYear } from '../src/draft';
import { estimatedCeil, prospectAge, publicRank } from '../src/prospects';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const D = TUNING.draft;
let done: LeagueState, open: LeagueState;

beforeAll(() => {
  done = simUntil(newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }), fakeSim(), 'end');
  open = openSummer(done);
}, 120000);

const clock = (st: LeagueState) => onClock(st)!;
/** Runs the draft with rivals to the user's pick and takes the best public-ranked man there, until the draft is over (his picks by command). */
const byHand = (st: LeagueState): LeagueState => {
  let s = st;
  for (let guard = 0; guard < 20; guard++) {
    s = draftSim(s, 'mine');
    if (s.draft!.done || s.draft!.at >= s.draft!.picks.length) return s;
    const taken = new Set(s.draft!.picks.map((p) => p.prospect));
    const best = publicRank(s, s.draft!.year).find((id) => !taken.has(id))!;
    s = draftPick(s, best);
  }
  return s;
};

describe('the lottery', () => {
  it('gives the first pick to each finish place in the rules\' share, nobody moves up more than ten, the second draw never picks the first winner', () => {
    // Expected by hand from the rules: the first draw is among places 1 to 11 (a team moves up at most ten) in proportion to the odds.
    const eligible = D.odds.slice(0, 1 + D.maxJump);
    const total = eligible.reduce((a, b) => a + b, 0);
    const N = 20000;
    const first = new Array<number>(16).fill(0), second = new Array<number>(16).fill(0);
    const base = lotteryOrder(done);
    expect(base).toHaveLength(16);
    for (let i = 0; i < N; i++) {
      const l = lotteryOrder({ ...done, seed: 1000 + i });
      const p1 = l.find((x) => x.after === 1)!, p2 = l.find((x) => x.after === 2)!;
      first[p1.before - 1]!++; second[p2.before - 1]!++;
      expect(p1.club).not.toBe(p2.club);
      expect(new Set(l.map((x) => x.club)).size).toBe(16);
      for (const x of l) expect(x.before - x.after).toBeLessThanOrEqual(D.maxJump);
    }
    const table: string[] = [];
    D.odds.forEach((w, i) => {
      const want = i < eligible.length ? (100 * w) / total : 0;
      const got = (100 * first[i]!) / N;
      table.push(`place ${i + 1}: odds ${w}, expected first pick ${want.toFixed(2)}%, read ${got.toFixed(2)}%, second pick ${((100 * second[i]!) / N).toFixed(2)}%`);
      expect(Math.abs(got - want)).toBeLessThan(1.0);
    });
    console.log(table.join('\n'));
  }, 120000);

  it('puts the teams that missed the playoffs in the lottery, the others behind them by round reached, the champion last', () => {
    const l = lotteryOrder(done);
    const missed = new Set(l.map((x) => x.club));
    for (const id of done.playoffs!.order) expect(missed.has(id)).toBe(false);
    const picks = draftOrder(done, l);
    expect(picks).toHaveLength(224);
    expect(picks.map((p) => p.overall)).toEqual(Array.from({ length: 224 }, (_, i) => i + 1));
    for (const c of done.clubs) expect(picks.filter((p) => p.club === c.id)).toHaveLength(7);
    for (let r = 1; r <= 7; r++) {
      const round = picks.filter((p) => p.round === r);
      expect(round).toHaveLength(32);
      expect(round[31]!.club).toBe(done.playoffs!.champion);
      const final = done.playoffs!.series.find((s) => s.round === done.playoffs!.rounds)!;
      expect(round[30]!.club).toBe(final.high === done.playoffs!.champion ? final.low : final.high);
      expect(new Set(round.slice(0, 16).map((p) => p.club))).toEqual(missed);
    }
    // Rounds 2 to 7 are in finish order, worst first, without the lottery.
    const second = picks.filter((p) => p.round === 2).slice(0, 16).map((p) => p.club);
    expect(second).toEqual(l.slice().sort((a, b) => a.before - b.before).map((x) => x.club));
  });

  it('keeps a team with two wins in the last five drafts out of the draws, and counts older wins as nothing', () => {
    const worst = lotteryOrder(done).find((x) => x.before === 1)!.club;
    const year = draftYear(done);
    const order = lotteryOrder(done).sort((a, b) => a.before - b.before).map((x) => x.club);
    let blockedWon = 0, fresh = 0, oneWin = 0;
    for (let i = 0; i < 1500; i++) {
      const seed = 5000 + i;
      if (drawLottery(order, seed, year, { [worst]: [year - 1, year - 3] }).find((x) => x.club === worst)!.after < 3) blockedWon++;
      if (drawLottery(order, seed, year, { [worst]: [year - 5, year - 6] }).find((x) => x.club === worst)!.after < 3) fresh++;
      if (drawLottery(order, seed, year, { [worst]: [year - 2] }).find((x) => x.club === worst)!.after < 3) oneWin++;
    }
    expect(blockedWon).toBe(0);
    expect(fresh).toBeGreaterThan(0);
    expect(oneWin).toBeGreaterThan(0);
  });

  it('records the draw wins of the summer: the teams that moved up', () => {
    const l = open.draft!.lottery;
    for (const x of l) expect(open.lotteryWins?.[x.club]?.includes(open.draft!.year) ?? false).toBe(x.after < x.before);
  });
});

describe('the draft', () => {
  it('opens at pick 1 with the summary so far and no new players yet', () => {
    expect(open.draft).toMatchObject({ year: 2027, at: 0, auto: false, done: false });
    expect(open.draft!.picks).toHaveLength(224);
    expect(open.offseason!.rookies).toEqual([]);
    expect(open.offseason!.resigned.length).toBeGreaterThan(0);
    expect(clock(open).overall).toBe(1);
  });

  it('refuses a pick off the clock and changes nothing', () => {
    // A state where the user is not on the clock: the open draft, or the pick after his own.
    const s = clock(open).club !== open.userClub ? open : draftPick(open, publicRank(open, open.draft!.year)[0]!);
    expect(clock(s).club).not.toBe(s.userClub);
    const before = JSON.stringify(s);
    const free = publicRank(s, s.draft!.year).find((id) => !s.draft!.picks.some((p) => p.prospect === id))!;
    expect(() => draftPick(s, free)).toThrow(/on the clock/);
    expect(JSON.stringify(s)).toBe(before);
    const stopped = draftSim(open, 'mine');
    const stopBefore = JSON.stringify(stopped);
    expect(() => draftPick(stopped, 'nobody')).toThrow(/available/);
    expect(JSON.stringify(stopped)).toBe(stopBefore);
  });

  it('stops exactly at the user\'s pick, takes his pick, and refuses a player already taken', () => {
    const stopped = draftSim(open, 'mine');
    const d = stopped.draft!;
    expect(d.picks[d.at]!.club).toBe(open.userClub);
    expect(d.picks.slice(0, d.at).every((p) => p.prospect !== null)).toBe(true);
    expect(d.picks.slice(d.at).every((p) => p.prospect === null)).toBe(true);
    const taken = d.picks[0]!.prospect;
    if (d.at > 0) expect(() => draftPick(stopped, taken!)).toThrow(/available/);
    const choice = publicRank(stopped, d.year).find((id) => !d.picks.some((p) => p.prospect === id))!;
    const next = draftPick(stopped, choice);
    expect(next.draft!.at).toBe(d.at + 1);
    expect(next.draft!.picks[d.at]!.prospect).toBe(choice);
    const p = next.prospects!.find((x) => x.id === choice)!;
    expect(p.club).toBe(open.userClub);
    expect(p.picked).toEqual([d.picks[d.at]!.round, d.picks[d.at]!.overall]);
    // he cannot take two in a row
    expect(() => draftPick(next, publicRank(next, d.year).find((id) => !next.draft!.picks.some((q) => q.prospect === id))!)).toThrow(/on the clock/);
  });

  it('draftSim to the end leaves no pick empty and no prospect picked twice, then the summer is finished', () => {
    const end = draftSim(open, 'end');
    const ids = end.draft!.picks.map((p) => p.prospect);
    expect(ids.every((x) => x !== null)).toBe(true);
    expect(new Set(ids).size).toBe(224);
    expect(end.draft!.done).toBe(true);
    expect(end.draft!.at).toBe(224);
    expect(onClock(end)).toBeNull();
    expect(end.offseason!.rookies.length).toBeGreaterThan(0);
    for (const id of ids) expect(end.prospects!.find((p) => p.id === id)?.club ?? 'gone').not.toBeNull();
  });

  it('makes the user\'s picks when auto is on', () => {
    const s = draftSim(setDraftAuto(open, true), 'mine');
    expect(s.draft!.done).toBe(true);
    expect(s.draft!.picks.filter((p) => p.club === open.userClub).every((p) => p.prospect !== null)).toBe(true);
  });

  it('finishes a draft made by hand when the last pick is made', () => {
    const s = byHand(open);
    expect(s.draft!.done).toBe(true);
    expect(s.draft!.picks.every((p) => p.prospect !== null)).toBe(true);
    expect(s.draft!.picks.filter((p) => p.club === open.userClub).length).toBe(7);
  }, 60000);

  it('lets rivals reach and miss: their first round is not the public ranking', () => {
    const end = draftSim(open, 'end');
    const rank = publicRank(open, 2027);
    const firstRound = end.draft!.picks.slice(0, 32).map((p) => p.prospect!);
    expect(firstRound.some((id, i) => id !== rank[i])).toBe(true);
    // Mostly the good ones go early.
    const top = new Set(rank.slice(0, 64));
    expect(firstRound.filter((id) => top.has(id)).length).toBeGreaterThan(22);
  });

  it('writes the news: the lottery winner, the first pick and each pick of the user\'s team, never the word club', () => {
    const end = draftSim(setDraftAuto(open, true), 'end');
    const texts = end.news.map((n) => n.text);
    const winner = open.clubs.find((c) => c.id === open.draft!.lottery.find((x) => x.after === 1)!.club)!.name;
    expect(texts).toContain(`${winner} win the draft lottery`);
    expect(texts.some((t) => t.endsWith('first overall'))).toBe(true);
    const mine = end.news.filter((n) => n.club === open.userClub && n.text.includes('pick '));
    expect(mine.length).toBeGreaterThanOrEqual(7 - 1);
    for (const t of texts.filter((x) => /select|draft lottery/.test(x))) expect(t.toLowerCase()).not.toMatch(/\bclub/);
  });
});

describe('the summer', () => {
  it('closeSeason is openSummer, auto on, draftSim to the end', () => {
    expect(closeSeason(done)).toEqual(draftSim(setDraftAuto(openSummer(done), true), 'end'));
    const once = closeSeason(done);
    expect(closeSeason(once)).toBe(once);
  });

  it('never lets a level pass its ceiling or raises a ceiling, and keeps one decimal', () => {
    const end = closeSeason(done);
    const was = new Map(open.prospects!.map((p) => [p.id, p]));
    for (const p of end.prospects!) {
      expect(p.level).toBeLessThanOrEqual(p.ceil);
      expect(Math.round(p.level * 10) / 10).toBe(p.level);
      expect(Math.round(p.ceil * 10) / 10).toBe(p.ceil);
      const b = was.get(p.id);
      if (b !== undefined) { expect(p.ceil).toBeLessThanOrEqual(b.ceil); expect(p.level).toBeGreaterThanOrEqual(Math.min(b.level, p.ceil)); }
    }
    expect(end.prospects!.some((p) => was.get(p.id) !== undefined && p.level > was.get(p.id)!.level)).toBe(true);
  });

  it('after the next season starts: nobody at a release age, nobody old and low held, the old class\'s unpicked members gone, the draft cleared', () => {
    const closed = closeSeason(done);
    const next = startNextSeason(closed);
    expect('draft' in next).toBe(false);
    for (const p of next.prospects!) {
      const age = prospectAge(p, next.season);
      if (p.club !== null) {
        expect(age).toBeLessThan(p.position === 'G' ? TUNING.prospects.release.goalie : TUNING.prospects.release.skater);
        if (age >= TUNING.prospects.keep.age) expect(estimatedCeil(p, p.club, next.seed, next.season).value).toBeGreaterThanOrEqual(TUNING.prospects.keep.below);
      }
      expect(p.year === 2027 && p.club === null).toBe(false);
    }
    expect(next.prospects!.filter((p) => p.year === 2028)).toHaveLength(300);
  });

  it('starts the next season from an open draft by finishing it with the staff', () => {
    const next = startNextSeason(open);
    expect(next.season).toBe('2027-28');
    expect(next.offseason).toBeNull();
    expect('draft' in next).toBe(false);
    expect(next.prospects!.some((p) => p.year === 2027 && p.club !== null)).toBe(true);
    expect(next).toEqual(startNextSeason(closeSeason(done)));
    // and from a half-made draft
    const half = startNextSeason(draftSim(open, 'mine'));
    expect(half.season).toBe('2027-28');
  });

  it('holds a draft in a save and reads it back', () => {
    const text = saveToJson(open);
    const back = loadFromJson(text, leagueFile(), undefined, file);
    expect(back.draft).toEqual(open.draft);
    expect(back.lotteryWins).toEqual(open.lotteryWins);
    expect(draftSim(back, 'end')).toEqual(draftSim(open, 'end'));
  });

  it('finishSummer with a draft that is over changes nothing', () => {
    const end = closeSeason(done);
    expect(finishSummer(end)).toBe(end);
  });

  it('closes a save with no prospects as before: no draft, the same new players', () => {
    const bare = { ...done };
    delete bare.prospects;
    const closed = closeSeason(bare);
    expect('draft' in closed).toBe(false);
    expect(closed.prospects).toBeUndefined();
    expect(closed.offseason!.rookies.length).toBeGreaterThan(0);
    expect(closed.offseason!.rookies).toEqual(closeSeason(done).offseason!.rookies);
  });

  it('refuses a league with growth off', () => {
    const off = simUntil(newLeague(leagueFile(), 'TOR', 4), fakeSim(), 'end');
    expect(() => closeSeason(off)).toThrow(/growth is off/);
    expect(() => openSummer(off)).toThrow(/growth is off/);
  }, 60000);

  it('makes the same new players in ten seasons as before the draft existed', () => {
    let st = newLeague(leagueFile(), 'TOR', 31, { growth: true, prospects: file });
    const out: string[] = [];
    for (let s = 0; s < 10; s++) {
      st = closeSeason(simUntil(st, fakeSim(), 'end'));
      out.push(st.offseason!.rookies.map((r) => `${r.id}|${r.name}|${r.club}|${r.overall}`).join(';'));
      st = startNextSeason(st);
    }
    const hash = createHash('sha256').update(out.join('\n')).digest('hex');
    expect(hash).toBe('d8d80bc6e5c11eef717d4132a673b943af0d9af3a43fdabd9c348cad68f4eef9');
    expect(out.map((x) => x.split(';').length)).toEqual([119, 39, 46, 49, 82, 44, 53, 54, 53, 45]);
  }, 300000);
});

describe('a team\'s view of a prospect', () => {
  it('is one draw for the team and the prospect: it never crosses to the other side of the truth between 18 and 22, and its distance never grows', () => {
    const born = (p: LeagueState['prospects'] extends (infer P)[] | undefined ? P : never, age: number) => ({ ...p, born: `${2026 - age}-01-01` });
    const sample = open.prospects!.filter((p) => p.year === 2027).slice(0, 60);
    for (const p of sample) for (const viewer of ['TOR', 'MTL', 'public']) {
      const seen = [18, 19, 20, 21, 22].map((age) => estimatedCeil(born(p, age), viewer, open.seed, '2026-27').value - p.ceil);
      const sign = Math.sign(seen[0]!);
      for (let i = 0; i < seen.length; i++) {
        expect(Math.sign(seen[i]!) === sign || seen[i] === 0).toBe(true);
        if (i > 0) expect(Math.abs(seen[i]!)).toBeLessThanOrEqual(Math.abs(seen[i - 1]!) + 1e-9);
      }
    }
  });
});
