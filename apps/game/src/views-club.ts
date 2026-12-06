/**
 * View-models for one club and one player: the roster (any club), the user club's lines, units, goalie and tactics,
 * and a player's page. Run in the worker, like views.ts. Players are always keyed by id (two men on a club can share a
 * name); names come with positions wherever a list could be ambiguous.
 */
import {
  clubUnits, coachPlan, goalieTotals, setClub, skaterTotals, standings, startsBackup, TUNING,
  type ClubPatch, type ClubState, type GoalieTotal, type LeaguePlayer, type LeagueState, type SkaterTotal,
} from '@hockey/league';
import { TUNING as SIM, type SimTeam } from '@hockey/sim';
import { gameLine } from './views';
import type { TacticChoice, GameLogRow, LineGroup, LineGroupKey, LineOption, LinesView, PlayerView, RatingGroup, RosterRow, RosterView, TacticsView } from './protocol';

const FS = ['LW', 'C', 'RW'] as const, DS = ['LD', 'RD'] as const;
const UNITS: { key: Exclude<LineGroupKey, 'forwards' | 'defence'>; label: string; unit: string; count: number; size: number }[] = [
  { key: 'powerPlay', label: 'Power play', unit: 'PP', count: 2, size: 5 },
  { key: 'penaltyKill', label: 'Penalty kill', unit: 'PK', count: 2, size: 4 },
  { key: 'overtime', label: 'Overtime (3-on-3)', unit: 'OT', count: 3, size: 3 },
];

/** A game context in which the coach's starter (not the backup) is in net: the line-up the page shows. */
let showSeed = 0;
function shownCtx() {
  if (showSeed === 0) { let s = 1; while (startsBackup({ backToBack: false, gameSeed: s })) s++; showSeed = s; }
  return { backToBack: false, gameSeed: showSeed };
}

export function clubOf(st: LeagueState, id: string): ClubState {
  const c = st.clubs.find((x) => x.id === id);
  if (c === undefined) throw new Error(`no club ${id} in the league`);
  return c;
}

const leftToCoach = (units: string[][] | undefined | null) => units === undefined || units === null || units.length === 0 || units.every((u) => u.every((id) => id === ''));

/** Who plays where in the next game (as the page shows it), and who is not dressed. */
function deployment(club: ClubState): { team: SimTeam; notes: string[]; slot: Map<string, string>; reserve: Set<string> } {
  const { team, notes } = coachPlan(club, shownCtx());
  const slot = new Map<string, string>();
  team.lines.forwards.forEach((l, i) => l.forEach((id, k) => slot.set(id, `Line ${i + 1} ${FS[k]}`)));
  team.lines.defence.forEach((l, i) => l.forEach((id, k) => slot.set(id, `Pair ${i + 1} ${DS[k]}`)));
  const out = new Set(team.scratches ?? []);
  if (team.lines.goalie !== '') slot.set(team.lines.goalie, 'Starter');
  for (const p of club.players) if (p.position === 'G' && !out.has(p.id) && p.id !== team.lines.goalie) slot.set(p.id, 'Backup');
  const scratched = new Set(club.scratches);
  const reserve = new Set([...out].filter((id) => !scratched.has(id)));
  return { team, notes, slot, reserve };
}

/** Raw player ids in a coach's note, as "Name (POS)". */
function named(club: ClubState, text: string): string {
  const by = new Map(club.players.map((p) => [p.id, p]));
  return text.replace(/\b\d{5,}\b/g, (id) => { const p = by.get(id); return p === undefined ? id : `${p.name} (${p.position})`; });
}

const isGoalie = (p: { position: string }) => p.position === 'G';
const groupOrder = (pos: string) => ['C', 'LW', 'RW', 'LD', 'RD', 'G'].indexOf(pos);

