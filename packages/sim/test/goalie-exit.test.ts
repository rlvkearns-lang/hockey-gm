import { expect, it } from 'vitest';
import { simulateQuick, type ContactPlay, type SimSetup } from '../src';
import { trace, type TraceStretch } from '../src/trace';
import { averageTeam } from './helpers';

const home = averageTeam(1, 'Home', 'HOM'), away = averageTeam(2, 'Away', 'AWY');
const setup = { home, away, kind: 'regular', trackUnits: 'home' } as const;

function run(seed: number, request: (save: ContactPlay) => boolean = () => true, kind: SimSetup['kind'] = 'regular') {
  const pending = new Set<string>();
  const changes: { id: string; replacement: string; period: number; elapsed: number }[] = [];
  const saves: ContactPlay[] = [], shifts: TraceStretch[] = [];
  trace.hook = s => { shifts.push(s); };
  try {
    const result = simulateQuick({
      ...setup, seed, kind,
      onContact: p => {
        if (p.kind !== 'save') return;
        saves.push(p);
        if (request(p)) pending.add(p.id);
      },
      relief: { pending, onChange: (id, replacement, period, elapsed) => {
        expect(pending.has(id)).toBe(true);
        changes.push({ id, replacement, period, elapsed });
      } },
    });
    return { result, shifts, changes, saves, pending };
  } finally { trace.hook = null; }
}

it('finishes the save shift and splits both goalies’ lines once, even when the backup also needs relief', () => {
  const { result, changes, saves, shifts } = run(1);
  expect(result).toEqual(run(1).result);
  expect(changes).toEqual([
    { id: 'AWY-19', replacement: 'AWY-20', period: 1, elapsed: shifts[1]!.start },
    { id: 'HOM-19', replacement: 'HOM-20', period: 1, elapsed: shifts[3]!.start },
  ]);
  expect(result.goalies.map(g => g.id)).toEqual(['HOM-19', 'AWY-19', 'HOM-20', 'AWY-20']);
  for (const side of ['home', 'away'] as const) {
    const [starter, backup] = result.goalies.filter(g => g.side === side);
    const at = changes.find(c => c.id === starter!.id)!.elapsed;
    expect(starter).toMatchObject({ decision: null, toi: at });
    expect(starter!.relief).toBeUndefined();
    expect(backup!.relief).toBe(true);
    const inNet = shifts.reduce((n, s) => n + ((side === 'home' ? s.homePulled : s.awayPulled) ? 0 : s.played), 0);
    expect(starter!.toi + backup!.toi).toBeCloseTo(inNet);
    for (const g of [starter!, backup!]) {
      expect(g.shotsAgainst).toBe(g.saves + g.goalsAgainst);
      expect(g.saves).toBeGreaterThan(0);
      expect(saves.filter(p => p.id === g.id)).toHaveLength(g.saves);
    }
    for (const p of saves.filter(p => p.side === side)) {
      expect(p.id).toBe(p.period === 1 && p.elapsed < at ? starter!.id : backup!.id);
    }
    const opp = result.team[side === 'home' ? 'away' : 'home'];
    expect(starter!.shotsAgainst + backup!.shotsAgainst + opp.enGoals).toBe(opp.shots);
    expect(starter!.goalsAgainst + backup!.goalsAgainst + opp.enGoals).toBe(opp.goals);
  }
});

it('leaves a scratch, an absent backup and an unrated goalie out of the game', () => {
  for (const team of [
    { ...home, scratches: ['HOM-20'] },
    { ...home, players: home.players.filter(p => p.id !== 'HOM-20') },
    { ...home, players: home.players.map(p => p.id === 'HOM-20' ? { ...p, goalie: null } : p) },
  ]) {
    const game = { ...setup, home: team, seed: 1 };
    const pending = new Set<string>();
    const result = simulateQuick({
      ...game,
      onContact: p => { if (p.kind === 'save' && p.side === 'home') pending.add(p.id); },
      relief: { pending, onChange: () => { throw new Error('no backup dressed'); } },
    });
    expect(result).toEqual(simulateQuick(game));
  }
});

it('leaves the win with the starter when the winner precedes his exit, with no individual shutout on a shared win', () => {
  const { result, changes } = run(10);
  expect(result.score).toEqual({ home: 0, away: 4 });
  const winner = result.goals[0]!;
  expect(winner.period).toBe(1);
  expect(winner.clock).toBeGreaterThan(changes[0]!.elapsed);
  expect(winner.clock).toBeLessThan(changes[1]!.elapsed);
  expect(result.goalies.map(g => g.decision)).toEqual([null, 'W', 'L', null]);
  expect(result.goalies.some(g => g.shutout)).toBe(false);
});

it('waits out the pull and keeps both empty-net goals off the goalie lines', () => {
  const { result, changes, shifts } = run(3, p => p.side === 'away' && p.period === 3 && p.elapsed > 1005);
  const pull = shifts.findIndex(s => s.awayPulled);
  expect(pull).toBeGreaterThan(0);
  const back = shifts.slice(pull).find(s => !s.awayPulled)!;
  expect(changes).toEqual([{ id: 'AWY-19', replacement: 'AWY-20', period: 3, elapsed: back.start }]);
  expect(result.team.home.enGoals).toBe(2);
  expect(result.goalies[1]).toMatchObject({ decision: 'L', goalsAgainst: 3 });
  expect(result.goalies[2]).toMatchObject({ decision: null, goalsAgainst: 0 });
  expect(result.goalies[2]!.toi).toBeCloseTo(1200 - back.start);
});

it.each([
  [2, 3, 1189], // regulation ends
  [39, 3, 1019], // goalie stays pulled
  [49, 4, 161], // sudden death
  [60, 4, 290], // only the shootout remains
])('does not give the backup an unplayed appearance (seed %i)', (seed, period, after) => {
  const { result, pending, changes } = run(seed, p => p.period === period && p.elapsed > after);
  expect(pending.size).toBeGreaterThan(0);
  expect(changes).toEqual([]);
  expect(result).toEqual(simulateQuick({ ...setup, seed }));
});

it.each([
  [2, 'regular', 'overtime', 'OTL'],
  [2, 'playoff', 'overtime', 'L'],
  [25, 'regular', 'shootout', 'OTL'],
] as const)('credits the active goalies in seed %i, %s %s', (seed, kind, decision, loss) => {
  const { result } = run(seed, undefined, kind);
  expect(result.decidedIn).toBe(decision);
  expect(result.goalies).toHaveLength(4);
  for (const g of result.goalies) expect(g.decision).toBe(!g.relief ? null : g.side === result.winner ? 'W' : loss);
});

it('charges a deciding penalty shot and a goalie minor to the active goalies', () => {
  const shot = run(62).result;
  expect(shot.goals.at(-1)).toMatchObject({ side: 'away', penaltyShot: true });
  expect(shot.goalies.find(g => g.id === 'HOM-20')).toMatchObject({ goalsAgainst: 2, decision: 'L' });
  const minor = run(15).result;
  expect(minor.penalties.find(p => p.player === 'HOM-20')?.minutes).toBe(2);
  expect(minor.goalies.find(g => g.id === 'HOM-20')?.pim).toBe(2);
});
