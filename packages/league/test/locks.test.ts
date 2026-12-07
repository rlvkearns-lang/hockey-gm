/**
 * Locks: the owner pins a player to a slot in a group the coach decides; the coach honours the locks first and fills the
 * rest his usual way. A lock that cannot stand is skipped with a news line (names and words, never ids), and stays.
 */
import { describe, expect, it } from 'vitest';
import { coachPlan, lockKey, loadFromJson, newLeague, saveToJson, setClub, type ClubState } from '../src/index';
import { leagueFile } from './helpers';

const league = () => newLeague(leagueFile(), 'TOR', 1);
const ctx = { backToBack: false, gameSeed: 1 };
const toronto = (st = league()): ClubState => st.clubs.find((c) => c.id === 'TOR')!;
const nameOf = (c: ClubState, id: string) => c.players.find((p) => p.id === id)!.name;

describe('lockKey', () => {
  it('is group:unit:slot, counted from 0', () => {
    expect(lockKey('forwards', 1, 2)).toBe('forwards:1:2');
  });
});

describe('the coach with locks', () => {
  it('with no locks, or an empty map, is exactly today\'s plan', () => {
    const c = toronto();
    expect(coachPlan({ ...c, locks: {} }, ctx)).toEqual(coachPlan(c, ctx));
  });

  it('keeps a locked fourth-liner on line 1; every man stays once and the dressed forwards are the same twelve', () => {
    const c = toronto();
    const base = coachPlan(c, ctx).team.lines;
    const x = base.forwards[3]![1];
    const plan = coachPlan({ ...c, locks: { [lockKey('forwards', 0, 1)]: x } }, ctx);
    const f = plan.team.lines.forwards;
    expect(f[0]![1]).toBe(x);
    const all = f.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all)).toEqual(new Set(base.forwards.flat()));
    expect(plan.notes).toEqual([]);
    // The coach's own best man is still on line 1, beside the lock.
    expect(f[0]!.includes(base.forwards[0]![1])).toBe(true);
    // The pairs are untouched.
    expect(plan.team.lines.defence).toEqual(base.defence);
  });

  it('keeps two locks in one line', () => {
    const c = toronto();
    const base = coachPlan(c, ctx).team.lines;
    const a = base.forwards[3]![0], b = base.forwards[3]![2];
    const plan = coachPlan({ ...c, locks: { [lockKey('forwards', 1, 0)]: a, [lockKey('forwards', 1, 2)]: b } }, ctx);
    expect(plan.team.lines.forwards[1]![0]).toBe(a);
    expect(plan.team.lines.forwards[1]![2]).toBe(b);
    const all = plan.team.lines.forwards.flat();
    expect(new Set(all).size).toBe(12);
  });

  it('keeps a lock on a defence pair', () => {
    const c = toronto();
    const base = coachPlan(c, ctx).team.lines;
    const x = base.defence[2]![1];
    const plan = coachPlan({ ...c, locks: { [lockKey('defence', 0, 1)]: x } }, ctx);
    expect(plan.team.lines.defence[0]![1]).toBe(x);
    const all = plan.team.lines.defence.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(plan.team.lines.forwards).toEqual(base.forwards);
  });

  it('keeps a lock in power-play unit 1 and leaves the other units the coach\'s', () => {
    const c = toronto();
    const base = coachPlan(c, ctx);
    const pp = (base.team.units ?? { powerPlay: [] as string[][] }).powerPlay;
    const dressed = base.team.lines.forwards.flat();
    const inPP1 = new Set(pp[0] ?? []);
    const x = dressed.find((id) => !inPP1.has(id))!;
    const plan = coachPlan({ ...c, locks: { [lockKey('powerPlay', 0, 2)]: x } }, ctx);
    expect(plan.team.units!.powerPlay[0]![2]).toBe(x);
    expect(new Set(plan.team.units!.powerPlay[0]).size).toBe(5);
    expect(plan.team.units!.penaltyKill).toEqual([]);
    expect(plan.notes).toEqual([]);
  });

  it('skips a lock on a scratched man with one line in plain words, and the coach fills the slot', () => {
    const c = toronto();
    const x = coachPlan(c, ctx).team.lines.forwards[3]![1];
    const club: ClubState = { ...c, scratches: [x], locks: { [lockKey('forwards', 0, 1)]: x } };
    const plan = coachPlan(club, ctx);
    expect(plan.team.lines.forwards.flat()).not.toContain(x);
    expect(plan.team.lines.forwards[0]).toHaveLength(3);
    const note = plan.notes.find((n) => n.includes(nameOf(c, x)))!;
    expect(note).toBeDefined();
    expect(note).toMatch(/forward line 1 C/);
    expect(note).toMatch(/scratched/);
    expect(note).not.toMatch(/forwards:|\d{7}/);
  });

  it('skips the second of two locks on one man, with a note', () => {
    const c = toronto();
    const x = coachPlan(c, ctx).team.lines.forwards[3]![1];
    const plan = coachPlan({ ...c, locks: { [lockKey('forwards', 0, 1)]: x, [lockKey('forwards', 1, 1)]: x } }, ctx);
    const all = plan.team.lines.forwards.flat();
    expect(new Set(all).size).toBe(all.length);
    expect(plan.team.lines.forwards[0]![1]).toBe(x);
    expect(plan.notes.filter((n) => n.includes(nameOf(c, x)))).toHaveLength(1);
  });

  it('skips the lock of a man no longer on the club, saying so without an id', () => {
    const c = toronto();
    const plan = coachPlan({ ...c, locks: { [lockKey('forwards', 0, 1)]: 'gone-1' } }, ctx);
    expect(plan.notes.join(' ')).toMatch(/forward line 1 C/);
    expect(plan.notes.join(' ')).not.toMatch(/gone-1/);
    expect(plan.team.lines.forwards[0]).toHaveLength(3);
  });

  it('locks in a group the owner set are ignored (the owner\'s slots are the owner\'s)', () => {
    const c = toronto();
    const base = coachPlan(c, ctx).team.lines;
    const lines = { forwards: base.forwards, defence: base.defence, goalie: '' };
    const x = base.forwards[3]![1];
    expect(coachPlan({ ...c, lines, locks: { [lockKey('forwards', 0, 1)]: x } }, ctx).team.lines).toEqual(coachPlan({ ...c, lines }, ctx).team.lines);
  });

  it('a lock with one group owner-set and the other the coach\'s holds in the coach\'s group', () => {
    const c = toronto();
    const base = coachPlan(c, ctx).team.lines;
    const lines = { forwards: base.forwards, defence: [] as [string, string][], goalie: '' };
    const x = base.defence[2]![0];
    const plan = coachPlan({ ...c, lines, locks: { [lockKey('defence', 0, 0)]: x } }, ctx);
    expect(plan.team.lines.defence[0]![0]).toBe(x);
    expect(plan.team.lines.forwards).toEqual(base.forwards);
  });
});

