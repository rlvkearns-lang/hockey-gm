import { describe, expect, it } from 'vitest';
import { applyCalls, newBox, nextExpiry, release, tick, type Assigned, type Box } from '../src/penalties';
import { callLabel, type CallItem, type CallType } from '../src/penalty-data';
import type { TeamState } from '../src/play';
import type { PenaltySummary } from '../src/types';

/** Just enough of a side for the engine: eight skaters (s0 to s7), a goalie and the totals. */
function side(side: 'home' | 'away'): { t: TeamState; box: Box } {
  const p = side === 'home' ? 'h' : 'a';
  const lines = Array.from({ length: 8 }, (_, i) => ({ id: `${p}${i}`, side, pim: 0, fights: 0 }));
  const t = {
    side, lines,
    goalieLine: { id: `${p}g`, side, pim: 0 },
    totals: { pim: 0, benchPim: 0, ppOpportunities: 0 },
  } as unknown as TeamState;
  return { t, box: newBox(8) };
}

const item = (key: string, type: CallType, minutes: number, bench = false): CallItem => ({ key, type, minutes, label: callLabel(key, type, minutes), bench });
const MIN = (key = 'tripping') => item(key, 'MIN', 2);
const call = (s: { t: TeamState; box: Box }, it: CallItem, who: number, servedBy = -1): Assigned => ({ t: s.t, item: it, who, servedBy });

function play(calls: (h: ReturnType<typeof side>, a: ReturnType<typeof side>) => Assigned[], setup?: (h: ReturnType<typeof side>, a: ReturnType<typeof side>) => void, opts?: { answer?: boolean }) {
  const h = side('home'), a = side('away');
  setup?.(h, a);
  const out: PenaltySummary[] = [];
  applyCalls(calls(h, a), h, a, 2, 600.4, out, opts);
  return { h, a, out };
}

/** Every minute booked lies with a skater, the goalie or the bench. */
function identity(t: TeamState): void {
  const sum = t.lines.reduce((s, l) => s + l.pim, 0) + t.goalieLine.pim + t.totals.benchPim;
  expect(t.totals.pim).toBe(sum);
}
const lefts = (xs: { left: number }[]) => xs.map((p) => p.left);
const whos = (xs: { who: number }[]) => xs.map((p) => p.who);

