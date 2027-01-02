/**
 * View-models for one club and one player: the roster (any club), the user club's lines, units, goalie and tactics,
 * and a player's page. Run in the worker, like views.ts. Players are always keyed by id (two men on a club can share a
 * name); names come with positions wherever a list could be ambiguous.
 */
import { deepView } from './views-stats';
import { positionLabel } from './positions';
import { listSize, noGo, valueParts, pastDepth, dealOpen, peopleOf, coachRoster, recallsFor, injuryFor, medicalReport, filmReport, roleOffer, roleStatus, interviewFor, backupEvery, clubUnits, lockKey, coachPlan, goalieTotals, setClub, skaterTotals, standings, startsBackup, TUNING,
  type ClubPatch, type ClubState, type GoalieTotal, type CareersFile, type RecordsFile, type OffseasonPlayer, type LeaguePlayer, type LeagueState, type RealLine, type SkaterTotal,
} from '@hockey/league';
import { STYLES, styleLabel as engineStyleLabel, type Style } from '@hockey/engine';
import { overallWeights, GOALIE as goalieWeights } from '@hockey/data/src/overall';
import type { SimTeam } from '@hockey/sim';
import { decimal, monthDay, pct3, starsOf, untilYear } from './format';
import { careerRows } from './career-rows';
import { awardRows, realAwardRows } from './award-words';
import { gameLine, retiredOf, wholeRating } from './views';
import { poolMan } from './views-market';
import { attributePotentials, attributeWas, potentialOf, ratingsBefore, trendOf } from './views-growth';
import type { TacticChoice, TacticDef, TacticStat, GameLogRow, LineGroup, LineGroupKey, LineOption, LinesView, PlayerCard, PlayerView, RatingGroup, RosterRow, RosterStats, RosterView, TacticsView } from './protocol';

const FS = ['LW', 'C', 'RW'] as const, DS = ['LD', 'RD'] as const;
const UNITS: { key: Exclude<LineGroupKey, 'forwards' | 'defence'>; label: string; unit: string; count: number; size: number }[] = [
  { key: 'powerPlay', label: 'Power play', unit: 'PP', count: 2, size: 5 },
  { key: 'penaltyKill', label: 'Penalty kill', unit: 'PK', count: 2, size: 4 },
  { key: 'overtime', label: 'Overtime (3-on-3)', unit: 'OT', count: 3, size: 3 },
];

/**
 * A game context in which the coach's starter (not the backup) is in net, whatever the gap between the club's goalies
 * (every rotation of TUNING.backupRotation and the widest): the line-up the page shows.
 */
let showSeed = 0;
function shownCtx() {
  const gaps = [...TUNING.backupRotation.map((r) => r.gap), Infinity];
  const any = (s: number) => gaps.some((gap) => startsBackup({ backToBack: false, gameSeed: s }, gap));
  if (showSeed === 0) { let s = 1; while (any(s)) s++; showSeed = s; }
  return { backToBack: false, gameSeed: showSeed };
}

export function clubOf(st: LeagueState, id: string): ClubState {
  const c = st.clubs.find((x) => x.id === id);
  if (c === undefined) throw new Error(`no team ${id} in the league`);
  return c;
}

const leftToCoach = (units: string[][] | undefined | null) => units === undefined || units === null || units.length === 0 || units.every((u) => u.every((id) => id === ''));

/** Who plays where in the next game (as the page shows it), and who is not dressed. */
export function deployment(club: ClubState): { team: SimTeam; notes: string[]; slot: Map<string, string>; reserve: Set<string>; dressed: { skaters: number; goalies: number } } {
  const { team, notes } = coachPlan(club, shownCtx());
  const slot = new Map<string, string>();
  const pos = new Map(club.players.map((p) => [p.id, p.position]));
  const off = (id: string, forward: boolean) => (isDefencePos(pos.get(id) ?? '') === forward ? ' (out of position)' : '');
  team.lines.forwards.forEach((l, i) => l.forEach((id, k) => slot.set(id, `Line ${i + 1} ${FS[k]}${off(id, true)}`)));
  team.lines.defence.forEach((l, i) => l.forEach((id, k) => slot.set(id, `Pair ${i + 1} ${DS[k]}${off(id, false)}`)));
  const out = new Set(team.scratches ?? []);
  if (team.lines.goalie !== '') slot.set(team.lines.goalie, 'Starter');
  for (const p of club.players) if (p.position === 'G' && !out.has(p.id) && p.id !== team.lines.goalie) slot.set(p.id, 'Backup');
  const scratched = new Set(club.scratches);
  const reserve = new Set([...out].filter((id) => !scratched.has(id)));
  const on = club.players.filter((p) => !out.has(p.id));
  const dressed = { skaters: on.filter((p) => !isGoalie(p)).length, goalies: on.filter(isGoalie).length };
  return { team, notes, slot, reserve, dressed };
}

/** Raw player ids in a coach's note, as "Name (POS)". */
function named(club: ClubState, text: string): string {
  const by = new Map(club.players.map((p) => [p.id, p]));
  return text.replace(/\b\d{5,}\b/g, (id) => { const p = by.get(id); return p === undefined ? id : `${p.name} (${p.position})`; });
}

const isGoalie = (p: { position: string }) => p.position === 'G';
const isDefencePos = (pos: string) => pos === 'LD' || pos === 'RD';
const groupOrder = (pos: string) => ['C', 'LW', 'RW', 'LD', 'RD', 'G'].indexOf(pos);

// In summer the finished season's rows stay with the old team. Match today's roster by player ID.
function seasonBook(st: LeagueState, club: ClubState, playoffs: boolean) {
  const filter = st.offseason === null ? { club: club.id, playoffs } : { playoffs };
  return {
    sk: new Map(skaterTotals(st, filter).map((x) => [x.id, x])),
    gk: new Map(goalieTotals(st, filter).map((x) => [x.id, x])),
    sums: (playoffs ? st.stats.playoffs : st.stats.regular).skaters,
  };
}

