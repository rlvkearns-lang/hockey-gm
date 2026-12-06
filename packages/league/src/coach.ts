/**
 * The coach: who dresses, the lines, the starter. Without the owner's lines it deploys as the ratings were calibrated
 * (packages/data season.ts `simTeam`, reproduced here so the league does not depend on the data package's build code;
 * test/coach.test.ts checks the two agree for every real club): the twelve forwards, six defencemen and two goalies with
 * the best overall (real ice time, then the NHL id, break ties); forwards in threes by the sim's even-strength value
 * (offence and defence, packages/sim roles.ts; the centre slot to a centre of the three, the wings on their side where
 * they can), defencemen in pairs by it (a right shot on the right). A club short in one group dresses the best of the other out of position rather than leaving a slot empty, and
 * a club short of men plays fewer lines or pairs (the most men, then the fewest out of position, as the sim's
 * buildLineup sizes them).
 *
 * The owner's lines are kept slot by slot where they name a man who can play; a slot naming a scratched, missing or
 * already-used man (or a goalie) is filled by the coach with the best unused man of the slot's position, then of its
 * group, then anyone, and noted. The owner's goalie starts every game he can play.
 *
 * The starter: the best goalie by overall; the backup (second best) on the second day of a back-to-back and one start in
 * backupEvery(the gap between their overalls) otherwise (TUNING.backupRotation; drawn from the game's seed). Special-teams units: the owner's when set (the sim replaces a
 * man who is not dressed); otherwise left to the sim's coach (`units` absent), which is exactly `coachUnits` (ruling S1).
 */
import { coachUnits, evenValue, type SimTeam } from '@hockey/sim';
import { TUNING } from './tuning';
import type { ClubState, LeaguePlayer } from './types';
import { mix32 } from './util';

export type CoachContext = { backToBack: boolean; gameSeed: number };

/** The groups a slot can be locked in. */
export type LockGroup = 'forwards' | 'defence' | 'powerPlay' | 'penaltyKill' | 'overtime';
/** The key of a locked slot in `ClubState.locks`: group, unit and slot, each counted from 0 ("forwards:1:2" is line 2's right wing). */
export const lockKey = (group: LockGroup, unit: number, slot: number): string => `${group}:${unit}:${slot}`;
const FSL = ['LW', 'C', 'RW'] as const, DSL = ['LD', 'RD'] as const;
const KIND_WORDS: Record<string, string> = { powerPlay: 'power play', penaltyKill: 'penalty kill', overtime: 'overtime' };
/** A locked slot in plain words ("forward line 2 C", "power play 1 slot 3"); the key itself for one that is none. */
export function slotWords(key: string): string {
  const [g, u, k] = key.split(':'), i = Number(u), j = Number(k);
  if (g === 'forwards') return `forward line ${i + 1} ${FSL[j] ?? `slot ${j + 1}`}`;
  if (g === 'defence') return `defence pair ${i + 1} ${DSL[j] ?? `slot ${j + 1}`}`;
  return `${KIND_WORDS[g ?? ''] ?? 'unit'} ${i + 1} slot ${j + 1}`;
}

const isForward = (p: { position: string }) => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const isDefence = (p: { position: string }) => p.position === 'LD' || p.position === 'RD';
const isGoalie = (p: { position: string }) => p.position === 'G';
const toi = (p: LeaguePlayer) => p.real?.toi ?? 0;
const byOverall = (a: LeaguePlayer, b: LeaguePlayer) => b.overall - a.overall || toi(b) - toi(a) || a.nhlId - b.nhlId;
/** Line order: the sim's even-strength value (offence and defence, packages/sim roles.ts), then as byOverall. */
const byEven = (a: LeaguePlayer, b: LeaguePlayer) => evenValue(b) - evenValue(a) || byOverall(a, b);

/** One start in this many goes to the backup when his overall is `gap` below the starter's (TUNING.backupRotation). */
export function backupEvery(gap: number): number {
  for (const r of TUNING.backupRotation) if (gap <= r.gap + 1e-9) return r.every; // overalls hold one decimal: 0.7 * 5 may come out a hair over
  return TUNING.backupEvery;
}