export function rosterView(st: LeagueState, clubId?: string): RosterView {
  const club = clubOf(st, clubId ?? st.userClub);
  const mine = club.id === st.userClub;
  const sk = new Map(skaterTotals(st, { club: club.id }).map((x) => [x.id, x]));
  const gk = new Map(goalieTotals(st, { club: club.id }).map((x) => [x.id, x]));
  const dep = deployment(club);
  const scratched = new Set(club.scratches);
  const rows: RosterRow[] = club.players.map((p): RosterRow => {
    const s = sk.get(p.id), g = gk.get(p.id);
    return {
      id: p.id, name: p.name, number: p.number, position: p.position, age: p.age, overall: p.overall, shoots: isGoalie(p) ? (p.catches ?? 'L') : p.shoots,
      style: p.style?.primary ?? null, secondary: p.style?.secondary ?? null, badges: p.badges ?? [],
      status: scratched.has(p.id) ? 'scratched' : dep.reserve.has(p.id) ? 'reserve' : 'dressed',
      slot: dep.slot.get(p.id) ?? null,
      gp: s?.gp ?? g?.gp ?? 0, g: s?.g ?? 0, a: s?.a ?? 0, p: s?.p ?? 0, plusMinus: s?.plusMinus ?? 0, pim: s?.pim ?? 0, shots: s?.shots ?? 0, toiPerGame: s?.toiPerGame ?? 0,
      w: g?.w ?? 0, l: g?.l ?? 0, otl: g?.otl ?? 0, savePct: g?.savePct ?? 0, gaa: g?.gaa ?? 0, shutouts: g?.shutouts ?? 0,
    };
  }).sort((a, b) => groupOrder(a.position) - groupOrder(b.position) || b.overall - a.overall || a.name.localeCompare(b.name));
  const games = st.schedule.filter((s) => s.home === club.id || s.away === club.id);
  const played = games.filter((s) => st.results[s.id] !== undefined);
  return {
    club: club.id, mine,
    record: standings(st).find((r) => r.club === club.id)!,
    rows,
    lineup: club.lines === null ? 'coach' : 'owner',
    notes: mine ? dep.notes.map((n) => named(club, n)) : [],
    recent: played.slice(-5).reverse().map((s) => gameLine(st, s)),
    next: games.filter((s) => st.results[s.id] === undefined).slice(0, 3).map((s) => gameLine(st, s)),
  };
}

export function linesView(st: LeagueState): LinesView {
  const club = clubOf(st, st.userClub);
  const pts = new Map(skaterTotals(st, { club: club.id }).map((x) => [x.id, x.p]));
  const scratched = new Set(club.scratches);
  const option = (p: LeaguePlayer): LineOption => ({ id: p.id, name: p.name, position: p.position, overall: p.overall, points: pts.get(p.id) ?? 0, scratched: scratched.has(p.id) });
  const order = (a: LeaguePlayer, b: LeaguePlayer) => groupOrder(a.position) - groupOrder(b.position) || b.overall - a.overall || a.name.localeCompare(b.name);
  const skaters = club.players.filter((p) => !isGoalie(p)).sort(order).map(option);
  const goalies = club.players.filter(isGoalie).sort(order).map(option);
  const dep = deployment(club);
  const play = dep.team.lines;
  const own = club.lines;
  const coachF = own === null || leftToCoach(own.forwards), coachD = own === null || leftToCoach(own.defence);
  const groups: LineGroup[] = [
    {
      key: 'forwards', label: 'Forward lines', coach: coachF,
      units: Array.from({ length: TUNING.lines }, (_, i) => ({
        label: `Line ${i + 1}`,
        slots: FS.map((pos, k) => ({ label: pos, own: coachF ? '' : own!.forwards[i]?.[k] ?? '', playing: play.forwards[i]?.[k] ?? '' })),
      })),
    },
    {
      key: 'defence', label: 'Defence pairs', coach: coachD,
      units: Array.from({ length: TUNING.pairs }, (_, i) => ({
        label: `Pair ${i + 1}`,
        slots: DS.map((pos, k) => ({ label: pos, own: coachD ? '' : own!.defence[i]?.[k] ?? '', playing: play.defence[i]?.[k] ?? '' })),
      })),
    },
  ];
  const playingUnits = clubUnits(club);
  for (const u of UNITS) {
    const mineU = club.units?.[u.key];
    const coach = leftToCoach(mineU);
    groups.push({
      key: u.key, label: u.label, coach,
      units: Array.from({ length: u.count }, (_, i) => ({
        label: `${u.unit}${i + 1}`,
        slots: Array.from({ length: u.size }, (_, k) => ({ label: String(k + 1), own: coach ? '' : mineU?.[i]?.[k] ?? '', playing: playingUnits[u.key][i]?.[k] ?? '' })),
      })),
    });
  }
  const coachTeam = coachPlan({ ...club, goalie: null }, shownCtx()).team;
  const out = new Set(coachTeam.scratches ?? []);
  const backup = club.players.find((p) => isGoalie(p) && !out.has(p.id) && p.id !== coachTeam.lines.goalie);
  return {
    club: club.id, skaters, goalies, groups,
    goalie: { own: club.goalie, starter: coachTeam.lines.goalie, backup: backup?.id ?? null, backupEvery: TUNING.backupEvery },
    notes: dep.notes.map((n) => named(club, n)),
  };
}

