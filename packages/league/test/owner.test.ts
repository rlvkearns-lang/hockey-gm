/**
 * The owner's choices as the page sends them: setClub refuses lines, units, a goalie or scratches that cannot stand,
 * in plain words naming the man (with his position: two men can share a name) and the slots; a slot left empty ('')
 * is the coach's to fill, and a group left empty is the coach's to build, without notes. No test reads a particular
 * player's numbers (the league file changes under this package): men are picked by position and the coach's order.
 */
import { describe, expect, it } from 'vitest';
import { coachPlan, newLeague, seedPlayoffs, setClub, simUntil, type ClubState, type LeagueState } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

const ctx = { backToBack: false, gameSeed: 3 };
const fresh = () => newLeague(leagueFile(), 'VAN', 1);
const van = (st: LeagueState) => st.clubs.find((c) => c.id === 'VAN')!;
const coachLines = (club: ClubState) => coachPlan({ ...club, lines: null }, ctx).team.lines;
const nameOf = (club: ClubState, id: string) => club.players.find((p) => p.id === id)!.name;

describe('setClub refuses what cannot stand, in plain words', () => {
  it('a man in two slots of the line-up', () => {
    const st = fresh();
    const c = coachLines(van(st));
    const lines = { forwards: c.forwards.map((l) => [...l] as [string, string, string]), defence: c.defence.map((p) => [...p] as [string, string]), goalie: '' };
    const twice = lines.forwards[0]![1];
    lines.forwards[2]![0] = twice;
    expect(() => setClub(st, 'VAN', { lines })).toThrow(new RegExp(`${nameOf(van(st), twice)} \\(\\w+\\) is in two slots: forward line 1 C and forward line 3 LW`));
  });

  it('a scratched man in a line, and scratching a man who is in the lines', () => {
    const st = fresh();
    const c = coachLines(van(st));
    const lines = { forwards: c.forwards, defence: c.defence, goalie: '' };
    const man = c.defence[1]![1];
    const withLines = setClub(st, 'VAN', { lines });
    expect(() => setClub(withLines, 'VAN', { scratches: [man] })).toThrow(new RegExp(`${nameOf(van(st), man)} \\(\\w+\\) is scratched but is in defence pair 2 RD`));
    const scratched = setClub(st, 'VAN', { scratches: [man] });
    expect(() => setClub(scratched, 'VAN', { lines })).toThrow(/is scratched but is in defence pair 2 RD/);
    // Both at once, with his slot left to the coach, is fine.
    const open = { ...lines, defence: lines.defence.map((p, i) => (i === 1 ? [p[0], ''] as [string, string] : p)) };
    expect(() => setClub(st, 'VAN', { scratches: [man], lines: open })).not.toThrow();
  });

  it('a goalie in a skater slot, a man not on the club, a bad shape', () => {
    const st = fresh();
    const c = coachLines(van(st));
    const g = van(st).players.find((p) => p.position === 'G')!;
    const f = c.forwards.map((l) => [...l] as [string, string, string]);
    f[0]![0] = g.id;
    expect(() => setClub(st, 'VAN', { lines: { forwards: f, defence: c.defence, goalie: '' } })).toThrow(new RegExp(`${g.name} \\(G\\) is a goalie and cannot play forward line 1 LW`));
    f[0]![0] = 'nobody';
    expect(() => setClub(st, 'VAN', { lines: { forwards: f, defence: c.defence, goalie: '' } })).toThrow(/forward line 1 LW: no player nobody on the Vancouver Canucks/);
    expect(() => setClub(st, 'VAN', { lines: { forwards: [['a', 'b']] as never, defence: [], goalie: '' } })).toThrow(/forward line 1 must have 3 slots/);
  });

  it('a man in two slots of one unit; the same man in two units is allowed', () => {
    const st = fresh();
    const club = van(st);
    const sk = club.players.filter((p) => p.position !== 'G').map((p) => p.id);
    const units = { powerPlay: [[sk[0]!, sk[1]!, sk[2]!, sk[3]!, sk[0]!], sk.slice(0, 5)], penaltyKill: [], overtime: [] };
    expect(() => setClub(st, 'VAN', { units })).toThrow(new RegExp(`${nameOf(club, sk[0]!)} \\(\\w+\\) is in two slots of power-play unit 1`));
    units.powerPlay[0] = sk.slice(0, 5);
    expect(() => setClub(st, 'VAN', { units })).not.toThrow();
  });

  it('a starting goalie who is not a goalie, or is scratched', () => {
    const st = fresh();
    const club = van(st);
    const g = club.players.find((p) => p.position === 'G')!;
    const s = club.players.find((p) => p.position !== 'G')!;
    expect(() => setClub(st, 'VAN', { goalie: s.id })).toThrow(new RegExp(`${s.name} \\(\\w+\\) is not a goalie`));
    expect(() => setClub(st, 'VAN', { goalie: g.id, scratches: [g.id] })).toThrow(new RegExp(`${g.name} \\(G\\) is scratched`));
    expect(setClub(st, 'VAN', { goalie: g.id }).clubs.find((c) => c.id === 'VAN')!.goalie).toBe(g.id);
  });

  it('tactics outside the engine\'s choices', () => {
    const st = fresh();
    expect(() => setClub(st, 'VAN', { tactics: { forecheck: 'wild' as never, shiftSeconds: { forwards: 45, defence: 55 } } })).toThrow(/forecheck must be passive, balanced or aggressive/);
    expect(() => setClub(st, 'VAN', { tactics: { forecheck: 'aggressive', shiftSeconds: { forwards: 45, defence: 55 }, defence: 'pressure' } })).not.toThrow();
  });
});