export function rosterView(st: LeagueState, clubId?: string): RosterView {
  const club = clubOf(st, clubId ?? st.userClub);
  const mine = club.id === st.userClub;
  const reg = seasonBook(st, club, false), po = seasonBook(st, club, true);
  /** One season line for a man (zeros when the book has none of him). */
  const statsOf = (b: typeof reg, id: string): RosterStats => {
    const s = b.sk.get(id), g = b.gk.get(id);
    return {
      gp: s?.gp ?? g?.gp ?? 0, g: s?.g ?? 0, a: s?.a ?? 0, p: s?.p ?? 0, plusMinus: s?.plusMinus ?? 0, pim: s?.pim ?? 0, fights: s?.fights ?? 0, shots: s?.shots ?? 0, toiPerGame: s?.toiPerGame ?? 0,
      shootingPct: s?.shootingPct ?? 0, hits: s?.hits ?? 0, blocks: s?.blocks ?? 0, takeaways: s?.takeaways ?? 0, giveaways: s?.giveaways ?? 0,
      faceoffPct: s?.faceoffPct ?? 0, faceoffs: (s?.faceoffsWon ?? 0) + (s?.faceoffsLost ?? 0),
      ppg: s?.ppg ?? 0, ppp: s?.ppp ?? 0, shg: s?.shg ?? 0, gwg: s?.gwg ?? 0,
      toiPpPerGame: s !== undefined && s.gp > 0 ? (b.sums[id]?.toiPp ?? 0) / s.gp : 0, toiShPerGame: s !== undefined && s.gp > 0 ? (b.sums[id]?.toiSh ?? 0) / s.gp : 0,
      w: g?.w ?? 0, l: g?.l ?? 0, otl: g?.otl ?? 0, savePct: g?.savePct ?? 0, gaa: g?.gaa ?? 0, shutouts: g?.shutouts ?? 0,
      gs: g?.gs ?? 0, shotsAgainst: g?.sa ?? 0, saves: g?.saves ?? 0,
    };
  };
  const projected = coachRoster(st, club);
  const dep = deployment(projected);
  const scratched = new Set(projected.scratches);
  const recalls = recallsFor(st, club);
  const rows: RosterRow[] = club.players.concat(recalls).map((p): RosterRow => {
    const medical = medicalReport(st, p.id);
    const recall = recalls.includes(p);
    return {
      id: p.id, name: p.name, number: p.number, position: p.position, age: p.age, overall: wholeRating(p.overall), shoots: isGoalie(p) ? (p.catches ?? 'L') : p.shoots,
      style: p.style?.primary ?? null, secondary: p.style?.secondary ?? null, badges: p.badges ?? [],
      ...(medical ? { medical } : {}), ...(recall ? { recall: true } : {}),
      status: medical ? 'injured' : scratched.has(p.id) ? 'scratched' : dep.reserve.has(p.id) ? 'reserve' : 'dressed',
      slot: dep.slot.get(p.id) ?? null,
      ...statsOf(reg, p.id),
      playoffs: po.sk.has(p.id) || po.gk.has(p.id) ? statsOf(po, p.id) : null,
      cap: recall ? 0 : p.contract?.capHit ?? null, until: p.contract === null || p.contract === undefined ? null : untilYear(p.contract.through),
      yearsLeft: contractShape(p.contract)?.yearsLeft ?? null,
      potential: potentialOf(st, p.id), trend: trendOf(st, p.id),
    };
  }).sort((a, b) => groupOrder(a.position) - groupOrder(b.position) || b.overall - a.overall || a.name.localeCompare(b.name));
  const games = st.schedule.filter((s) => s.home === club.id || s.away === club.id);
  const played = games.filter((s) => st.results[s.id] !== undefined);
  return {
    club: club.id, mine,
    record: standings(st).find((r) => r.club === club.id)!,
    cap: club.cap, capLimit: st.capLimits.upper,
    rows, hasPlayoffs: rows.some((r) => r.playoffs !== null),
    lineup: club.lines === null ? 'coach' : 'owner',
    notes: mine ? dep.notes.map((n) => named(club, n)) : [],
    dressed: dep.dressed,
    recent: played.slice(-5).reverse().map((s) => gameLine(st, s)),
    next: games.filter((s) => st.results[s.id] === undefined).slice(0, 3).map((s) => gameLine(st, s)),
  };
}

/** A goalie's season line for the Lines page: "W-L-OTL · .917", or '' before he has played. */
export function goalieLine(g: { gp: number; w: number; l: number; otl: number; savePct: number } | undefined): string {
  return g === undefined || g.gp === 0 ? '' : `${g.w}-${g.l}-${g.otl} · ${g.savePct.toFixed(3).replace(/^0/, '')}`;
}

/**
 * A skater's type for a chip: the engine's label (the secondary's adjective then the primary: "Sniping Power Forward"; the
 * primary alone when pure). Offensive and Defensive Defenceman together (either order) read as the primary alone.
 */
export function styleLabel(style: { primary: string; secondary: string | null } | null | undefined): string | null {
  if (style === null || style === undefined) return null;
  const { primary, secondary } = style;
  if (secondary === null || !(secondary in STYLES)) return primary;
  if (new Set([primary, secondary]).size === 2 && [primary, secondary].every((x) => x === 'Offensive Defenceman' || x === 'Defensive Defenceman')) return primary;
  return engineStyleLabel(primary as Style, secondary as Style);
}

/** A contract as a chip and the hover card show it: years left is the contract's own remaining seasons (right in-season, in the off-season and after the next season starts); null when none is on file. */
export function contractShape(c: LeaguePlayer['contract']): LineOption['contract'] {
  return c === null || c === undefined ? null : { capHit: c.capHit, yearsLeft: Math.max(1, c.years.length), expiry: c.expiry };
}