/** Scratches or dresses one of the user club's men. A scratched man's slots go to the coach; returns where he was. */
export function scratch(st: LeagueState, id: string, out: boolean): { state: LeagueState; freed: string[] } {
  const club = clubOf(st, st.userClub);
  const p = club.players.find((x) => x.id === id);
  if (p === undefined) throw new Error(`no player ${id} on the ${club.name}`);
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
  return { state: setClub(st, club.id, patch), freed: [...new Set(freed)] };
}

const NO_EFFECT = 'No effect yet in the stats sim (only the full game engine reads it).';

/** "12% more hits" from a multiplier (null when it is 1). */
function change(x: number | undefined, what: string, more = 'more', less = 'fewer'): string | null {
  if (x === undefined || Math.abs(x - 1) < 1e-9) return null;
  return `${Math.round(Math.abs(x - 1) * 100)}% ${x > 1 ? more : less} ${what}`;
}
const sentence = (parts: (string | null)[], none: string) => { const p = parts.filter((x): x is string => x !== null); return p.length === 0 ? none : `${p.join(', ')}.`.replace(/^./, (c) => c.toUpperCase()); };

/** The tactics the owner can pick, each choice described by what the stats sim does with it today (sim TUNING). */
function tacticChoices(): TacticChoice[] {
  const T = SIM.tactics as unknown as {
    forecheck: Record<string, { share: number; hits: number; takeaways: number; dangerAgainst: number }>;
    pointShots: number; collapse: { block: number; takeaways: number }; pressure: { block: number; takeaways: number };
  };
  const tempo = (SIM.penalties as unknown as { tempo?: Record<string, number> }).tempo ?? {};
  const fc = (k: string) => {
    const f = T.forecheck[k];
    if (f === undefined) return NO_EFFECT;
    const share = f.share === 0 ? null : `${f.share > 0 ? '+' : '−'}${Math.abs(f.share * 100).toFixed(1)} points of possession`;
    return sentence([share, change(f.hits, 'hits'), change(f.takeaways, 'takeaways'), change(f.dangerAgainst, 'dangerous chances against', 'more', 'less'), change(tempo[k], 'penalties taken')], 'The default: the sim plays it as calibrated.');
  };
  // Pressure against the default (collapse): the change a switch makes.
  const dz = sentence([change(T.pressure.block / T.collapse.block, 'shots blocked'), change(T.pressure.takeaways / T.collapse.takeaways, 'takeaways')], NO_EFFECT);
  return [
    {
      key: 'forecheck', label: 'Forecheck', help: 'How hard the forwards chase the puck in the other zone.', default: 'balanced',
      options: [
        { value: 'passive', label: 'Passive', effect: fc('passive') },
        { value: 'balanced', label: 'Balanced', effect: fc('balanced') },
        { value: 'aggressive', label: 'Aggressive', effect: fc('aggressive') },
      ],
    },
    {
      key: 'defence', label: 'Own zone', help: 'What the club does without the puck in its own end.', default: 'collapse',
      options: [
        { value: 'collapse', label: 'Collapse to the net', effect: 'The default: the sim plays it as calibrated.' },
        { value: 'pressure', label: 'Pressure the puck', effect: dz === NO_EFFECT ? dz : `Against collapsing: ${dz.replace(/^./, (c) => c.toLowerCase())}` },
      ],
    },
    {
      key: 'offence', label: 'In the offensive zone', help: 'How the club looks for its shots.', default: 'cycle',
      options: [
        { value: 'cycle', label: 'Cycle low', effect: 'The default: the sim plays it as calibrated.' },
        { value: 'pointShots', label: 'Shots from the point', effect: T.pointShots === undefined || T.pointShots === 1 ? NO_EFFECT : `Defencemen shoot ${Math.round(Math.abs(T.pointShots - 1) * 100)}% ${T.pointShots > 1 ? 'more' : 'less'} often, on the power play too.` },
        { value: 'rush', label: 'Attack off the rush', effect: NO_EFFECT },
      ],
    },
    {
      key: 'zoneEntry', label: 'Zone entry', help: 'How the club gets into the offensive zone.', default: 'mixed',
      options: [
        { value: 'carry', label: 'Carry it in', effect: NO_EFFECT },
        { value: 'mixed', label: 'Mixed', effect: NO_EFFECT },
        { value: 'dump', label: 'Dump and chase', effect: NO_EFFECT },
      ],
    },
    {
      key: 'pinch', label: 'Defencemen pinch', help: 'How readily the point men go down the wall for a loose puck.', default: 'sometimes',
      options: [
        { value: 'often', label: 'Often', effect: NO_EFFECT },
        { value: 'sometimes', label: 'Sometimes', effect: NO_EFFECT },
        { value: 'rarely', label: 'Rarely', effect: NO_EFFECT },
      ],
    },
  ];
}