describe('applyCalls: minors', () => {
  it('sends a lone minor to the box and gives the other side a power play', () => {
    const { h, a, out } = play((h) => [call(h, MIN(), 2)]);
    expect(h.box.serving).toEqual([{ who: 2, left: 120 }]);
    expect(h.box.out).toEqual([]);
    expect(h.box.count[2]).toBe(1);
    expect(h.t.lines[2]!.pim).toBe(2);
    expect(h.t.totals.pim).toBe(2);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.totals.ppOpportunities).toBe(0);
    expect(out).toEqual([{ period: 2, clock: 600, side: 'home', player: 'h2', call: 'Tripping', minutes: 2, kind: 'minor' }]);
    identity(h.t);
  });

  it('serves one minor a side at full strength as a coincidental pair, four on four', () => {
    const { h, a, out } = play((h, a) => [call(h, MIN(), 1), call(a, MIN('hooking'), 3)]);
    expect(h.box.serving).toEqual([{ who: 1, left: 120, coincidental: true }]);
    expect(a.box.serving).toEqual([{ who: 3, left: 120, coincidental: true }]);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
    expect(out.map((o) => o.coincidental)).toEqual([true, true]);
    expect(out.map((o) => o.side)).toEqual(['home', 'away']);
    // A power-play goal does not end a coincidental minor.
    release(h.box);
    expect(h.box.serving.length).toBe(1);
  });

  it('cancels a minor a side when a box is busy: both men sit, nobody is short', () => {
    const { h, a } = play((h, a) => [call(h, MIN(), 1), call(a, MIN(), 3)], (h) => { h.box.serving.push({ who: 6, left: 50 }); h.box.count[6] = 1; });
    expect(h.box.serving).toEqual([{ who: 6, left: 50 }]);
    expect(h.box.out).toEqual([{ who: 1, left: 120 }]);
    expect(a.box.serving).toEqual([]);
    expect(a.box.out).toEqual([{ who: 3, left: 120 }]);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
  });

  it('cancels one for one: two minors against one leave one power play, and the cancelled men come back after 120 s', () => {
    const { h, a } = play((h, a) => [call(h, MIN(), 1), call(h, MIN('hooking'), 2), call(a, MIN('slashing'), 3)]);
    expect(h.box.serving).toEqual([{ who: 2, left: 120 }]);
    expect(h.box.out).toEqual([{ who: 1, left: 120 }]);
    expect(a.box.serving).toEqual([]);
    expect(a.box.out).toEqual([{ who: 3, left: 120 }]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.totals.ppOpportunities).toBe(0);
    expect(nextExpiry(h.box)).toBe(120);
    // The out entries run down with the clock and the men are free again, with no change of manpower from them.
    tick(h.box, 120); tick(a.box, 120);
    expect(h.box.serving).toEqual([]); expect(h.box.out).toEqual([]); expect(a.box.out).toEqual([]);
    expect(h.box.count.every((c) => c === 0)).toBe(true);
    expect(a.box.count.every((c) => c === 0)).toBe(true);
    identity(h.t); identity(a.t);
  });

  it('serves a double minor as one penalty of 240 s, two power-play opportunities, whose first half a goal ends', () => {
    const { h, a, out } = play((h) => [call(h, item('high-sticking-double-minor', 'MIN', 4), 4)]);
    expect(h.box.serving).toEqual([{ who: 4, left: 240 }]);
    expect(a.t.totals.ppOpportunities).toBe(2);
    expect(h.t.lines[4]!.pim).toBe(4);
    expect(out[0]).toMatchObject({ kind: 'double', minutes: 4, call: 'High-sticking (double minor)' });
    release(h.box);
    expect(h.box.serving).toEqual([{ who: 4, left: 120 }]);
    release(h.box);
    expect(h.box.serving).toEqual([]);
    expect(h.box.count[4]).toBe(0);
  });

  it('books a bench minor to the team, and a forward serves it', () => {
    const { h, a, out } = play((h) => [call(h, item('too-many-men-on-the-ice', 'BEN', 2, true), -1, 5)]);
    expect(h.box.serving).toEqual([{ who: 5, left: 120 }]);
    expect(h.t.totals.benchPim).toBe(2);
    expect(h.t.totals.pim).toBe(2);
    expect(h.t.lines.every((l) => l.pim === 0)).toBe(true);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(out[0]).toMatchObject({ player: '', servedBy: 'h5', kind: 'bench', minutes: 2, call: 'Too many men on the ice (bench)' });
    identity(h.t);
  });

  it('books a goalie\'s minor to the goalie, and a forward serves it', () => {
    const { h, out } = play((h) => [call(h, item('interference-goalkeeper', 'MIN', 2), -2, 6)]);
    expect(h.t.goalieLine.pim).toBe(2);
    expect(h.t.lines.every((l) => l.pim === 0)).toBe(true);
    expect(h.box.serving).toEqual([{ who: 6, left: 120 }]);
    expect(out[0]).toMatchObject({ player: 'hg', servedBy: 'h6' });
    identity(h.t);
  });

  it('holds the box rule: two serve, a third waits', () => {
    const { h } = play((h) => [call(h, MIN(), 0), call(h, MIN(), 1), call(h, MIN(), 2)]);
    expect(whos(h.box.serving)).toEqual([0, 1]);
    expect(whos(h.box.waiting)).toEqual([2]);
    tick(h.box, 120);
    expect(whos(h.box.serving)).toEqual([2]);
    expect(h.box.waiting).toEqual([]);
  });

  it('does not throw with no one to sit it: a bench minor with no server books the minutes only', () => {
    const { h, out } = play((h) => [call(h, item('too-many-men-on-the-ice', 'BEN', 2, true), -1, -1)]);
    expect(h.box.serving).toEqual([]);
    expect(h.t.totals.benchPim).toBe(2);
    expect(out.length).toBe(1);
  });
});