describe('odd locks', () => {
  it('a forward locked on a defence pair is honoured', () => {
    const c = toronto();
    const f = coachPlan(c, ctx).team.lines.forwards[3]![1];
    const plan = coachPlan({ ...c, locks: { [lockKey('defence', 0, 0)]: f } }, ctx);
    expect(plan.team.lines.defence[0]![0]).toBe(f);
    const all = [...plan.team.lines.forwards.flat(), ...plan.team.lines.defence.flat()];
    expect(new Set(all).size).toBe(all.length);
    expect(plan.notes).toEqual([]);
  });

  it('a lock on a slot that does not exist is ignored by the coach, and a missing map or null means no locks', () => {
    const c = toronto();
    const base = coachPlan(c, ctx);
    const x = base.team.lines.forwards[3]![1];
    expect(coachPlan({ ...c, locks: { 'forwards:9:9': x, 'powerPlay:5:0': x, 'nonsense': x } }, ctx)).toEqual(base);
    expect(coachPlan({ ...c, locks: null as never }, ctx)).toEqual(base);
  });

  it('setClub takes locks: null as none, and a stale bad key never blocks a patch that leaves locks alone', () => {
    const st = league();
    const x = coachPlan(toronto(st), ctx).team.lines.forwards[3]![1];
    const odd = { ...st, clubs: st.clubs.map((c) => (c.id === 'TOR' ? { ...c, locks: { 'forwards:9:9': x } } : c)) };
    expect(() => setClub(odd, 'TOR', { tactics: null })).not.toThrow();
    expect(() => setClub(odd, 'TOR', { locks: { 'forwards:9:9': x } })).not.toThrow();
    expect(toronto(setClub(odd, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: x } })).locks).toEqual({ [lockKey('forwards', 0, 1)]: x });
    expect(() => setClub(st, 'TOR', { locks: null as never })).not.toThrow();
  });
});

describe('setClub and the save with locks', () => {
  it('stores locks, and a patch without locks leaves them', () => {
    const st = league();
    const x = coachPlan(toronto(st), ctx).team.lines.forwards[3]![1];
    const a = setClub(st, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: x } });
    expect(toronto(a).locks).toEqual({ [lockKey('forwards', 0, 1)]: x });
    expect(toronto(setClub(a, 'TOR', { tactics: null })).locks).toEqual({ [lockKey('forwards', 0, 1)]: x });
    expect(toronto(setClub(a, 'TOR', { locks: {} })).locks).toEqual({});
  });

  it('refuses a new lock on a scratched man, a goalie, an unknown man or a bad slot, in words; an old lock on a man scratched later stays', () => {
    const st = league();
    const c = toronto(st);
    const x = coachPlan(c, ctx).team.lines.forwards[3]![1];
    const g = c.players.find((p) => p.position === 'G')!;
    const out = setClub(st, 'TOR', { scratches: [x] });
    expect(() => setClub(out, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: x } })).toThrow(/is scratched/);
    expect(() => setClub(st, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: g.id } })).toThrow(/goalie/);
    expect(() => setClub(st, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: 'nobody' } })).toThrow(/no player/);
    expect(() => setClub(st, 'TOR', { locks: { 'forwards:9:9': x } })).toThrow(/slot/);
    const locked = setClub(st, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: x } });
    const later = setClub(locked, 'TOR', { scratches: [x] });
    expect(toronto(later).locks).toEqual({ [lockKey('forwards', 0, 1)]: x });
    // Resending the same lock while he is scratched is not a new lock.
    expect(() => setClub(later, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: x } })).not.toThrow();
  });

  it('a save round-trips locks, and a save without locks loads as none', () => {
    const st = league();
    expect(toronto(loadFromJson(saveToJson(st))).locks).toBeUndefined();
    const x = coachPlan(toronto(st), ctx).team.lines.forwards[3]![1];
    const a = setClub(st, 'TOR', { locks: { [lockKey('forwards', 0, 1)]: x } });
    expect(toronto(loadFromJson(saveToJson(a))).locks).toEqual({ [lockKey('forwards', 0, 1)]: x });
    expect(coachPlan(toronto(loadFromJson(saveToJson(st))), ctx)).toEqual(coachPlan(toronto(st), ctx));
  });
});