export function tacticsView(st: LeagueState): TacticsView {
  const club = clubOf(st, st.userClub);
  return {
    club: club.id, own: club.tactics, defaults: { forecheck: TUNING.tactics.forecheck, shiftSeconds: { ...TUNING.tactics.shiftSeconds } },
    choices: tacticChoices(),
    shiftNote: 'No effect yet in the stats sim: it shares ice time out by line (the top line plays most), not by shift length. The full game engine reads it.',
  };
}

const LABELS: Record<string, string> = {
  wristAccuracy: 'Wrist shot accuracy', wristPower: 'Wrist shot power', slapAccuracy: 'Slap shot accuracy', slapPower: 'Slap shot power',
  passing: 'Passing', vision: 'Vision', puckHandling: 'Puck handling', handEye: 'Hand-eye', faceoffs: 'Faceoffs',
  speed: 'Speed', acceleration: 'Acceleration', agility: 'Agility', balance: 'Balance', stamina: 'Stamina',
  strength: 'Strength', bodyChecking: 'Body checking', aggression: 'Aggression', fighting: 'Fighting', durability: 'Durability',
  defensivePositioning: 'Positioning', stickChecking: 'Stick checking', shotBlocking: 'Shot blocking',
  iq: 'Hockey sense', poise: 'Poise', compete: 'Compete', discipline: 'Discipline', fortitude: 'Fortitude',
  reflexes: 'Reflexes', positioning: 'Positioning', reboundControl: 'Rebound control', glove: 'Glove', blocker: 'Blocker', lateral: 'Lateral movement',
};
const SKATER_GROUPS: [string, string[]][] = [
  ['Shooting', ['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower']],
  ['Playmaking', ['passing', 'vision', 'puckHandling', 'handEye', 'faceoffs']],
  ['Skating', ['speed', 'acceleration', 'agility', 'balance', 'stamina']],
  ['Physical', ['strength', 'bodyChecking', 'aggression', 'fighting', 'durability']],
  ['Defence', ['defensivePositioning', 'stickChecking', 'shotBlocking']],
  ['Mental', ['iq', 'poise', 'compete', 'discipline', 'fortitude']],
];
const GOALIE_GROUPS: [string, string[]][] = [
  ['Goaltending', ['reflexes', 'positioning', 'reboundControl', 'glove', 'blocker', 'lateral']],
  ['Puck and poise', ['puckHandling', 'poise']],
];