/** Whether the coach's rotation gives the backup this start: a back-to-back, or one in backupEvery(gap) drawn from the seed (no gap given: the widest rotation). */
export function startsBackup(ctx: CoachContext, gap = Infinity): boolean {
  return ctx.backToBack || mix32(ctx.gameSeed ^ 0x2545f491) % backupEvery(gap) === 0;
}

/** A forward trio as [LW, C, RW] (data season.ts `trio`). */
function trio(three: LeaguePlayer[]): [string, string, string] {
  const rest = [...three];
  const ci = rest.findIndex((p) => p.position === 'C');
  const centre = rest.splice(ci >= 0 ? ci : 0, 1)[0]!;
  const li = Math.max(0, rest.findIndex((p) => p.position === 'LW') >= 0 ? rest.findIndex((p) => p.position === 'LW') : rest.findIndex((p) => p.position !== 'RW'));
  const left = rest[li]!, right = rest[1 - li]!;
  return [left.id, centre.id, right.id];
}

/** A pair as [LD, RD] (data season.ts `lines`). */
function pair(a: LeaguePlayer, b: LeaguePlayer): [string, string] {
  return a.position === 'RD' && b.position !== 'RD' ? [b.id, a.id] : [a.id, b.id];
}

/** How many lines and pairs `n` skaters (`f` forwards, `d` defencemen) fill: the most men, then the fewest out of position. */
function shape(n: number, f: number, d: number): { lines: number; pairs: number } {
  let best = { lines: 1, pairs: 1 }, bestUsed = -1, bestMisfit = Infinity;
  for (let l = TUNING.lines; l >= 1; l--) {
    for (let p = TUNING.pairs; p >= 1; p--) {
      const used = l * 3 + p * 2;
      if (used > n) continue;
      const misfit = Math.max(0, l * 3 - f) + Math.max(0, p * 2 - d);
      if (used > bestUsed || (used === bestUsed && misfit < bestMisfit)) { best = { lines: l, pairs: p }; bestUsed = used; bestMisfit = misfit; }
    }
  }
  return best;
}

/** The coach's own lines from the available skaters. */
function coachLines(skaters: LeaguePlayer[]): { forwards: [string, string, string][]; defence: [string, string][] } {
  const F = skaters.filter(isForward).sort(byOverall), D = skaters.filter(isDefence).sort(byOverall);
  const others = skaters.filter((p) => !isForward(p) && !isDefence(p)).sort(byOverall);
  const size = shape(skaters.length, F.length, D.length);
  const nf = size.lines * 3, nd = size.pairs * 2;
  const fwd = F.slice(0, nf), def = D.slice(0, nd);
  // Short in one group: the best of the rest (the other group's spares, then anyone) out of position.
  const spare = [...F.slice(nf), ...D.slice(nd), ...others].sort(byOverall);
  while (fwd.length < nf && spare.length > 0) fwd.push(spare.shift()!);
  while (def.length < nd && spare.length > 0) def.push(spare.shift()!);
  const f = [...fwd].sort((a, b) => (isForward(b) ? 1 : 0) - (isForward(a) ? 1 : 0) || byEven(a, b));
  const d = [...def].sort((a, b) => (isDefence(b) ? 1 : 0) - (isDefence(a) ? 1 : 0) || byEven(a, b));
  const forwards: [string, string, string][] = [];
  for (let i = 0; i + 3 <= f.length; i += 3) forwards.push(trio(f.slice(i, i + 3)));
  const defence: [string, string][] = [];
  for (let i = 0; i + 2 <= d.length; i += 2) defence.push(pair(d[i]!, d[i + 1]!));
  return { forwards, defence };
}

/** A group the owner left to the coach: no lines given, or every slot left empty (''). */
const leftToCoach = (units: string[][]) => units.length === 0 || units.every((u) => u.every((id) => id === ''));