// Use the actual five-on-five groups from played games, including temporary
// replacements. Older games with only individual ice time supply no evidence.
export function sharedIce(st: LeagueState): Pick<LinesView, 'together'> {
  type Shared = NonNullable<LinesView['together']>['regular'][number];
  const regular = new Map<string, Shared>(), playoffs = new Map<string, Shared>();
  for (const slot of st.schedule) {
    if (slot.home !== st.userClub && slot.away !== st.userClub) continue;
    const record = st.results[slot.id];
    if (!record || record.trimmed || !record.result.units) continue;
    const totals = slot.round === undefined ? regular : playoffs;
    for (const group of record.result.units) {
      const key = group.ids.join('|');
      const sum = totals.get(key);
      if (!sum) totals.set(key, { ...group });
      else {
        sum.seconds += group.seconds;
        sum.attemptsFor += group.attemptsFor;
        sum.attemptsAgainst += group.attemptsAgainst;
        sum.goalsFor += group.goalsFor;
        sum.goalsAgainst += group.goalsAgainst;
      }
    }
  }
  const established = (groups: Map<string, Shared>) =>
    [...groups.values()].filter(g => g.seconds >= 600).sort((a, b) => b.seconds - a.seconds);
  const together = { regular: established(regular), playoffs: established(playoffs) };
  return together.regular.length || together.playoffs.length ? { together } : {};
}

export function linesView(st: LeagueState, clubId: string = st.userClub): LinesView {
  const saved = clubOf(st, clubId);
  const club = coachRoster(st, saved);
  const recalls = new Set(recallsFor(st, saved).map(p => p.id));
  const injured = saved.players.flatMap(({ id, name }) => {
    const medical = medicalReport(st, id);
    return medical ? [{ id, name, medical }] : [];
  });
  const { sk, gk: gt } = seasonBook(st, club, false);
  const { sk: poSk, gk: poGt } = seasonBook(st, club, true);
  const scratched = new Set(club.scratches);
  const playoffLine = (id: string): LineOption['playoffs'] => {
    const s = poSk.get(id), g = poGt.get(id);
    if (g !== undefined && g.gp > 0) return { gp: g.gp, g: 0, a: 0, wins: g.w, gaa: decimal(g.gaa, 2), svPct: g.sa === 0 ? '' : pct3(g.savePct) };
    return s !== undefined && s.gp > 0 ? { gp: s.gp, g: s.g, a: s.a, wins: 0, svPct: '' } : null;
  };
  const option = (p: LeaguePlayer): LineOption => {
    const s = sk.get(p.id), g = gt.get(p.id), c = p.contract;
    return {
      ...(clubId === st.userClub && st.talk?.roles?.length ? { roleStatus: roleStatus(st, p.id) } : {}),
      ...(recalls.has(p.id) ? { recall: true } : {}),
      playoffs: playoffLine(p.id),
      ...(p.nhlId > 0 ? { nhlId: p.nhlId } : {}),
      id: p.id, name: p.name, position: positionLabel(p), shoots: isGoalie(p) ? (p.catches ?? 'L') : p.shoots, overall: wholeRating(p.overall), points: s?.p ?? 0, record: goalieLine(g), style: isGoalie(p) ? null : styleLabel(p.style), scratched: scratched.has(p.id), potential: potentialOf(st, p.id), trend: trendOf(st, p.id),
      age: p.age, gp: s?.gp ?? g?.gp ?? 0, g: s?.g ?? 0, a: s?.a ?? 0, wins: g?.w ?? 0, gaa: g?.gp ? decimal(g.gaa, 2) : '', svPct: g === undefined || g.sa === 0 ? '' : pct3(g.savePct),
      contract: contractShape(c),
    };
  };
  const order = (a: LeaguePlayer, b: LeaguePlayer) => groupOrder(a.position) - groupOrder(b.position) || b.overall - a.overall || a.name.localeCompare(b.name);
  const skaters = club.players.filter((p) => !isGoalie(p)).sort(order).map(option);
  const goalies = club.players.filter(isGoalie).sort(order).map(option);
  const dep = deployment(club);
  const play = dep.team.lines;
  const posOf = new Map(club.players.map((p) => [p.id, p.position]));
  const own = saved.lines;
  const coachF = own === null || leftToCoach(own.forwards), coachD = own === null || leftToCoach(own.defence);
  const groups: LineGroup[] = [
    {
      key: 'forwards', label: 'Forward lines', coach: coachF,
      units: Array.from({ length: TUNING.lines }, (_, i) => ({
        label: `Line ${i + 1}`,
        slots: FS.map((pos, k) => { const playing = play.forwards[i]?.[k] ?? ''; return { label: pos, own: coachF ? '' : own!.forwards[i]?.[k] ?? '', playing, off: isDefencePos(posOf.get(playing) ?? ''), lock: saved.locks?.[lockKey('forwards', i, k)] ?? '' }; }),
      })),
    },
    {
      key: 'defence', label: 'Defence pairs', coach: coachD,
      units: Array.from({ length: TUNING.pairs }, (_, i) => ({
        label: `Pair ${i + 1}`,
        slots: DS.map((pos, k) => { const playing = play.defence[i]?.[k] ?? ''; const p = posOf.get(playing) ?? 'LD'; return { label: pos, own: coachD ? '' : own!.defence[i]?.[k] ?? '', playing, off: !isDefencePos(p), lock: saved.locks?.[lockKey('defence', i, k)] ?? '' }; }),
      })),
    },
  ];
  const playingUnits = clubUnits(club);
  for (const u of UNITS) {
    const mineU = saved.units?.[u.key];
    const coach = leftToCoach(mineU);
    groups.push({
      key: u.key, label: u.label, coach,
      units: Array.from({ length: u.count }, (_, i) => ({
        label: `${u.unit}${i + 1}`,
        slots: Array.from({ length: u.size }, (_, k) => ({ label: String(k + 1), own: coach ? '' : mineU?.[i]?.[k] ?? '', playing: playingUnits[u.key][i]?.[k] ?? '', off: false, lock: saved.locks?.[lockKey(u.key, i, k)] ?? '' })),
      })),
    });
  }
  const coachTeam = coachPlan({ ...club, goalie: null }, shownCtx()).team;
  const out = new Set(coachTeam.scratches ?? []);
  const backup = club.players.find((p) => isGoalie(p) && !out.has(p.id) && p.id !== coachTeam.lines.goalie);
  const starter = club.players.find((p) => p.id === coachTeam.lines.goalie);
  // The coach's rotation for these two goalies: the closer their overalls, the more the backup plays (coach.ts backupEvery).
  const every = backup !== undefined && starter !== undefined ? backupEvery(starter.overall - backup.overall) : TUNING.backupEvery;
  const hasPlayoffs = [...skaters, ...goalies].some((o) => o.playoffs !== null);
  return {
    club: club.id, skaters, goalies, groups, ...(injured.length ? { injured } : {}),
    control: club.lineControl === 'manual' ? 'manual' :
      club.lineControl === 'shared' || groups.some(g => !g.coach) || saved.goalie || Object.keys(saved.locks ?? {}).length
        ? 'shared' : 'coach',
    ...(clubId === st.userClub ? sharedIce(st) : {}),
    goalie: { own: club.goalie, ...(saved.goalie && !club.goalie ? { returning: saved.goalie } : {}), starter: coachTeam.lines.goalie, backup: backup?.id ?? null, backupEvery: every },
    notes: dep.notes.map((n) => named(club, n)),
    hasPlayoffs, inPlayoffs: hasPlayoffs && (st.phase === 'playoffs' || st.phase === 'done') && st.offseason === null,
  };
}