describe('applyCalls: majors, misconducts, penalty shots', () => {
  it('sits both fighters five minutes with the sides at strength, and counts the fight for each', () => {
    const fight = item('fighting', 'MAJ', 5);
    const { h, a, out } = play((h, a) => [call(h, fight, 1), call(a, fight, 2)], undefined, { answer: true });
    expect(h.box.serving).toEqual([]); expect(a.box.serving).toEqual([]);
    expect(h.box.out).toEqual([{ who: 1, left: 300 }]);
    expect(a.box.out).toEqual([{ who: 2, left: 300 }]);
    expect(h.t.lines[1]!.fights).toBe(1); expect(a.t.lines[2]!.fights).toBe(1);
    expect(h.t.lines[1]!.pim).toBe(5);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
    expect(out.map((o) => o.kind)).toEqual(['fight', 'fight']);
    expect(out.every((o) => o.answer === true)).toBe(true);
    expect(out[0]!.call).toBe('Fighting (major)');
    tick(h.box, 300); tick(a.box, 300);
    expect(h.box.count[1]).toBe(0); expect(a.box.count[2]).toBe(0);
    identity(h.t); identity(a.t);
  });

  it('serves a boarding major with a game misconduct short-handed 300 s that a goal does not end; the man never returns, the sitter does', () => {
    const { h, a, out } = play((h) => [call(h, item('boarding', 'MAJ', 5), 1, 4), call(h, item('game-misconduct', 'GAM', 10), 1)]);
    expect(h.box.serving).toEqual([{ who: 4, left: 300, major: true }]);
    expect(h.box.out).toEqual([{ who: 1, left: Infinity }]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.lines[1]!.pim).toBe(15);
    expect(out.map((o) => [o.kind, o.servedBy])).toEqual([['major', 'h4'], ['game', undefined]]);
    release(h.box);
    expect(h.box.serving).toEqual([{ who: 4, left: 300, major: true }]);
    tick(h.box, 299);
    expect(h.box.serving.length).toBe(1);
    tick(h.box, 1);
    expect(h.box.serving).toEqual([]);
    expect(h.box.count[4]).toBe(0);
    expect(h.box.count[1]).toBe(1);
    tick(h.box, 100000);
    expect(h.box.count[1]).toBe(1);
    expect(nextExpiry(h.box)).toBe(Infinity);
    identity(h.t);
  });

  it('serves a match penalty as a major with the man ejected', () => {
    const { h, a } = play((h) => [call(h, item('match-penalty', 'MAT', 5), 2, 5)]);
    expect(h.box.serving).toEqual([{ who: 5, left: 300, major: true }]);
    expect(h.box.out).toEqual([{ who: 2, left: Infinity }]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.lines[2]!.pim).toBe(5);
  });

  it('serves a major with a minor as ordinary penalties side by side', () => {
    const { h, a } = play((h) => [call(h, item('cross-checking', 'MAJ', 5), 1), call(h, MIN(), 2)]);
    expect(h.box.serving).toEqual([{ who: 1, left: 300, major: true }, { who: 2, left: 120 }]);
    expect(a.t.totals.ppOpportunities).toBe(2);
    // A goal ends the minor, not the major.
    release(h.box);
    expect(h.box.serving).toEqual([{ who: 1, left: 300, major: true }]);
    release(h.box);
    expect(h.box.serving).toEqual([{ who: 1, left: 300, major: true }]);
  });

  it('puts both majors out when each side has a power play to give at one whistle', () => {
    const maj = item('slashing', 'MAJ', 5);
    const { h, a } = play((h, a) => [call(h, maj, 1), call(a, maj, 2)]);
    expect(h.box.serving).toEqual([]); expect(a.box.serving).toEqual([]);
    expect(h.box.out).toEqual([{ who: 1, left: 300 }]);
    expect(a.box.out).toEqual([{ who: 2, left: 300 }]);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
  });

  it('shortens a minor with a misconduct by 120 s and brings the man back after 720 s', () => {
    const { h, a, out } = play((h) => [call(h, MIN('roughing'), 1), call(h, item('misconduct', 'MIS', 10), 1)]);
    expect(h.box.serving).toEqual([{ who: 1, left: 120 }]);
    expect(h.box.out).toEqual([{ who: 1, left: 720 }]);
    expect(h.box.count[1]).toBe(2);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.lines[1]!.pim).toBe(12);
    expect(out.map((o) => o.kind)).toEqual(['minor', 'misconduct']);
    tick(h.box, 120);
    expect(h.box.serving).toEqual([]);
    expect(h.box.count[1]).toBe(1);
    tick(h.box, 599);
    expect(h.box.count[1]).toBe(1);
    tick(h.box, 1);
    expect(h.box.count[1]).toBe(0);
    identity(h.t);
  });

  it('keeps a lone misconduct off the power play: ten minutes, nobody short', () => {
    const { h, a } = play((h) => [call(h, item('misconduct', 'MIS', 10), 3)]);
    expect(h.box.serving).toEqual([]);
    expect(h.box.out).toEqual([{ who: 3, left: 600 }]);
    expect(a.t.totals.ppOpportunities).toBe(0);
    expect(h.t.lines[3]!.pim).toBe(10);
  });

  it('ejects a man for a lone game misconduct', () => {
    const { h } = play((h) => [call(h, item('abuse-of-officials', 'GAM', 10), 3)]);
    expect(h.box.out).toEqual([{ who: 3, left: Infinity }]);
    expect(h.box.serving).toEqual([]);
    expect(h.t.lines[3]!.pim).toBe(10);
  });

  it('writes a penalty shot as a summary only', () => {
    const { h, a, out } = play((h) => [call(h, item('ps-hooking-on-breakaway', 'PS', 0), 2)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'shot', minutes: 0, player: 'h2' });
    expect(h.box.serving).toEqual([]); expect(h.box.out).toEqual([]);
    expect(h.t.totals.pim).toBe(0); expect(a.t.totals.ppOpportunities).toBe(0);
  });

  it('applies a fight with an instigator: the fighting majors, an instigator minor and misconduct on one man', () => {
    const fight = item('fighting', 'MAJ', 5);
    const { h, a, out } = play((h, a) => [
      call(h, fight, 1), call(h, item('instigator', 'MIN', 2), 1), call(h, item('instigator-misconduct', 'MIS', 10), 1), call(a, fight, 2),
    ]);
    expect(h.box.serving).toEqual([{ who: 1, left: 120 }]);
    expect(whos(h.box.out).sort()).toEqual([1, 1]);
    expect(lefts(h.box.out).sort((x, y) => x - y)).toEqual([300, 720]);
    expect(a.box.out).toEqual([{ who: 2, left: 300 }]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(out).toHaveLength(4);
    expect(h.t.lines[1]!.pim).toBe(17);
    identity(h.t); identity(a.t);
  });
});