export function ratingGroups(p: LeaguePlayer): RatingGroup[] {
  const src = (isGoalie(p) && p.goalie !== null ? p.goalie : p.attrs) as unknown as Record<string, number>;
  return (isGoalie(p) ? GOALIE_GROUPS : SKATER_GROUPS).map(([group, keys]) => ({
    group, items: keys.filter((k) => typeof src[k] === 'number').map((k) => ({ key: k, label: LABELS[k] ?? k, value: src[k]! })),
  }));
}

export function playerView(st: LeagueState, id: string): PlayerView {
  let club: ClubState | undefined, p: LeaguePlayer | undefined;
  for (const c of st.clubs) { const x = c.players.find((q) => q.id === id); if (x !== undefined) { club = c; p = x; break; } }
  if (club === undefined || p === undefined) throw new Error(`no player ${id} in the league`);
  const goalie = isGoalie(p);
  const line = (playoffs: boolean): SkaterTotal | GoalieTotal | null =>
    (goalie ? goalieTotals(st, { club: club!.id, playoffs }) : skaterTotals(st, { club: club!.id, playoffs })).find((x) => x.id === id) ?? null;
  const dep = deployment(club);
  const log: GameLogRow[] = [];
  for (const s of st.schedule) {
    if (s.home !== club.id && s.away !== club.id) continue;
    const rec = st.results[s.id];
    if (rec === undefined || rec.trimmed === true) continue;
    const r = rec.result;
    const side = s.home === club.id ? 'home' : 'away';
    const sk = r.skaters.find((x) => x.id === id), gl = r.goalies.find((x) => x.id === id);
    if (sk === undefined && gl === undefined) continue;
    const ours = r.score[side], theirs = r.score[side === 'home' ? 'away' : 'home'];
    const outcome = ours > theirs ? 'W' : r.decidedIn !== 'regulation' && s.round === undefined ? 'OTL' : 'L';
    const suffix = r.decidedIn === 'overtime' ? ' OT' : r.decidedIn === 'shootout' ? ' SO' : '';
    log.push({
      id: s.id, date: s.date, label: s.round !== undefined ? `R${s.round} G${s.id.split('-G')[1] ?? ''}` : null,
      opp: side === 'home' ? s.away : s.home, home: side === 'home', outcome, result: `${outcome === 'OTL' ? 'L' : outcome} ${ours}-${theirs}${suffix}`,
      g: sk?.goals ?? 0, a: sk?.assists ?? 0, plusMinus: sk?.plusMinus ?? 0, shots: sk?.shots ?? 0, pim: sk?.pim ?? 0, hits: sk?.hits ?? 0, blocks: sk?.blocks ?? 0,
      toi: sk?.toi ?? gl?.toi ?? 0,
      sa: gl?.shotsAgainst ?? 0, sv: gl?.saves ?? 0, ga: gl?.goalsAgainst ?? 0, decision: gl?.decision ?? null,
    });
  }
  return {
    id: p.id, name: p.name, number: p.number, position: p.position, age: p.age, shoots: p.shoots, catches: goalie ? (p.catches ?? 'L') : null,
    heightCm: p.heightCm, weightKg: p.weightKg, overall: p.overall, club: club.id, mine: club.id === st.userClub,
    style: p.style ? { primary: p.style.primary, secondary: p.style.secondary } : null, badges: p.badges ?? [],
    status: club.scratches.includes(p.id) ? 'scratched' : dep.reserve.has(p.id) ? 'reserve' : 'dressed',
    slot: dep.slot.get(p.id) ?? null,
    ratings: ratingGroups(p),
    real: p.real,
    regular: line(false), playoffs: line(true),
    log: log.reverse(),
    logCovers: club.id === st.userClub ? 'all' : 'recent',
  };
}