describe('the coach fills what the owner leaves to him', () => {
  it('an empty slot is filled without a note', () => {
    const club = van(fresh());
    const c = coachLines(club);
    const f = c.forwards.map((l) => [...l] as [string, string, string]);
    f[1]![1] = '';
    const plan = coachPlan({ ...club, lines: { forwards: f, defence: c.defence, goalie: '' } }, ctx);
    expect(plan.notes).toEqual([]);
    expect(plan.team.lines.forwards[1]![1]).not.toBe('');
    const ids = [...plan.team.lines.forwards.flat(), ...plan.team.lines.defence.flat()];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a group left empty is built the coach\'s way around the owner\'s other group', () => {
    const club = van(fresh());
    const c = coachLines(club);
    // The owner sets the pairs (reordered); the forwards are left to the coach: the coach's own forwards.
    const pairs = [c.defence[2]!, c.defence[0]!, c.defence[1]!];
    const plan = coachPlan({ ...club, lines: { forwards: [], defence: pairs, goalie: '' } }, ctx);
    expect(plan.notes).toEqual([]);
    expect(plan.team.lines.forwards).toEqual(c.forwards);
    expect(plan.team.lines.defence).toEqual(pairs);
    // And the other way round.
    const lines = [c.forwards[3]!, c.forwards[1]!, c.forwards[2]!, c.forwards[0]!];
    const plan2 = coachPlan({ ...club, lines: { forwards: lines, defence: [], goalie: '' } }, ctx);
    expect(plan2.notes).toEqual([]);
    expect(plan2.team.lines.defence).toEqual(c.defence);
    expect(plan2.team.lines.forwards).toEqual(lines);
  });

  it('units with an empty slot or an empty kind carry no notes', () => {
    const club = van(fresh());
    const sk = coachLines(club).forwards.flat();
    const plan = coachPlan({ ...club, units: { powerPlay: [[sk[0]!, sk[1]!, '', sk[3]!, sk[4]!], sk.slice(5, 10)], penaltyKill: [], overtime: [] } }, ctx);
    expect(plan.notes).toEqual([]);
  });
});

describe('line-up notes use names and plain words', () => {
  const extra = (club: ClubState) => {
    const dressed = new Set(coachLines(club).forwards.flat().concat(coachLines(club).defence.flat()));
    return club.players.find((p) => p.position !== 'G' && !dressed.has(p.id))!;
  };
  it('a man in a unit who is not dressed', () => {
    const club = van(fresh());
    const sk = coachLines(club).forwards.flat();
    const out = extra(club);
    const plan = coachPlan({ ...club, units: { powerPlay: [sk.slice(0, 5), [out.id, ...sk.slice(1, 5)]], penaltyKill: [], overtime: [] } }, ctx);
    expect(plan.notes).toEqual([`Power play 2: ${out.name} is not dressed; the coach filled his place`]);
  });
  it('the news line carries no raw id or code key', () => {
    const st0 = fresh();
    const club = van(st0);
    const sk = coachLines(club).forwards.flat();
    const out = extra(club);
    const st = setClub(st0, 'VAN', { units: { powerPlay: [[out.id, ...sk.slice(1, 5)], sk.slice(5, 10)], penaltyKill: [], overtime: [] } });
    const after = simUntil(st, fakeSim(), 'nextUserGame');
    const item = after.news.find((n) => n.kind === 'lineup');
    expect(item?.text).toBe(`Lines: Power play 1: ${out.name} is not dressed; the coach filled his place`);
    expect(item!.text).not.toMatch(/\d{5,}|powerPlay/);
  });
});

describe('seedPlayoffs', () => {
  it('is exported: the first round if the season ended now, any time in the regular season', () => {
    const st = simUntil(fresh(), fakeSim(), 'week');
    const p = seedPlayoffs(st);
    expect(p.series.length).toBe(8);
    expect(new Set(p.series.flatMap((s) => [s.high, s.low])).size).toBe(16);
  });
});