describe('applyCalls: the moments a season holds once or twice', () => {
  it('takes five roughing minors a side with only five skaters on, without a throw', () => {
    const { h, a, out } = play((h, a) => [
      ...[0, 1, 2, 3, 4].map((i) => call(h, MIN('roughing'), i)),
      ...[0, 1, 2, 3, 4].map((i) => call(a, MIN('roughing'), i)),
    ]);
    expect(out).toHaveLength(10);
    expect(h.box.serving).toEqual([]); expect(a.box.serving).toEqual([]);
    expect(whos(h.box.out)).toEqual([0, 1, 2, 3, 4]);
    expect(h.t.totals.pim).toBe(10);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
    tick(h.box, 120); tick(a.box, 120);
    expect(h.box.count.every((c) => c === 0)).toBe(true);
    identity(h.t); identity(a.t);
  });

  it('keeps the books for every case: skaters, goalie and bench make up the team minutes', () => {
    const { h, a } = play((h, a) => [
      call(h, item('too-many-men-on-the-ice', 'BEN', 2, true), -1, 5), call(h, item('interference-goalkeeper', 'MIN', 2), -2, 6),
      call(h, item('boarding', 'MAJ', 5), 1, 4), call(h, item('game-misconduct', 'GAM', 10), 1), call(a, MIN(), 2),
    ]);
    expect(h.t.totals.pim).toBe(2 + 2 + 5 + 10);
    identity(h.t); identity(a.t);
  });
});