/** The owner's lines, slot by slot, with the coach filling what cannot stand. */
function ownerLines(own: NonNullable<ClubState['lines']>, skaters: LeaguePlayer[], roster: Map<string, LeaguePlayer>, scratched: Set<string>, notes: string[], locks: Record<string, string>): { forwards: [string, string, string][]; defence: [string, string][] } | null {
  const pool = new Map(skaters.map((p) => [p.id, p]));
  const used = new Set<string>();
  const size = shape(skaters.length, skaters.filter(isForward).length, skaters.filter(isDefence).length);
  const keep = (id: string | undefined, what: string, locked = false): LeaguePlayer | null => {
    // '' is a slot the owner left to the coach: filled below, no note.
    if (id === undefined || id === '') return null;
    const p = roster.get(id);
    const why = p === undefined ? (locked ? 'is no longer on the club' : 'is not on the roster') : scratched.has(id) ? 'is scratched' : isGoalie(p) ? 'is a goalie' : !pool.has(id) ? 'cannot play' : used.has(id) ? (locked ? 'is locked into another slot too' : 'is already in the line-up') : null;
    if (why !== null) { notes.push(`${what}: ${p === undefined ? 'a locked player' : p.name} ${why}; the coach filled the slot`); return null; }
    used.add(id);
    return p!;
  };
  const FS = ['LW', 'C', 'RW'] as const, DS = ['LD', 'RD'] as const;
  const coachF = leftToCoach(own.forwards), coachD = leftToCoach(own.defence);
  const fwd: (LeaguePlayer | null)[][] = [], def: (LeaguePlayer | null)[][] = [];
  for (let i = 0; i < size.lines; i++) {
    const given = coachF ? undefined : own.forwards[i];
    if (given === undefined && !coachF) notes.push(`forward line ${i + 1}: none given; the coach built it`);
    fwd.push(FS.map((pos, k) => coachF ? keep(locks[lockKey('forwards', i, k)], slotWords(lockKey('forwards', i, k)), true) : keep(given?.[k], `forward line ${i + 1} ${pos}`)));
  }
  for (let i = 0; i < size.pairs; i++) {
    const given = coachD ? undefined : own.defence[i];
    if (given === undefined && !coachD) notes.push(`defence pair ${i + 1}: none given; the coach built it`);
    def.push(DS.map((pos, k) => coachD ? keep(locks[lockKey('defence', i, k)], slotWords(lockKey('defence', i, k)), true) : keep(given?.[k], `defence pair ${i + 1} ${pos}`)));
  }
  const sorted = [...skaters].sort(byOverall);
  // A group the owner left to the coach is built the coach's way (coachLines) from the men the owner's group left.
  if (coachF || coachD) {
    const free = sorted.filter((p) => !used.has(p.id));
    const build = (units: (LeaguePlayer | null)[][], names: readonly string[], ofGroup: (p: LeaguePlayer) => boolean, make: (men: LeaguePlayer[]) => string[]) => {
      const k = names.length;
      // Slots the coach fills: all of a unit with no lock, the open ones of a unit with some.
      const n = units.reduce((c, u) => c + u.filter((p) => p === null).length, 0);
      const mine = free.filter((p) => ofGroup(p) && !used.has(p.id)).slice(0, n);
      for (const p of free) { if (mine.length >= n) break; if (!used.has(p.id) && !mine.includes(p)) mine.push(p); }
      const men = [...mine].sort((a, b) => (ofGroup(b) ? 1 : 0) - (ofGroup(a) ? 1 : 0) || byEven(a, b));
      for (const p of men) used.add(p.id);
      units.forEach((unit, i) => {
        const open = unit.filter((p) => p === null).length;
        if (open === 0) return;
        const take = men.splice(0, open);
        if (take.length < open) return; // too few men: the fill below finishes it
        if (open === k) { units[i] = make(take).map((id) => pool.get(id)!); return; }
        // A unit with locks: the open slots take the next men, each slot the man of its own position first.
        const left = [...take];
        const slotOf = unit.map((p, j) => (p === null ? j : -1)).filter((j) => j >= 0);
        for (const exact of [true, false]) for (const j of slotOf) {
          if (unit[j] !== null) continue;
          const m = left.findIndex((p) => !exact || p.position === names[j]);
          if (m >= 0) unit[j] = left.splice(m, 1)[0]!;
        }
      });
    };
    if (coachF) build(fwd, FS, isForward, trio);
    if (coachD) build(def, DS, isDefence, (m) => pair(m[0]!, m[1]!));
  }
  const fill = (units: (LeaguePlayer | null)[][], slots: readonly string[], ok: (p: LeaguePlayer, pos: string) => boolean) => {
    for (const unit of units) for (let k = 0; k < unit.length; k++) {
      if (unit[k] !== null) continue;
      const pick = sorted.find((p) => !used.has(p.id) && ok(p, slots[k]!));
      if (pick !== undefined) { used.add(pick.id); unit[k] = pick; }
    }
  };
  fill(fwd, FS, (p, pos) => p.position === pos);
  fill(def, DS, (p, pos) => p.position === pos);
  fill(fwd, FS, isForward);
  fill(def, DS, isDefence);
  fill(fwd, FS, () => true);
  fill(def, DS, () => true);
  if ([...fwd, ...def].some((u) => u.some((p) => p === null))) return null;
  return {
    forwards: fwd.map((u) => u.map((p) => p!.id) as [string, string, string]),
    defence: def.map((u) => u.map((p) => p!.id) as [string, string]),
  };
}