/** Scratches or dresses one of the user club's men. A scratched man's slots go to the coach; returns where he was. */
export function scratch(st: LeagueState, id: string, out: boolean): { state: LeagueState; freed: string[]; dressed: { skaters: number; goalies: number } } {
  const club = clubOf(st, st.userClub);
  const p = club.players.find((x) => x.id === id);
  if (p === undefined) throw new Error(`no player ${id} on the ${club.name}`);
  if (injuryFor(st, id)) throw new Error(`${p.name} is injured`);
  const freed: string[] = [];
  const patch: ClubPatch = { scratches: out ? [...new Set([...club.scratches, id])] : club.scratches.filter((x) => x !== id) };
  if (out) {
    const free = (units: string[][], label: (i: number, k: number) => string) => units.map((u, i) => u.map((x, k) => { if (x !== id) return x; freed.push(label(i, k)); return ''; }));
    if (club.lines !== null) {
      patch.lines = {
        forwards: free(club.lines.forwards, (i, k) => `line ${i + 1} ${FS[k]}`) as [string, string, string][],
        defence: free(club.lines.defence, (i, k) => `pair ${i + 1} ${DS[k]}`) as [string, string][],
        goalie: club.lines.goalie,
      };
    }
    if (club.units !== null && club.units !== undefined) {
      const u = club.units;
      patch.units = {
        powerPlay: free(u.powerPlay, (i) => `PP${i + 1}`), penaltyKill: free(u.penaltyKill, (i) => `PK${i + 1}`), overtime: free(u.overtime, (i) => `OT${i + 1}`),
      };
    }
    if (club.goalie === id) { patch.goalie = null; freed.push('starting goalie'); }
  }
  const state = setClub(st, club.id, patch);
  return { state, freed: [...new Set(freed)], dressed: deployment(coachRoster(state, clubOf(state, club.id))).dressed };
}

/**
 * The tactics the owner can pick, as the stats sim reads them. `claims` lists the team stats an option moves, and
 * test/tactics.test.ts plays 1,000 games against the default to check each moves that way (the page's marker row is
 * built from them). `active: false`: the sim does not read the option (never drawn; the test checks it changes nothing).
 * `offered: false`: worse on goals for every club today; comes back when a tactic's effect depends on the club's players.
 * The sim still reads it, and a save that holds it loads, plays and saves unchanged.
 */
export const TACTIC_CHOICES: TacticDef[] = [
  {
    key: 'forecheck', label: 'Forecheck', default: 'balanced',
    options: [
      { value: 'passive', label: 'Passive', active: true, claims: [{ stat: 'hits', dir: 'down' }, { stat: 'takeaways', dir: 'down' }, { stat: 'pim', dir: 'down' }, { stat: 'shotsAgainst', dir: 'up' }] },
      { value: 'balanced', label: 'Balanced', active: true, claims: [] },
      {
        value: 'aggressive', label: 'Aggressive', active: true,
        claims: [{ stat: 'hits', dir: 'up' }, { stat: 'takeaways', dir: 'up' }, { stat: 'shotsFor', dir: 'up' }, { stat: 'shotsAgainst', dir: 'down' }, { stat: 'pim', dir: 'up' }, { stat: 'goalsAgainst', dir: 'up' }],
      },
    ],
  },
  {
    key: 'defence', label: 'Own zone', default: 'collapse',
    options: [
      { value: 'collapse', label: 'Collapse to the net', active: true, claims: [] },
      { value: 'pressure', label: 'Pressure the puck', active: true, offered: false, claims: [{ stat: 'takeaways', dir: 'up' }, { stat: 'blocks', dir: 'down' }, { stat: 'shotsAgainst', dir: 'up' }, { stat: 'goalsAgainst', dir: 'up' }] },
    ],
  },
  {
    key: 'offence', label: 'In the offensive zone', default: 'cycle',
    options: [
      { value: 'cycle', label: 'Cycle low', active: true, claims: [] },
      { value: 'pointShots', label: 'Shots from the point', active: true, offered: false, claims: [{ stat: 'defenceShots', dir: 'up' }, { stat: 'forwardShots', dir: 'down' }, { stat: 'goalsFor', dir: 'down' }] },
      { value: 'rush', label: 'Attack off the rush', active: false, claims: [] },
    ],
  },
  {
    key: 'zoneEntry', label: 'Zone entry', default: 'mixed',
    options: [
      { value: 'carry', label: 'Carry it in', active: false, claims: [] },
      { value: 'mixed', label: 'Mixed', active: true, claims: [] },
      { value: 'dump', label: 'Dump and chase', active: false, claims: [] },
    ],
  },
  {
    key: 'pinch', label: 'Defencemen pinch', default: 'sometimes',
    options: [
      { value: 'often', label: 'Often', active: false, claims: [] },
      { value: 'sometimes', label: 'Sometimes', active: true, claims: [] },
      { value: 'rarely', label: 'Rarely', active: false, claims: [] },
    ],
  },
];