describe('applyCalls: the carried-over fixes of Task 1\'s review', () => {
  it('(a) books a bench misconduct or game misconduct to the bench and sits nobody, whoever is named to serve it', () => {
    for (const it of [item('unsportsmanlike-conduct-bench', 'MIS', 10, true), item('game-misconduct-head-coach', 'GAM', 10, true)]) {
      const { h, a, out } = play((h) => [call(h, it, -1, 5)]);
      expect(h.box.serving).toEqual([]);
      expect(h.box.out).toEqual([]);
      expect(h.box.count.every((c) => c === 0)).toBe(true);
      expect(h.t.totals.benchPim).toBe(10);
      expect(a.t.totals.ppOpportunities).toBe(0);
      expect(out[0]!.servedBy).toBeUndefined();
      expect(nextExpiry(h.box)).toBe(Infinity);
      identity(h.t);
    }
  });

  it('(b) keeps a goalie in for a game misconduct: no one sits, no one is ejected', () => {
    const { h, out } = play((h) => [call(h, item('game-misconduct', 'GAM', 10), -2, 5)]);
    expect(h.box.serving).toEqual([]); expect(h.box.out).toEqual([]);
    expect(h.t.goalieLine.pim).toBe(10);
    expect(out[0]!.ejected).toBeUndefined();
    expect(out[0]!.servedBy).toBeUndefined();
    identity(h.t);
  });

  it('(b) keeps a goalie in for a match penalty: a forward serves the five minutes, nobody is ejected', () => {
    const { h, a, out } = play((h) => [call(h, item('match-penalty', 'MAT', 5), -2, 5)]);
    expect(h.box.serving).toEqual([{ who: 5, left: 300, major: true }]);
    expect(h.box.out).toEqual([]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.goalieLine.pim).toBe(5);
    expect(out[0]).toMatchObject({ player: 'hg', servedBy: 'h5', kind: 'match' });
    expect(out[0]!.ejected).toBeUndefined();
    identity(h.t);
  });

  it('(b) a misconduct of an ejected man sits nobody', () => {
    const { h } = play((h) => [call(h, item('boarding', 'MAJ', 5), 1, 4), call(h, item('misconduct', 'MIS', 10), 1, 6), call(h, item('game-misconduct', 'GAM', 10), 1)]);
    expect(h.box.serving).toEqual([{ who: 4, left: 300, major: true }]);
    expect(h.box.out).toEqual([{ who: 1, left: Infinity }]);
    expect(h.box.count[6]).toBe(0);
  });

  it('(c) marks a summary coincidental only when a man was placed', () => {
    // One minor a side at full strength is a coincidental pair; the bench minor with no one to sit it is placed nowhere.
    const { h, a, out } = play((h, a) => [call(h, MIN(), 1), call(a, MIN('hooking'), 3), call(h, item('too-many-men-on-the-ice', 'BEN', 2, true), -1, -1)]);
    expect(h.box.serving).toEqual([{ who: 1, left: 120, coincidental: true }]);
    expect(a.box.serving).toEqual([{ who: 3, left: 120, coincidental: true }]);
    expect(out.map((o) => o.coincidental)).toEqual([true, true, undefined]);
    expect(h.t.totals.benchPim).toBe(2);
  });

  it('(d) cancels one unit of a double minor against a minor and keeps the other', () => {
    const { h, a } = play((h, a) => [call(h, item('high-sticking-double-minor', 'MIN', 4), 4), call(a, MIN('slashing'), 3)]);
    expect(h.box.serving).toEqual([{ who: 4, left: 120 }]);
    expect(h.box.out).toEqual([{ who: 4, left: 120 }]);
    expect(h.box.count[4]).toBe(2);
    expect(a.box.serving).toEqual([]);
    expect(a.box.out).toEqual([{ who: 3, left: 120 }]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.totals.ppOpportunities).toBe(0);
    expect(h.t.lines[4]!.pim).toBe(4);
    tick(h.box, 120); tick(a.box, 120);
    expect(h.box.count[4]).toBe(0);
    expect(nextExpiry(h.box)).toBe(Infinity);
    identity(h.t); identity(a.t);
  });

  it('(d) offsets two minors a side: all four men sit 120 s, nobody short, no power play', () => {
    const { h, a } = play((h, a) => [call(h, MIN(), 1), call(h, MIN('hooking'), 2), call(a, MIN('slashing'), 3), call(a, MIN('holding'), 4)]);
    expect(h.box.serving).toEqual([]); expect(a.box.serving).toEqual([]);
    expect(h.box.out).toEqual([{ who: 1, left: 120 }, { who: 2, left: 120 }]);
    expect(a.box.out).toEqual([{ who: 3, left: 120 }, { who: 4, left: 120 }]);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
    tick(h.box, 120); tick(a.box, 120);
    expect(h.box.count.every((c) => c === 0)).toBe(true);
    expect(a.box.count.every((c) => c === 0)).toBe(true);
  });

  it('(e) does not need a box on a call', () => {
    const c = call(side('home'), MIN(), 0);
    expect('box' in c).toBe(false);
  });
});

