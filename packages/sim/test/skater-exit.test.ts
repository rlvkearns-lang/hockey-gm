import { expect, it } from 'vitest';
import { buildLineup, simulateQuick, type ContactPlay, type SimSetup } from '../src';
import { trace, type TraceStretch } from '../src/trace';
import { averageTeam } from './helpers';

const home = averageTeam(1, 'Home', 'HOM'), away = averageTeam(2, 'Away', 'AWY');
const setup = { home, away, kind: 'regular', trackUnits: 'away' } as const;

function run(seed: number, request: (p: ContactPlay, stretch: number) => boolean) {
  const pending = new Set<string>();
  const exits: { id: string; period: number; elapsed: number }[] = [];
  const stretches: TraceStretch[] = [];
  trace.hook = s => { stretches.push(s); };
  try {
    const result = simulateQuick({
      ...setup, seed,
      onContact: p => { if (request(p, stretches.length)) pending.add(p.id); },
      withdrawals: { pending, onExit: (id, period, elapsed) => exits.push({ id, period, elapsed }) },
    });
    return { result, stretches, exits, pending };
  } finally { trace.hook = null; }
}

it.each(['regular', 'playoff'] as const)('keeps clean %s games identical, ignoring goalies and unknown ids', kind => {
  const game: SimSetup = { ...setup, kind, seed: 19 };
  const pending = new Set<string>(['unknown']);
  const result = simulateQuick({
    ...game, onContact: p => { if (p.kind === 'save') pending.add(p.id); },
    withdrawals: { pending, onExit: () => { throw new Error('no skater was withdrawn'); } },
  });
  expect(result).toEqual(simulateQuick(game));
});

it('finishes the stretch before replacing a blocker and a checked skater, including on special teams', () => {
  // The block, save and hit arrive out of clock order on this shift.
  const { result, stretches, exits, pending } = run(1, (_, n) => n === 0);
  const [first, ...later] = stretches;
  expect(exits).toEqual([
    { id: 'AWY-15', period: 1, elapsed: first!.played },
    { id: 'AWY-10', period: 1, elapsed: first!.played },
  ]);
  expect(pending.size).toBe(0);
  expect(later.some(s => s.awayStrength === 'powerPlay')).toBe(true);
  expect(later.some(s => s.awayStrength === 'shortHanded')).toBe(true);
  for (const { id } of exits) {
    expect(first!.away).toContain(id);
    expect(later.flatMap(s => s.away)).not.toContain(id);
    expect(result.skaters.find(p => p.id === id)?.toi).toBe(first!.played);
    expect(result.units!.filter(u => u.ids.includes(id)).map(u => u.seconds)).toEqual([first!.played]);
  }
  expect(result.skaters.find(p => p.id === 'AWY-15')?.blocks).toBe(1);
});

it('keeps the penalty clock running and the withdrawn skater out after his minor expires', () => {
  const { stretches, exits } = run(7, p => p.period === 2 && p.id === 'HOM-1' && p.elapsed > 700);
  const i = stretches.findIndex(s => s.period === 2 && s.penalties.some(p => p.player === 'HOM-1' && p.kind === 'minor'));
  expect(i).toBeGreaterThan(0);
  const call = stretches[i]!, next = stretches[i + 1]!;
  expect(exits).toEqual([{ id: 'HOM-1', period: 2, elapsed: call.start + call.played }]);
  expect(next.homeStrength).toBe('shortHanded');
  const even = stretches.slice(i + 1).find(s => s.homeStrength === 'even')!;
  expect(even.start - next.start).toBeCloseTo(120);
  expect(even.home).toHaveLength(5);
  expect(stretches.slice(i + 1).flatMap(s => s.home)).not.toContain('HOM-1');
});

it('uses available skaters for a bench minor and an extra attacker', () => {
  const bench = run(2, (_, n) => n === 0);
  const call = bench.stretches.find(s => s.penalties.some(p => p.kind === 'bench' && p.side === 'away'))!;
  const server = call.penalties.find(p => p.kind === 'bench')!.servedBy;
  expect(call.away).toContain(server);
  expect(bench.exits.map(x => x.id)).toEqual(['AWY-15']);
  expect(server).not.toBe('AWY-15');

  const pull = run(10, (_, n) => n === 0);
  expect(pull.exits.map(x => x.id)).toContain('HOM-4');
  const extra = pull.stretches.filter(s => s.homePulled && s.home.length === 6);
  expect(extra.length).toBeGreaterThan(0);
  expect(extra.flatMap(s => s.home)).not.toContain('HOM-4');
});

it('replaces a regulation blocker on the opening overtime trio', () => {
  const { exits, stretches } = run(11, p => p.period === 3 && p.elapsed > 1161 && p.kind === 'block');
  expect(exits).toEqual([{ id: 'HOM-17', period: 4, elapsed: 0 }]);
  const ot = stretches.filter(s => s.period === 4);
  expect(ot[0]!.home).toHaveLength(3);
  expect(ot.flatMap(s => s.home)).not.toContain('HOM-17');
});

it('replaces the first shooter after contact on the last overtime shift', () => {
  const before = simulateQuick({ ...setup, seed: 19 });
  const { exits, result } = run(19, p => p.period === 4 && p.elapsed > 280);
  expect(before.shootout.find(s => s.side === 'home')?.shooter).toBe('HOM-11');
  expect(exits).toEqual([{ id: 'HOM-11', period: 4, elapsed: 300 }]);
  expect(result.decidedIn).toBe('shootout');
  expect(result.shootout.map(s => s.shooter)).not.toContain('HOM-11');
  expect(result.goals).toEqual(before.goals);
});

it.each([1, 11])('records no exit when the game ends on the contact stretch (seed %i)', seed => {
  const before = run(seed, () => false);
  const { exits, pending, result } = run(seed, (p, n) => p.kind !== 'save' && n === before.stretches.length - 1);
  expect(pending.size).toBeGreaterThan(0);
  expect(exits).toEqual([]);
  expect(result).toEqual(before.result);
});

it('can finish with the remaining three skaters boxed without inventing a unit or returning an injured shooter', () => {
  const ids = buildLineup(home).skaters.map(p => p.id);
  const pending = new Set<string>(), exited = new Set<string>();
  const stretches: TraceStretch[] = [];
  // Stress the roster floor by requesting the whole team after the first shift.
  trace.hook = s => {
    stretches.push(s);
    if (stretches.length === 1) for (const id of ids) pending.add(id);
  };
  try {
    const result = simulateQuick({ ...setup, seed: 72, trackUnits: 'home', withdrawals: { pending, onExit: id => exited.add(id) } });
    const left = ids.filter(id => !exited.has(id));
    expect(left).toHaveLength(3);
    expect(stretches.slice(1).flatMap(s => s.home).every(id => left.includes(id))).toBe(true);
    expect(stretches.at(-1)!.home).toEqual([]);
    expect(result.units!.map(u => u.seconds)).toEqual([stretches[0]!.played, stretches[0]!.played]);
    expect(result.decidedIn).toBe('shootout');
    const shooters = result.shootout.filter(s => s.side === 'home').map(s => s.shooter);
    expect(new Set(shooters)).toEqual(new Set(left));
  } finally { trace.hook = null; }
});