const STAT_LABEL: Record<TacticStat, string> = {
  hits: 'Hits', takeaways: 'Takeaways', blocks: 'Blocks', pim: 'PIM', shotsFor: 'Shots', shotsAgainst: 'SA', goalsFor: 'GF', goalsAgainst: 'GA', defenceShots: 'D shots', forwardShots: 'F shots',
};
const marks = (claims: TacticDef['options'][number]['claims']): string => claims.map((c) => `${STAT_LABEL[c.stat]} ${c.dir === 'up' ? '↑' : '↓'}`).join(' · ');

/** What the page draws: options the sim reads and that are worth choosing, in groups of two or more. A saved value that is no longer drawn shows with the default. */
export function tacticsView(st: LeagueState): TacticsView {
  const club = clubOf(st, st.userClub);
  const saved = club.tactics as unknown as Record<string, string | undefined> | null;
  const choices: TacticChoice[] = [];
  for (const c of TACTIC_CHOICES) {
    const now = saved?.[c.key] ?? c.default;
    const plain = c.options.filter((o) => o.active && o.offered !== false);
    const extra = c.options.filter((o) => o.value === now && !plain.includes(o));
    const drawn = new Set([...plain, ...extra, ...(extra.length > 0 ? c.options.filter((o) => o.value === c.default) : [])]);
    if (drawn.size < 2) continue;
    choices.push({ key: c.key, label: c.label, default: c.default, options: c.options.filter((o) => drawn.has(o)).map((o) => ({ value: o.value, label: o.label, marks: marks(o.claims) })) });
  }
  return { club: club.id, own: club.tactics, defaults: { forecheck: TUNING.tactics.forecheck, shiftSeconds: { ...TUNING.tactics.shiftSeconds } }, choices };
}

const LABELS: Record<string, string> = {
  wristAccuracy: 'Wrist shot accuracy', wristPower: 'Wrist shot power', slapAccuracy: 'Slap shot accuracy', slapPower: 'Slap shot power',
  passing: 'Passing', vision: 'Vision', puckHandling: 'Puck handling', deking: 'Deking', handEye: 'Hand-eye', faceoffs: 'Faceoffs',
  speed: 'Speed', acceleration: 'Acceleration', agility: 'Agility', balance: 'Balance', stamina: 'Stamina',
  strength: 'Strength', bodyChecking: 'Body checking', aggression: 'Aggression', fighting: 'Fighting', durability: 'Durability',
  defensivePositioning: 'Defensive awareness', stickChecking: 'Stick checking', shotBlocking: 'Shot blocking',
  iq: 'Offensive awareness', poise: 'Poise', compete: 'Compete', discipline: 'Discipline', fortitude: 'Fortitude',
  reflexes: 'Reflexes', positioning: 'Positioning', reboundControl: 'Rebound control', glove: 'Glove', blocker: 'Blocker', lateral: 'Lateral movement',
};
const SKATER_GROUPS: [string, string[]][] = [
  ['Shooting', ['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower']],
  ['Playmaking', ['passing', 'vision', 'puckHandling', 'deking', 'handEye', 'faceoffs']],
  ['Skating', ['speed', 'acceleration', 'agility', 'balance', 'stamina']],
  ['Physical', ['strength', 'bodyChecking', 'aggression', 'fighting', 'durability']],
  ['Defence', ['defensivePositioning', 'stickChecking', 'shotBlocking']],
  ['Mental', ['iq', 'poise', 'compete', 'discipline', 'fortitude']],
];
const GOALIE_GROUPS: [string, string[]][] = [
  ['Goaltending', ['reflexes', 'positioning', 'reboundControl', 'glove', 'blocker', 'lateral']],
  ['Puck and poise', ['puckHandling', 'poise']],
];

/** A category's stars from his standing: the share of his position group with a higher number there, below which he earns that many stars. */
export const STAR_SHARES: readonly (readonly [number, number])[] = [
  [0.015, 5], [0.05, 4.5], [0.12, 4], [0.25, 3.5], [0.40, 3], [0.60, 2.5], [0.78, 2], [0.90, 1.5], [0.97, 1],
];
export const starsForShare = (share: number): number => STAR_SHARES.find(([under]) => share < under)?.[1] ?? 0.5;

type Weights = Partial<Record<string, number>>;
/** The weights his overall reads (a goalie's own); a rating with none, or under 0.1, counts 0.1. */
const weightsOf = (p: LeaguePlayer): Weights => (isGoalie(p) ? goalieWeights : overallWeights(p)) as Weights;
const sourceOf = (p: LeaguePlayer): Record<string, number> => (isGoalie(p) && p.goalie !== null ? p.goalie : p.attrs) as unknown as Record<string, number>;
const groupsOf = (p: LeaguePlayer): [string, string[]][] => (isGoalie(p) ? GOALIE_GROUPS : SKATER_GROUPS);
const positionGroup = (p: LeaguePlayer): 'F' | 'D' | 'G' => (isGoalie(p) ? 'G' : p.position === 'LD' || p.position === 'RD' ? 'D' : 'F');

/**
 * A category's number, as the Player page heads its group and the hover card shows it: the mean of its ratings as stored
 * (one decimal) weighed by what each counts for in his overall, floor 0.1; rounded to a whole number.
 */
export function groupAverage(keys: string[], stored: Record<string, number>, weights: Weights): number {
  let s = 0, t = 0;
  for (const k of keys) {
    if (typeof stored[k] !== 'number') continue;
    const w = Math.max(0.1, weights[k] ?? 0.1);
    s += stored[k]! * w; t += w;
  }
  return t === 0 ? 0 : Math.round(s / t);
}

/** Each position group's category numbers over every man on the 32 rosters, ascending; built once per state. */
type Standing = Map<'F' | 'D' | 'G', Map<string, number[]>>;
const standings_ = new WeakMap<LeagueState, Standing>();
/** How many times the league-wide lists were built (a test reads it). */
export const categoryBuilds = { count: 0 };
function standingOf(st: LeagueState): Standing {
  const hit = standings_.get(st);
  if (hit !== undefined) return hit;
  categoryBuilds.count++;
  const out: Standing = new Map();
  for (const club of st.clubs) for (const p of club.players) {
    const g = positionGroup(p);
    const w = weightsOf(p), src = sourceOf(p);
    const by = out.get(g) ?? new Map<string, number[]>();
    out.set(g, by);
    for (const [name, keys] of groupsOf(p)) {
      const list = by.get(name) ?? [];
      by.set(name, list);
      list.push(groupAverage(keys, src, w));
    }
  }
  for (const by of out.values()) for (const list of by.values()) list.sort((a, b) => a - b);
  standings_.set(st, out);
  return out;
}
/** The share of his position group whose number in the category is higher than `value` (0 for the best). */
function shareAbove(st: LeagueState, p: LeaguePlayer, group: string, value: number): number {
  const list = standingOf(st).get(positionGroup(p))?.get(group) ?? [];
  if (list.length === 0) return 0;
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid]! <= value) lo = mid + 1; else hi = mid; }
  return (list.length - lo) / list.length;
}