describe('applyCalls: Task 3 (answers, and majors a side beside a pair of minors)', () => {
  it('marks every call of an answer moment as an answer, the hit as well as the fights', () => {
    const fight = item('fighting', 'MAJ', 5);
    const { out } = play((h, a) => [call(h, item('boarding', 'MIN', 2), 3), call(h, fight, 1), call(a, fight, 2)], undefined, { answer: true });
    expect(out.map((o) => o.kind)).toEqual(['minor', 'fight', 'fight']);
    expect(out.every((o) => o.answer === true)).toBe(true);
    const plain = play((h, a) => [call(h, item('boarding', 'MIN', 2), 3), call(h, fight, 1), call(a, fight, 2)]);
    expect(plain.out.some((o) => o.answer !== undefined)).toBe(false);
  });

  it('lets majors on both sides offset even beside one minor a side at full strength (the minors cancel, nobody is short)', () => {
    const maj = item('slashing', 'MAJ', 5);
    const { h, a, out } = play((h, a) => [call(h, MIN(), 1), call(h, maj, 2), call(a, MIN('hooking'), 3), call(a, maj, 4)]);
    expect(h.box.serving).toEqual([]); expect(a.box.serving).toEqual([]);
    expect(h.t.totals.ppOpportunities + a.t.totals.ppOpportunities).toBe(0);
    expect(out.some((o) => o.coincidental)).toBe(false);
    expect(whos(h.box.out).sort()).toEqual([1, 2]); expect(whos(a.box.out).sort()).toEqual([3, 4]);
  });

  it('still serves one minor a side as a coincidental pair when only one side also has a major', () => {
    const maj = item('slashing', 'MAJ', 5);
    const { h, a } = play((h, a) => [call(h, MIN(), 1), call(h, maj, 2), call(a, MIN('hooking'), 3)]);
    expect(a.t.totals.ppOpportunities).toBe(1);
    expect(h.t.totals.ppOpportunities).toBe(0);
    expect(h.box.serving.map((p) => p.who).sort()).toEqual([1, 2]);
    expect(a.box.serving).toEqual([{ who: 3, left: 120, coincidental: true }]);
  });
});
