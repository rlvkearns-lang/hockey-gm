/** The lottery, the draft and the summer's last step (fake simulator, growth on, the real league and prospects files). */
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { closeSeason, draftOrder, draftPick, draftSim, finishSummer, loadFromJson, lotteryOrder, lotteryShown, newLeague, onClock, openSummer, revealLottery, saveToJson, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { drawLottery, draftYear } from '../src/draft';
import { estimatedCeil, growProspects, makeClass, prospectAge, publicRank, takenNames } from '../src/prospects';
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
  it('follows the NHL: the first pick goes to place k of 2 to 11 with its odds and to place 1 with its odds plus the places 12 to 16, nobody moves up more than ten, the worst team never falls below third', () => {
    // Expected by hand from the rules: both draws are among all 16 teams by the odds; the first winner moves to max(1, place - 10), so a winner from
    // places 1 to 11 picks first, and a winner from places 12 to 16 picks second to sixth and leaves the worst team its first pick.
    const total = D.odds.reduce((a, b) => a + b, 0);
    const N = 20000;
    const first = new Array<number>(16).fill(0), second = new Array<number>(16).fill(0);
    const base = lotteryOrder(done);
    expect(base).toHaveLength(16);
    let worstLowest = 1;
    for (let i = 0; i < N; i++) {
      const l = lotteryOrder({ ...done, seed: 1000 + i });
      const p1 = l.find((x) => x.after === 1)!, p2 = l.find((x) => x.after === 2)!;
      first[p1.before - 1]!++; second[p2.before - 1]!++;
      expect(p1.club).not.toBe(p2.club);
      expect(new Set(l.map((x) => x.club)).size).toBe(16);
      expect(l.map((x) => x.after).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, k) => k + 1));
      for (const x of l) expect(x.before - x.after).toBeLessThanOrEqual(D.maxJump);
      // Two winners at most move up; the teams that slide down past them keep their order.
      expect(l.filter((x) => x.after < x.before).length).toBeLessThanOrEqual(2);
      const slid = l.filter((x) => x.after > x.before).sort((a, b) => a.after - b.after).map((x) => x.before);
      expect(slid).toEqual(slid.slice().sort((a, b) => a - b));
      worstLowest = Math.max(worstLowest, l.find((x) => x.before === 1)!.after);
    }
    expect(worstLowest).toBeLessThanOrEqual(3);
    const table: string[] = [];
    D.odds.forEach((w, i) => {
      const want = i === 0 ? (100 * (w + D.odds.slice(1 + D.maxJump).reduce((a, b) => a + b, 0))) / total : i <= D.maxJump ? (100 * w) / total : 0;
      const got = (100 * first[i]!) / N;
      table.push(`place ${i + 1}: odds ${w}, expected first pick ${want.toFixed(2)}%, read ${got.toFixed(2)}%, second pick ${((100 * second[i]!) / N).toFixed(2)}%`);
      expect(Math.abs(got - want)).toBeLessThan(1.0);
    });
    console.log(table.join('\n'));
    expect(first.slice(1 + D.maxJump).every((n) => n === 0)).toBe(true);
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
    // "Twice in five years" counts this draft and the four before it: the wins of year-1 to year-4 are in the window, the win of year-5 is not.
    const worst = lotteryOrder(done).find((x) => x.before === 5)!.club; // a team that can win a draw and move up (the worst team keeps pick 1 anyway)
    const year = draftYear(done);
    const order = lotteryOrder(done).sort((a, b) => a.before - b.before).map((x) => x.club);
    let blockedWon = 0, fresh = 0, oneWin = 0, edgeBlocked = 0, edgeOut = 0;
    for (let i = 0; i < 1500; i++) {
      const seed = 5000 + i;
      if (drawLottery(order, seed, year, { [worst]: [year - 1, year - 3] }).order.find((x) => x.club === worst)!.after < 5) blockedWon++;
      if (drawLottery(order, seed, year, { [worst]: [year - 5, year - 6] }).order.find((x) => x.club === worst)!.after < 5) fresh++;
      if (drawLottery(order, seed, year, { [worst]: [year - 4, year - 1] }).order.find((x) => x.club === worst)!.after < 5) edgeBlocked++;
      if (drawLottery(order, seed, year, { [worst]: [year - 5, year - 1] }).order.find((x) => x.club === worst)!.after < 5) edgeOut++;
      if (drawLottery(order, seed, year, { [worst]: [year - 2] }).order.find((x) => x.club === worst)!.after < 5) oneWin++;
    }
    expect(blockedWon).toBe(0);
    expect(fresh).toBeGreaterThan(0);
    expect(oneWin).toBeGreaterThan(0);
    expect(edgeBlocked).toBe(0);
    expect(edgeOut).toBeGreaterThan(0);
  });

  it('records the draw wins of the summer: every team that won a draw, moved up or not', () => {
    const l = open.draft!.lottery;
    const { winners } = drawLottery(l.slice().sort((a, b) => a.before - b.before).map((x) => x.club), done.seed, open.draft!.year, done.lotteryWins ?? {});
    for (const x of l) expect(open.lotteryWins?.[x.club]?.includes(open.draft!.year) ?? false).toBe(winners.includes(x.club));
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
    expect(d.at).toBeGreaterThan(0);
    expect(taken).not.toBeNull();
    expect(() => draftPick(stopped, taken!)).toThrow(/available/);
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

  it('lets the user hold the last pick of the draft: taking it finishes the summer', () => {
    const champion = open.playoffs!.champion!;
    let s: LeagueState = { ...open, userClub: champion };
    expect(s.draft!.picks[223]!.club).toBe(champion);
    for (let guard = 0; guard < 20; guard++) {
      s = draftSim(s, 'mine');
      if (s.draft!.at >= 223) break;
      const taken = new Set(s.draft!.picks.map((p) => p.prospect));
      s = draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!);
    }
    expect(s.draft!.at).toBe(223);
    expect(s.draft!.done).toBe(false);
    expect(s.offseason!.rookies).toEqual([]);
    const taken = new Set(s.draft!.picks.map((p) => p.prospect));
    const last = publicRank(s, s.draft!.year).find((id) => !taken.has(id))!;
    const end = draftPick(s, last);
    expect(end.draft!.done).toBe(true);
    expect(end.draft!.at).toBe(224);
    expect(end.draft!.picks[223]!.prospect).toBe(last);
    expect(end.offseason!.rookies.length).toBeGreaterThan(0);
    expect(onClock(end)).toBeNull();
    expect(() => draftPick(end, last)).toThrow(/over/);
  }, 60000);

  it('lets the staff run a class that is short: the picks left stay empty, nobody is picked twice, the summer finishes', () => {
    const cls = open.prospects!.filter((p) => p.year === 2027);
    const drop = new Set(cls.slice(150).map((p) => p.id));
    const short: LeagueState = { ...open, prospects: open.prospects!.filter((p) => !drop.has(p.id)) };
    const end = draftSim(short, 'end');
    const ids = end.draft!.picks.map((p) => p.prospect).filter((x): x is string => x !== null);
    expect(ids).toHaveLength(150);
    expect(new Set(ids).size).toBe(150);
    expect(end.draft!.picks.slice(150).every((p) => p.prospect === null)).toBe(true);
    expect(end.draft!.at).toBe(224);
    expect(end.draft!.done).toBe(true);
    expect(end.offseason!.rookies.length).toBeGreaterThan(0);
    expect(closeSeason(short)).toEqual(draftSim(setDraftAuto(short, true), 'end'));
  }, 60000);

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

  it('closeSeason on a summer that openSummer opened finishes it with the staff (also from a half-made draft); on a finished summer it changes nothing', () => {
    const want = closeSeason(done);
    expect(closeSeason(open)).toEqual(want);
    const half = closeSeason(draftSim(open, 'mine'));
    expect(half.draft!.done).toBe(true);
    expect(half.draft!.picks.every((p) => p.prospect !== null)).toBe(true);
    expect(half.offseason!.rookies.length).toBeGreaterThan(0);
    expect(closeSeason(half)).toBe(half);
  });

  it('finishSummer refuses a draft with picks still to make, whatever its state', () => {
    expect(() => finishSummer(open)).toThrow(/picks/);
    const half = draftSim(open, 'mine');
    expect(half.draft!.at).toBeLessThan(224);
    expect(() => finishSummer(half)).toThrow(/picks/);
    expect(half.draft!.done).toBe(false);
  });

  it('finishSummer called twice on a save with no prospects signs the rookies once and returns the finished summer as it is', () => {
    const bare = { ...done };
    delete bare.prospects;
    const closed = closeSeason(bare);
    expect(finishSummer(closed)).toBe(closed);
    expect(finishSummer(finishSummer(closed))).toBe(closed);
  });

  it('never lets a level pass its ceiling, and only a bloom raises a ceiling (a man who will be 19 to 22 next season, by bloom.min to bloom.max, to at most bloom.top); one decimal', () => {
    const end = closeSeason(done);
    const B = TUNING.prospects.grow.bloom;
    const was = new Map(open.prospects!.map((p) => [p.id, p]));
    let bloomed = 0;
    for (const p of end.prospects!) {
      expect(p.level).toBeLessThanOrEqual(p.ceil);
      expect(Math.round(p.level * 10) / 10).toBe(p.level);
      expect(Math.round(p.ceil * 10) / 10).toBe(p.ceil);
      const b = was.get(p.id);
      if (b === undefined) continue;
      if (p.ceil > b.ceil) {
        bloomed++;
        const age = prospectAge(p, open.offseason!.next);
        expect(age).toBeGreaterThanOrEqual(19); expect(age).toBeLessThanOrEqual(22);
        expect(p.ceil).toBeLessThanOrEqual(B.top);
        expect(p.ceil - b.ceil).toBeLessThanOrEqual(B.max + 0.11);
      } else {
        expect(p.level).toBeGreaterThanOrEqual(Math.min(b.level, p.ceil));
      }
    }
    expect(end.prospects!.some((p) => was.get(p.id) !== undefined && p.level > was.get(p.id)!.level)).toBe(true);
    expect(bloomed).toBeGreaterThanOrEqual(0);
  });

  it('a non-blooming prospect\'s ceiling never rises; with the chance at 1 every man who will be 19 to 22 blooms within the range and the top, nobody else does', () => {
    const B = TUNING.prospects.grow.bloom, M = B as unknown as { chance: number }, old = B.chance;
    const held = open.prospects!.filter((p) => p.club !== null);
    try {
      M.chance = 0;
      const none = growProspects(open);
      for (const p of none) { const b = held.find((q) => q.id === p.id); if (b !== undefined) expect(p.ceil).toBeLessThanOrEqual(b.ceil); }
      M.chance = 1;
      const all = growProspects(open);
      let rose = 0;
      for (const p of all) {
        const b = held.find((q) => q.id === p.id);
        if (b === undefined) continue;
        const age = prospectAge(p, open.offseason!.next);
        if (age >= 19 && age <= 22) {
          if (b.ceil < B.top) { rose++; expect(p.ceil).toBeGreaterThanOrEqual(Math.min(b.ceil + B.min - TUNING.prospects.grow.slip.most, B.top) - 0.11); expect(p.ceil).toBeLessThanOrEqual(Math.min(b.ceil + B.max, B.top) + 0.11); }
        } else {
          expect(p.ceil).toBeLessThanOrEqual(b.ceil);
        }
        expect(p.level).toBeLessThanOrEqual(p.ceil);
      }
      expect(rose).toBeGreaterThan(50);
    } finally { M.chance = old; }
  });

  it('about `bloom.chance` of the eligible bloom in a summer, on a stream of its own (the draws elsewhere do not move)', () => {
    const B = TUNING.prospects.grow.bloom;
    const grown = growProspects(open);
    const was = new Map(open.prospects!.map((p) => [p.id, p]));
    const eligible = grown.filter((p) => { const age = prospectAge(p, open.offseason!.next); return was.get(p.id)!.club !== null && age >= 19 && age <= 22; });
    const rose = eligible.filter((p) => p.ceil > was.get(p.id)!.ceil).length;
    expect(eligible.length).toBeGreaterThan(300);
    expect(rose / eligible.length).toBeGreaterThan(B.chance * 0.4);
    expect(rose / eligible.length).toBeLessThan(B.chance * 2.5);
    expect(growProspects(open)).toEqual(grown);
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

  it('closes a save with no prospects as before: no draft, only free agents, nobody released', () => {
    const bare = { ...done };
    delete bare.prospects;
    const closed = closeSeason(bare);
    expect('draft' in closed).toBe(false);
    expect(closed.prospects).toBeUndefined();
    expect(closed.offseason!.rookies.length).toBeGreaterThan(0);
    for (const r of closed.offseason!.rookies) expect(r.id).toMatch(/^r\d{4}-\d+$/);
    expect(closed.offseason!.released).toBeUndefined();
    expect(closed.offseason!.drafted).toBeUndefined();
    expect(closeSeason(bare).offseason!.rookies).toEqual(closed.offseason!.rookies);
  });

  it('refuses a league with growth off', () => {
    const off = simUntil(newLeague(leagueFile(), 'TOR', 4), fakeSim(), 'end');
    expect(() => closeSeason(off)).toThrow(/growth is off/);
    expect(() => openSummer(off)).toThrow(/growth is off/);
  }, 60000);

  it('makes the same free agents in ten seasons as before the draft existed (a league with no prospects; the hash is the one taken from the pre-draft code)', () => {
    let st = newLeague(leagueFile(), 'TOR', 31, { growth: true });
    delete st.prospects;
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

  it('makes these new players in ten seasons with the prospects (seed 31, arrivals and free agents; regenerated when drafted players began to arrive and again in the fix round: per-group `over`, late bloom, the refit; again for the goalie rule of 2026-12-08; and again for the make-up, class ceilings by rank, bloom 0.09, keep 66; and again for the staff picks and keep rule, keep 62; and again for style by ceiling, with the shares of the league file and the tough Grinders and Power Forwards; and again for size by style; and again for the ready draw, a few of the best skaters nearly ready at 18; and for the summer-arrival rule of 2026-12-15 (no arrival pushes out a better man))', () => {
    let st = newLeague(leagueFile(), 'TOR', 31, { growth: true, prospects: file });
    const out: string[] = [];
    for (let s = 0; s < 10; s++) {
      st = closeSeason(simUntil(st, fakeSim(), 'end'));
      out.push(st.offseason!.rookies.map((r) => `${r.id}|${r.name}|${r.club}|${r.overall}`).join(';'));
      st = startNextSeason(st);
    }
    const hash = createHash('sha256').update(out.join('\n')).digest('hex');
    expect(hash).toBe('3e09e50a5f2faa28f45bc6128ca9b45a1fda29ab0a8c7921f1d1c8796059082e');
    expect(out.map((x) => x.split(';').length)).toEqual([130, 75, 70, 72, 69, 63, 63, 58, 63, 55]);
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

describe('what the teams make of the class', () => {
  it('drafts near the public ranking, reaches now and then, and never reads a man at the top of the scale on a wide view (20 seeded drafts, every pick by the staff)', () => {
    const N = 20;
    let top48 = 0, deep = 0, reach = 0, firstOk = 0, highShare = 0;
    const lines: string[] = [];
    for (let i = 0; i < N; i++) {
      const seed = 100 + i;
      const kept = open.prospects!.filter((p) => p.year !== 2027);
      const taken = takenNames({ clubs: open.clubs, alumni: open.alumni, prospects: kept });
      const st: LeagueState = { ...open, seed, prospects: [...kept, ...makeClass(seed, 2027, file.shares, taken)] };
      const rank = new Map(publicRank(st, 2027).map((id, k) => [id, k + 1] as const));
      const end = draftSim(st, 'end');
      const first = end.draft!.picks.slice(0, 32);
      top48 += first.filter((p) => rank.get(p.prospect!)! <= 48).length;
      deep += first.filter((p) => rank.get(p.prospect!)! > 100).length;
      reach += first.filter((p) => Math.abs(rank.get(p.prospect!)! - p.overall) > 10).length;
      if (rank.get(first[0]!.prospect!)! <= 5) firstOk++;
      const cls = st.prospects!.filter((p) => p.year === 2027);
      let hi = 0, all = 0;
      for (const c of st.clubs) for (const p of cls) { all++; if (estimatedCeil(p, c.id, st.seed, st.season).value >= 97) hi++; }
      highShare = Math.max(highShare, (100 * hi) / all);
    }
    lines.push(`first round, public rank 48 or better: ${(top48 / N).toFixed(2)} of 32 a draft`, `first round, public rank worse than 100: ${(deep / N).toFixed(2)} a draft`, `first overall pick public rank 5 or better: ${firstOk} of ${N}`, `first round, public rank more than 10 from the pick: ${(reach / N).toFixed(2)} a draft`, `estimates of 97 or more, the largest draft: ${highShare.toFixed(3)}%`);
    console.log(lines.join('\n'));
    expect(top48 / N).toBeGreaterThanOrEqual(24);
    expect(deep / N).toBeLessThanOrEqual(1.0);
    expect(firstOk).toBeGreaterThanOrEqual(16);
    expect(reach / N).toBeGreaterThanOrEqual(4);
    expect(highShare).toBeLessThan(0.5);
  }, 300000);
});

describe('draft day: the reveal and one pick at a time', () => {
  it('revealLottery shows places one at a time, returns a new state, never lowers the count, and an old save shows nothing', () => {
    expect(lotteryShown(open.draft!)).toBe(0);
    const a = revealLottery(open, 3);
    expect(a).not.toBe(open);
    expect(open.draft!.shown).toBeUndefined();
    expect(lotteryShown(a.draft!)).toBe(3);
    expect(lotteryShown(revealLottery(a, 1).draft!)).toBe(3);
    expect(revealLottery(a, 1)).toBe(a);
    expect(lotteryShown(revealLottery(a, 99).draft!)).toBe(16);
    expect(lotteryShown(revealLottery(a, 4).draft!)).toBe(4);
  });
  it('shows all of it once the draft has begun or is done, whatever the count', () => {
    const begun = draftSim(open, 'next');
    expect(lotteryShown(begun.draft!)).toBe(16);
    expect(lotteryShown(draftSim(setDraftAuto(open, true), 'end').draft!)).toBe(16);
  });
  it('a revealed count survives a save round trip', () => {
    const a = revealLottery(open, 5);
    const back = loadFromJson(saveToJson(a), leagueFile(), undefined, file);
    expect(lotteryShown(back.draft!)).toBe(5);
    expect(back.draft!.shown).toBe(5);
  });
  it('a state with no draft is returned as it is', () => {
    const { draft: _d, ...rest } = open;
    expect(revealLottery(rest as LeagueState, 4)).toBe(rest);
  });
  it('draftSim "next" makes exactly one pick, by the staff of the team on the clock', () => {
    const a = draftSim(open, 'next');
    expect(a.draft!.at).toBe(1);
    expect(a.draft!.picks[0]!.prospect).not.toBeNull();
    expect(a.draft!.picks[1]!.prospect).toBeNull();
    const b = draftSim(a, 'next');
    expect(b.draft!.at).toBe(2);
    expect(open.draft!.at).toBe(0);
  });
  it('"next" stops at the user\'s pick and does nothing there with auto off; with auto on the staff pick for him', () => {
    let s = draftSim(open, 'mine');
    expect(clock(s).club).toBe(s.userClub);
    expect(draftSim(s, 'next')).toBe(s);
    const auto = draftSim(setDraftAuto(s, true), 'next');
    expect(auto.draft!.at).toBe(s.draft!.at + 1);
    expect(auto.draft!.picks[s.draft!.at]!.prospect).not.toBeNull();
  });
  it('one "next" at a time makes the same picks as "mine" would', () => {
    const viaMine = draftSim(open, 'mine');
    let s = open;
    while (onClock(s) !== null && !(clock(s).club === s.userClub)) s = draftSim(s, 'next');
    expect(s.draft!.at).toBe(viaMine.draft!.at);
    expect(s.draft!.picks).toEqual(viaMine.draft!.picks);
  });
  it('"next" on the last pick finishes the summer', () => {
    let s = setDraftAuto(open, true);
    s = draftSim(s, 'end');
    expect(s.draft!.done).toBe(true);
    expect(draftSim(s, 'next')).toBe(s);
  });
});