export function ratingGroups(st: LeagueState, p: LeaguePlayer, outline: ReadonlyMap<string, number> = new Map(), was: ReadonlyMap<string, number> = new Map(), before: Record<string, number> | null = null): RatingGroup[] {
  const src = sourceOf(p), w = weightsOf(p);
  return groupsOf(p).map(([group, keys]) => {
    const items = keys.filter((k) => typeof src[k] === 'number').map((k) => ({ key: k, label: LABELS[k] ?? k, value: wholeRating(src[k]!), potential: outline.get(k) ?? null, was: was.get(k) ?? null }));
    const average = groupAverage(keys, src, w);
    const stars = starsForShare(shareAbove(st, p, group, average));
    // The category before the latest growth step: the same weights, the old ratings, the league as it stands now.
    const old = before === null ? null : groupAverage(keys, before, w);
    const oldStars = old === null ? stars : starsForShare(shareAbove(st, p, group, old));
    const changed = old !== null && (old !== average || oldStars !== stars);
    return { group, stars, average, items, ...(changed ? { was: { average: old!, stars: oldStars } } : {}) };
  });
}

/** The draft fact: the slot when known; null for a real player (an NHL id) with none; nothing for a man the save invented. */
function draftedOf(d: LeaguePlayer['drafted'] | undefined, id: string): { drafted?: PlayerView['drafted'] } {
  if (d !== undefined) return { drafted: { year: d[0], round: d[1], pick: d[2], club: d[3] } };
  return /^\d+$/.test(id) ? { drafted: null } : {};
}

/** Older saves can record a release only on this summer's list. */
function departure(st: LeagueState, id: string) {
  const left = st.alumni?.[id]?.left;
  if (left === 'reserve') return { retired: false, assignment: 'Minors' as const };
  if (left === 'unsigned') return { retired: true, unsigned: true };
  if (left === 'released' || st.offseason?.released?.some(r => r.id === id)) return { retired: true, released: true };
  return { retired: true };
}

/** What the Player page shows of a man who retired this summer: what the summary knows, nothing of ratings or lines. */
function retiredView(st: LeagueState, r: OffseasonPlayer, real?: CareersFile, records?: RecordsFile): PlayerView {
  const nhlId = st.alumni?.[r.id]?.nhlId ?? (/^\d+$/.test(r.id) ? Number(r.id) : undefined);
  return {
    id: r.id, name: r.name, number: 0, position: r.position, age: r.age, shoots: 'L', catches: null, heightCm: 0, weightKg: 0,
    overall: wholeRating(r.overall), club: r.club, mine: r.club === st.userClub, style: null, badges: [], status: 'reserve', slot: null,
    potential: null, trend: null, contract: null, ratings: [], ...profileHistory(st, r.id, nhlId),
    real: null, career: careerRows(st, real, r.id), ...departure(st, r.id), awards: [...awardRows(st.awards, r.id), ...realAwardRows(records, nhlId)],
    ...draftedOf(st.alumni?.[r.id]?.drafted, r.id),
    regular: null, playoffs: null, log: [], logCovers: 'recent',
  };
}

/** The Player page of a man in the free-agent pool: no team, his ask, his ratings and career; nothing of a roster or a line. */
function freeAgentView(st: LeagueState, free: NonNullable<ReturnType<typeof poolMan>>, real?: CareersFile, records?: RecordsFile): PlayerView {
  const p = free.player;
  const medical = medicalReport(st, p.id);
  return {
    ...(medical ? { medical } : {}),
    id: p.id, name: p.name, number: p.number, position: p.position, age: p.age, shoots: p.shoots, catches: isGoalie(p) ? (p.catches ?? 'L') : null,
    heightCm: p.heightCm, weightKg: p.weightKg, overall: wholeRating(p.overall), club: '', mine: false,
    styleLabel: styleLabel(p.style),
    style: p.style ? { primary: p.style.primary, secondary: p.style.secondary } : null, badges: p.badges ?? [],
    status: medical ? 'injured' : 'reserve', slot: null, freeAgent: { ask: free.ask, from: free.from },
    contract: p.contract ?? null,
    ...draftedOf(p.drafted, p.id),
    potential: potentialOf(st, p.id), trend: null,
    ratings: ratingGroups(st, p, attributePotentials(st, p), attributeWas(st, p), ratingsBefore(st, p)),
    ...profileHistory(st, p.id, p.nhlId),
    real: p.real, career: careerRows(st, real, p.id), awards: [...awardRows(st.awards, p.id), ...realAwardRows(records, p.nhlId)],
    ...profileSeason(st, p),
  };
}

/** Match recorded assets by identity, including rights moved before a debut. */
export function profileHistory(st: LeagueState, id: string, nhlId?: number) {
  const moves = [];
  for (const deal of st.trade?.done ?? []) {
    const sent = deal.gives.some(a => a.id === id && a.kind !== 'pick');
    if (!sent && !deal.gets.some(a => a.id === id && a.kind !== 'pick')) continue;
    moves.push({ date: deal.date, from: sent ? deal.from : deal.to, to: sent ? deal.to : deal.from });
  }
  const signings = st.contractHistory?.filter(s => s.id === id).reverse();
  return { ...(nhlId === undefined ? {} : { nhlId }), moves: moves.reverse(), ...(signings?.length ? { signings } : {}) };
}