/** The club's SimTeam for one game and what the coach changed from the owner's choices. */
export function coachPlan(club: ClubState, ctx: CoachContext): { team: SimTeam; notes: string[] } {
  const notes: string[] = [];
  const roster = new Map(club.players.map((p) => [p.id, p]));
  const scratched = new Set(club.scratches);
  let avail = club.players.filter((p) => !scratched.has(p.id));
  // Never fewer than five skaters: the coach dresses the best of the scratched (the owner is told).
  const skaterCount = () => avail.filter((p) => !isGoalie(p)).length;
  if (skaterCount() < 5) {
    for (const p of club.players.filter((q) => scratched.has(q.id) && !isGoalie(q)).sort(byOverall)) {
      if (skaterCount() >= 5) break;
      scratched.delete(p.id);
      avail = [...avail, p];
      notes.push(`${p.name} is scratched but the club has fewer than five skaters; the coach dressed him`);
    }
  }

  const skatersAll = avail.filter((p) => !isGoalie(p));
  // Dress the best by overall within each group, up to the dressed numbers, then fill from the rest.
  const D = TUNING.dress;
  const F = skatersAll.filter(isForward).sort(byOverall), Dd = skatersAll.filter(isDefence).sort(byOverall);
  let dressedSk: LeaguePlayer[] = [];
  let lines: { forwards: [string, string, string][]; defence: [string, string][] } | null = null;
  // Lines with both groups left to the coach are the coach's lines.
  const locks = club.locks ?? {};
  const inCoachGroup = (key: string) => (key.startsWith('forwards:') || key.startsWith('defence:')) && (club.lines === null || leftToCoach(club.lines[key.startsWith('forwards:') ? 'forwards' : 'defence']));
  const lineLocks = Object.keys(locks).some(inCoachGroup);
  if ((club.lines !== null && !(leftToCoach(club.lines.forwards) && leftToCoach(club.lines.defence))) || lineLocks) {
    lines = ownerLines(club.lines ?? { forwards: [], defence: [], goalie: '' }, skatersAll, roster, scratched, notes, locks);
    if (lines === null) notes.push('The lines could not be filled; the coach built them');
  }
  if (lines === null) {
    const fwd = F.slice(0, D.forwards), def = Dd.slice(0, D.defence);
    // With no goalie a skater stands in net (the sim takes the weakest dressed): dress one more.
    const want = D.forwards + D.defence + (avail.some(isGoalie) ? 0 : 1);
    const rest = [...F.slice(D.forwards), ...Dd.slice(D.defence), ...skatersAll.filter((p) => !isForward(p) && !isDefence(p))].sort(byOverall);
    dressedSk = [...fwd, ...def];
    while (dressedSk.length < want && rest.length > 0) dressedSk.push(rest.shift()!);
    lines = coachLines(dressedSk);
  }
  const onLines = new Set([...lines.forwards.flat(), ...lines.defence.flat(), ...dressedSk.map((p) => p.id)]);

  const goalies = avail.filter(isGoalie).sort(byOverall);
  let starter: LeaguePlayer | undefined;
  if (club.goalie !== null) {
    starter = goalies.find((g) => g.id === club.goalie);
    if (starter === undefined) notes.push(`Goalie: ${roster.get(club.goalie)?.name ?? 'the chosen goalie'} ${roster.has(club.goalie) ? (scratched.has(club.goalie) ? 'is scratched' : 'cannot play') : 'is not on the roster'}; the coach chose the starter`);
  }
  if (starter === undefined) starter = goalies.length > 1 && startsBackup(ctx, goalies[0]!.overall - goalies[1]!.overall) ? goalies[1] : goalies[0];
  const dressedG = starter === undefined ? [] : [starter, ...goalies.filter((g) => g !== starter)].slice(0, D.goalies);
  const on = new Set([...onLines, ...dressedG.map((g) => g.id)]);

  const team: SimTeam = {
    id: club.id.toLowerCase(), name: club.name, abbr: club.id, players: club.players,
    lines: { forwards: lines.forwards, defence: lines.defence, goalie: starter?.id ?? '' },
    tactics: club.tactics ?? { forecheck: TUNING.tactics.forecheck, shiftSeconds: { ...TUNING.tactics.shiftSeconds } },
    scratches: club.players.filter((p) => !on.has(p.id)).map((p) => p.id),
  };
  if (starter === undefined) notes.push('goalie: no goalie can play; a skater stands in net');
  if (club.units !== null && club.units !== undefined) {
    team.units = club.units;
    const KIND: Record<string, string> = { powerPlay: 'Power play', penaltyKill: 'Penalty kill', overtime: 'Overtime' };
    for (const [kind, units] of Object.entries(club.units)) units.forEach((u, i) => {
      for (const id of u) if (id !== '' && !onLines.has(id)) notes.push(`${KIND[kind] ?? kind} ${i + 1}: ${roster.get(id)?.name ?? 'A player'} is not dressed; the coach filled his place`);
    });
  }
  applyUnitLocks(club, team, locks, onLines, roster, scratched, notes);
  return { team, notes };
}