/** Show the same dressed group and special teams as Lineup, including out-of-position assignments. */
function profileUnit(club: ClubState, dep: ReturnType<typeof deployment>, id: string): PlayerView['deployment'] {
  if (!dep.slot.has(id) || club.scratches.includes(id) || dep.reserve.has(id)) return;
  const { forwards, defence } = dep.team.lines;
  const line = forwards.findIndex(row => row.includes(id));
  const pair = defence.findIndex(row => row.includes(id));
  if (line < 0 && pair < 0) {
    const members = club.players.filter(p => isGoalie(p) && dep.slot.has(p.id))
      .map(p => ({ id: p.id, name: p.name, role: dep.slot.get(p.id)! }));
    return { label: 'Goalies', members };
  }
  const labels = [line >= 0 ? `Line ${line + 1}` : `Pair ${pair + 1}`];
  const units = clubUnits(club);
  for (const { key, unit } of UNITS) {
    units[key].forEach((row, i) => { if (row.includes(id)) labels.push(unit + (i + 1)); });
  }
  const ids = line >= 0 ? forwards[line]! : defence[pair]!;
  const roles = line >= 0 ? FS : DS;
  const members = ids.flatMap((member, i) => {
    const p = club.players.find(candidate => candidate.id === member);
    return p ? [{ id: member, name: p.name, role: roles[i]! }] : [];
  });
  return { label: labels.join(' / '), members };
}

/** A summer transfer or an expired contract does not move the finished season's totals. */
function seasonLine(st: LeagueState, p: LeaguePlayer, current: string | undefined, playoffs: boolean): SkaterTotal | GoalieTotal | null {
  const book = playoffs ? st.stats.playoffs : st.stats.regular;
  const club = current !== undefined && st.offseason === null ? current : book.skaters[p.id]?.club ?? book.goalies[p.id]?.club;
  if (club === undefined) return null;
  const filter = { club, playoffs };
  const line = (isGoalie(p) ? goalieTotals(st, filter) : skaterTotals(st, filter)).find(x => x.id === p.id);
  if (!line) return null;
  // League totals look up names on rosters. The unsigned player's identity comes from the pool.
  if (current === undefined) return { ...line, name: p.name, number: p.number, ...('position' in line ? { position: p.position } : {}) };
  return line;
}

function profileSeason(st: LeagueState, p: LeaguePlayer, club?: string): Pick<PlayerView, 'regular' | 'playoffs' | 'teams' | 'log' | 'logCovers'> {
  const { id } = p;
  const regular = seasonLine(st, p, club, false), playoffs = seasonLine(st, p, club, true);
  const games = (regular?.gp ?? 0) + (playoffs?.gp ?? 0);
  const log: GameLogRow[] = [];
  for (const s of st.schedule) {
    // Unsigned players have no current team to filter by. Keep the recent window for rivals' prior-team games.
    if (club !== undefined && club !== st.userClub && s.home !== club && s.away !== club && s.day < st.day - TUNING.keepFullDays) continue;
    const rec = st.results[s.id];
    if (rec === undefined || rec.trimmed === true) continue;
    const r = rec.result;
    const sk = r.skaters.find((x) => x.id === id), gl = r.goalies.find((x) => x.id === id);
    // A player may have played against his current team before a trade.
    const side = sk?.side ?? gl?.side;
    if (side !== 'home' && side !== 'away') continue;
    const ours = r.score[side], theirs = r.score[side === 'home' ? 'away' : 'home'];
    const outcome = ours > theirs ? 'W' : r.decidedIn !== 'regulation' && s.round === undefined ? 'OTL' : 'L';
    const suffix = r.decidedIn === 'overtime' ? ' OT' : r.decidedIn === 'shootout' ? ' SO' : '';
    log.push({
      id: s.id, date: s.date, label: s.round !== undefined ? `R${s.round} G${s.id.split('-G')[1] ?? ''}` : null,
      opp: side === 'home' ? s.away : s.home, home: side === 'home', outcome, result: `${outcome === 'OTL' ? 'L' : outcome} ${ours}-${theirs}${suffix}`,
      g: sk?.goals ?? 0, a: sk?.assists ?? 0, plusMinus: sk?.plusMinus ?? 0, shots: sk?.shots ?? 0, pim: sk?.pim ?? 0, fights: sk?.fights ?? 0, hits: sk?.hits ?? 0, blocks: sk?.blocks ?? 0,
      toi: sk?.toi ?? gl?.toi ?? 0,
      sa: gl?.shotsAgainst ?? 0, sv: gl?.saves ?? 0, ga: gl?.goalsAgainst ?? 0, decision: gl?.decision ?? null,
    });
  }
  return {
    regular, playoffs,
    ...(regular ? teamsOf(st, id, regular.club) : {}),
    log: log.reverse(),
    logCovers: club === st.userClub && log.length === games ? 'all' : 'recent',
  };
}

/** His in-depth numbers: this season's phases, and the finished seasons the save kept. */
function deepened(st: LeagueState, v: PlayerView): PlayerView {
  const past = pastDepth(st.careerDepth?.[v.id], v.position === 'G');
  const regular = v.regular === null ? null : deepView(st, v.regular, v.position, false), playoffs = v.playoffs === null ? null : deepView(st, v.playoffs, v.position, true);
  return regular === null && playoffs === null && past.length === 0 ? v : { ...v, deep: { regular, playoffs, past } };
}

export function playerView(st: LeagueState, id: string, real?: CareersFile, records?: RecordsFile): PlayerView {
  const own = peopleOf(st) === undefined ? undefined : st.clubs.find((c) => c.id === st.userClub)?.players.find((p) => p.id === id);
  const view: PlayerView = { ...deepened(st, profileOf(st, id, real, records)), ...(own !== undefined && dealOpen(st, own) ? { canSign: true as const } : {}) };
  const held = st.trade === undefined ? undefined : st.clubs.flatMap((c) => c.players).find((p) => p.id === id);
  if (held?.contract) view.value = valueParts(st, st.userClub, held);
  const record = (view.nhlId ?? 0) === 0 ? interviewFor(st, id) : undefined;
  const status = roleStatus(st, id);
  if (!record?.turns.length && !status) return view;
  const offer = record && view.mine ? roleOffer(st, id) : undefined;
  const film = status && view.mine ? filmReport(st, id) : undefined;
  return { ...view, ...(record ? { interview: record.turns } : {}), ...(film ? { film } : {}),
    ...(status ? { roleStatus: status } : {}), ...(offer ? { roleOffer: offer } : {}) };
}

// A recall may have returned by the time someone follows a box score link.
function findPlayer(st: LeagueState, club: ClubState, id: string) {
  return club.players.find(p => p.id === id) ?? st.health?.reserves[club.id]?.find(p => p.id === id);
}

function availability(st: LeagueState, club: ClubState, id: string) {
  const medical = medicalReport(st, id);
  const reserve = st.health?.reserves[club.id]?.some(p => p.id === id);
  const assignment = reserve ? (recallsFor(st, club).some(p => p.id === id) ? 'Emergency recall' as const : 'Minors' as const) : undefined;
  return { ...(medical ? { medical } : {}), ...(assignment ? { assignment } : {}) };
}

function profileOf(st: LeagueState, id: string, real?: CareersFile, records?: RecordsFile): PlayerView {
  let club: ClubState | undefined, p: LeaguePlayer | undefined;
  for (const c of st.clubs) { const x = findPlayer(st, c, id); if (x !== undefined) { club = c; p = x; break; } }
  if (club === undefined || p === undefined) {
    const free = poolMan(st, id);
    if (free !== undefined) return freeAgentView(st, free, real, records);
    const gone = retiredOf(st, id);
    if (gone === undefined) throw new Error(`no player ${id} in the league`);
    return retiredView(st, gone, real, records);
  }
  const goalie = isGoalie(p);
  const projected = coachRoster(st, club);
  const dep = deployment(projected);
  const info = availability(st, club, id);
  const injury = injuryFor(st, id);
  const game = injury?.season === st.season && st.schedule.find(s => s.id === injury.game);
  return {
    ...info,
    ...(game ? { injuryGame: { game: game.id, date: game.date } } : {}),
    id: p.id, name: p.name, number: p.number, position: p.position, age: p.age, shoots: p.shoots, catches: goalie ? (p.catches ?? 'L') : null,
    heightCm: p.heightCm, weightKg: p.weightKg, overall: wholeRating(p.overall), club: club.id, mine: club.id === st.userClub,
    styleLabel: styleLabel(p.style),
    style: p.style ? { primary: p.style.primary, secondary: p.style.secondary } : null, badges: p.badges ?? [],
    status: info.medical ? 'injured' : info.assignment === 'Minors' ? 'reserve' : projected.scratches.includes(p.id) ? 'scratched' : dep.reserve.has(p.id) ? 'reserve' : 'dressed',
    slot: dep.slot.get(p.id) ?? null,
    deployment: profileUnit(projected, dep, id),
    contract: p.contract ?? null, ...(club.id === st.userClub && listSize(st, p) > 0 ? { noTrade: noGo(st, p) } : {}),
    ...draftedOf(p.drafted, p.id),
    potential: potentialOf(st, p.id), trend: trendOf(st, p.id),
    ratings: ratingGroups(st, p, attributePotentials(st, p), attributeWas(st, p), ratingsBefore(st, p)),
    ...profileHistory(st, p.id, p.nhlId),
    real: p.real, career: careerRows(st, real, p.id), awards: [...awardRows(st.awards, p.id), ...realAwardRows(records, p.nhlId)],
    ...profileSeason(st, p, club.id),
  };
}

/** Teams in the regular season, with the last team in the book last even after a summer move. */
function teamsOf(st: LeagueState, id: string, now: string): { teams?: string[] } {
  const row = st.stats.regular.skaters[id] ?? st.stats.regular.goalies[id];
  const list = [...new Set((row?.teams ?? []).filter((t) => t !== now)), now];
  return list.length > 1 ? { teams: list } : {};
}

function cardSeason(st: LeagueState, p: LeaguePlayer, club?: string): PlayerCard['season'] {
  const line = seasonLine(st, p, club, false);
  if (!line || line.gp <= 0) return null;
  return 'saves' in line
    ? { gp: line.gp, w: line.w, svPct: line.sa === 0 ? '' : pct3(line.savePct), gaa: decimal(line.gaa, 2) }
    : { gp: line.gp, g: line.g, a: line.a, p: line.p };
}

/** The hover card: built from the player page's own helpers (potential, trend, contract, category ratings) and the Stats totals. */
export function playerCard(st: LeagueState, id: string): PlayerCard {
  for (const club of st.clubs) {
    const p = findPlayer(st, club, id);
    if (p === undefined) continue;
    const goalie = isGoalie(p);
    const season = cardSeason(st, p, club.id);
    return {
      id: p.id, name: p.name, number: p.number, position: p.position, shoots: goalie ? (p.catches ?? 'L') : p.shoots, age: p.age, club: club.id, overall: wholeRating(p.overall), trend: trendOf(st, p.id),
      ...availability(st, club, id),
      retired: false, potential: potentialOf(st, p.id), contract: contractShape(p.contract), season,
      categories: ratingGroups(st, p).map((g) => [g.group, g.average]),
    };
  }
  const free = poolMan(st, id);
  if (free !== undefined) {
    const p = free.player, goalie = isGoalie(p);
    const medical = medicalReport(st, p.id);
    return {
      ...(medical ? { medical } : {}),
      id: p.id, name: p.name, number: p.number, position: p.position, shoots: goalie ? (p.catches ?? 'L') : p.shoots, age: p.age, club: '', overall: wholeRating(p.overall), trend: null,
      retired: false, freeAgent: { ask: free.ask, from: free.from }, potential: potentialOf(st, p.id), contract: contractShape(p.contract), season: cardSeason(st, p),
      categories: ratingGroups(st, p).map((g) => [g.group, g.average]),
    };
  }
  const gone = retiredOf(st, id);
  if (gone === undefined) throw new Error(`no player ${id} in the league`);
  return { id: gone.id, name: gone.name, number: 0, position: gone.position, shoots: 'L', age: gone.age, club: gone.club, overall: wholeRating(gone.overall), trend: null, ...departure(st, gone.id), potential: null, contract: null, season: null, categories: [] };
}