/** Special-teams locks: the coach's units (or the sim's, where the owner gave none) with each locked man in his slot and the rest filled around him. */
function applyUnitLocks(club: ClubState, team: SimTeam, locks: Record<string, string>, onLines: Set<string>, roster: Map<string, LeaguePlayer>, scratched: Set<string>, notes: string[]): void {
  const kinds = ['powerPlay', 'penaltyKill', 'overtime'] as const;
  const mine = kinds.filter((kind) => (club.units?.[kind]?.length ?? 0) === 0 && Object.keys(locks).some((key) => key.startsWith(`${kind}:`)));
  if (mine.length === 0) return;
  const base = coachUnits({ ...team, units: undefined });
  const dressed = [...onLines].map((id) => roster.get(id)!).filter((p) => p !== undefined && !isGoalie(p)).sort(byOverall).map((p) => p.id);
  const out = { powerPlay: [...(club.units?.powerPlay ?? [])], penaltyKill: [...(club.units?.penaltyKill ?? [])], overtime: [...(club.units?.overtime ?? [])] };
  let any = false;
  for (const kind of mine) {
    out[kind] = base[kind].map((unit, i) => {
      const seen = new Set<string>();
      const at = unit.map((_, k): string | null => {
        const key = lockKey(kind, i, k), id = locks[key];
        if (id === undefined) return null;
        const p = roster.get(id);
        const why = p === undefined ? 'is no longer on the club' : scratched.has(id) ? 'is scratched' : isGoalie(p) ? 'is a goalie' : !onLines.has(id) ? 'is not dressed' : seen.has(id) ? 'is locked into another slot of the unit too' : null;
        if (why !== null) { notes.push(`${slotWords(key)}: ${p?.name ?? 'a locked player'} ${why}; the coach filled the slot`); return null; }
        seen.add(id);
        any = true;
        return id;
      });
      if (!at.some((x) => x !== null)) return [...unit];
      const taken = new Set(seen);
      return at.map((id) => {
        if (id !== null) return id;
        const pick = [...unit, ...dressed].find((c) => !taken.has(c))!;
        taken.add(pick);
        return pick;
      });
    });
  }
  if (any) team.units = out;
}

/** The club's SimTeam for one game: a legal line-up from whoever is available. */
export function coachSetup(club: ClubState, ctx: CoachContext): SimTeam {
  return coachPlan(club, ctx).team;
}

/** The special-teams units the club would play with (the owner's, fixed; or the coach's), for the page to show. */
export function clubUnits(club: ClubState): NonNullable<SimTeam['units']> {
  return coachUnits(coachSetup(club, { backToBack: false, gameSeed: 0 }));
}
