import { agePlayer } from './size';
/**
 * The off-season: what happens between the final and the next season's first game. `closeSeason` (growth on, phase
 * 'done') writes the history entry, grows every player a summer, moves the hidden potential, retires the old and the
 * spent, rolls contracts, signs rookies and makes the shown potential again; `startNextSeason` makes everyone a year
 * older and sets up the next schedule. Every draw comes from a named stream on the save's seed, the season label and the
 * player id, so the same save always has the same summer.
 */
import { carryRoles } from './role-promise';
import { seasonAwards } from './awards';
import { seasonLines, seasonSplits } from './careers';
import { firstYear, flatContract, nextSeasonLabel } from './labels';
import { generateSchedule } from './schedule';
import { peopleNewSeason } from './people';
import { playedShare } from './season';
import { attrsBefore, growthStep, habitsAt, makeDev, ownHabits, rerate, streamOf } from './growth';
import { arrivalDev, arrive, makeRookie, drawNumber, rookieLevel, takeFighting, takeHabits } from './rookies';
import { gamesOf, potentialOverall, shiftPotential, showPotential } from './potential';
import { coachSetup } from './coach';
import { classLift, growProspects, makeClass, refreshPlaces, takenNames } from './prospects';
import { draftSim, openDraft, setDraftAuto } from './draft';
import { emptyRecord, leagueOrder } from './standings';
import { depthLines } from './depth-stats';
import { keepYear } from './past';
import { goalieTotals, skaterTotals } from './stats';
import { emptyBook } from './stats';
import { speedOf } from './rules';
import { TUNING } from './tuning';
import { dropGone } from './scouting';
import { nextUpper, openResign, marketSim, raiseOf } from './market';
import { tradeDay } from './trade-day';
import { handInLists } from './trade-list';
import { marketProblems } from './market-gm';
import { rollPicks } from './picks';
import { askOf, directionsOf, lowerOf, minimumHit } from './value';
import { careerOver, nextHealth } from './injuries';
import { prepareReserves } from './medical-roster';
import { mix32 } from './util';
import type { FreeAgent, Alumnus, CareerBook, LastSeason, ClubState, Contract, ContractYear, Dev, HistoryEntry, LeaguePlayer, LeagueState, Mover, OffseasonPlayer, OffseasonSummary, Prospect, Signing, YearMoves } from './types';

const bySigning = (a: Signing, b: Signing): number => b.years * b.capHit - a.years * a.capHit || b.years - a.years || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const bigOnes = (xs: Signing[]): Signing[] => xs.filter((s) => s.kind === 'resign' || s.kind === 'fa');

/** The year's biggest trades (made in the season, not a summer) and signings (the summer before it and the season's own), five of each; undefined when both are empty. */
function yearMoves(st: LeagueState): YearMoves | undefined {
  const trades = (st.trade?.done ?? [])
    .filter((t) => t.season === st.season && (t.step === undefined || t.step === 'season'))
    .sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.id - b.id)
    .slice(0, 5)
    .map((t) => ({ date: t.date, from: t.from, to: t.to, gives: t.gives, gets: t.gets }));
  const signings = st.market === undefined ? [] : bigOnes([...(st.market.before ?? []), ...st.market.signed]).sort(bySigning).slice(0, 5)
    .map((s) => ({ id: s.id, name: s.name, position: s.position, from: s.from, to: s.to, years: s.years, capHit: s.capHit, kind: s.kind as 'resign' | 'fa' }));
  return trades.length === 0 && signings.length === 0 ? undefined : { trades, signings };
}

function historyEntry(st: LeagueState): HistoryEntry {
  const p = st.playoffs!;
  const final = p.series.find((s) => s.round === p.rounds)!;
  const champion = p.champion!;
  const finalist = final.high === champion ? final.low : final.high;
  const clubs = leagueOrder(st).map((id) => {
    const r = st.records[id]!;
    return { id, w: r.w, l: r.l, otl: r.otl, pts: 2 * r.w + r.otl };
  });
  const scorers = skaterTotals(st).slice(0, 10).map((s) => ({ id: s.id, name: s.name, club: s.club, gp: s.gp, g: s.g, a: s.a, p: s.p }));
  const moves = yearMoves(st);
  const series = p.series.map((x): [number, string, string, number, number] => [x.round, x.high, x.low, x.winsHigh, x.winsLow]);
  return { season: st.season, champion, finalist, clubs, scorers, retired: [], series, ...(moves === undefined ? {} : { moves }) };
}

/** One summer of growth for everyone (the whole season's games set `played`); `trend` holds the overalls before it. */
function summerGrowth(st: LeagueState): void {
  const speed = speedOf(st);
  const before: Record<string, number> = {};
  const attrs: Record<string, number[]> = {};
  const book = st.stats.regular;
  st.clubs = st.clubs.map((c) => {
    const gp = st.records[c.id]?.gp ?? 0;
    return {
      ...c,
      players: c.players.map((p) => {
        before[p.id] = p.overall;
        attrs[p.id] = attrsBefore(p);
        const d = st.dev[p.id];
        if (d === undefined) return p;
        const dressed = (p.position === 'G' ? book.goalies[p.id]?.gp : book.skaters[p.id]?.gp) ?? 0;
        const q = rerate(growthStep(p, d, TUNING.offseason.share, playedShare(dressed, gp), st.seed, `${st.season}:summer`, speed), d);
        return st.habitLine === undefined ? q : habitsAt(q, d, st.habitLine);
      }),
    };
  });
  st.trend = { day: st.day, overall: before, attrs };
}

const isF = (p: { position: string }): boolean => p.position === 'C' || p.position === 'LW' || p.position === 'RW';
const isD = (p: { position: string }): boolean => p.position === 'LD' || p.position === 'RD';
const groupKey = (p: { position: string }): 'F' | 'D' | 'G' => (p.position === 'G' ? 'G' : isD(p) ? 'D' : 'F');
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const byOverallDesc = (a: LeaguePlayer, b: LeaguePlayer): number => b.overall - a.overall || (a.id < b.id ? -1 : 1);

/** The overall of the league's `replacement`-th best spare (a man outside his club's twelve forwards, six defencemen and two goalies) by group; -Infinity when there are not that many. */
function replacementLevels(clubs: ClubState[]): Record<'F' | 'D' | 'G', number> {
  const dress = { F: TUNING.dress.forwards, D: TUNING.dress.defence, G: TUNING.dress.goalies };
  const spares: Record<'F' | 'D' | 'G', number[]> = { F: [], D: [], G: [] };
  for (const c of clubs) for (const g of ['F', 'D', 'G'] as const) {
    c.players.filter((p) => groupKey(p) === g).sort(byOverallDesc).slice(dress[g]).forEach((p) => spares[g].push(p.overall));
  }
  const level = (g: 'F' | 'D' | 'G'): number => {
    const l = spares[g].sort((a, b) => b - a);
    return l[TUNING.retire.replacement[g] - 1] ?? -Infinity;
  };
  return { F: level('F'), D: level('D'), G: level('G') };
}

/** His chance to retire this summer: 1 at `always`; from `from` a line in age and overall (see TUNING.retire); 1 from `under.from` when under the replacement `level` of his group. */
export function retireChance(p: { age: number; overall: number }, level: number, pointsPerGame = 0): number {
  const R = TUNING.retire;
  if (p.age >= R.always) return 1;
  let chance = 0;
  if (p.age >= R.from) chance = clamp(R.base + R.perYear * (p.age - R.from) - R.perOverall * (p.overall - R.centre) - R.perPoint * pointsPerGame, R.min, R.max);
  if (p.age >= R.under.from && p.overall < level) chance = Math.max(chance, R.under.chance);
  return chance;
}

/** Whether he retires this summer (his own stream on the save seed and the season label). */
function retires(p: LeaguePlayer, level: number, seed: number, season: string, pointsPerGame: number): boolean {
  const chance = retireChance(p, level, pointsPerGame);
  return chance > 0 && streamOf(seed, p.id, `retire:${season}`)() < chance;
}

const FS = ['LW', 'C', 'RW'] as const, DS = ['LD', 'RD'] as const;
const UNIT_WORDS: Record<string, string> = { powerPlay: 'Power play', penaltyKill: 'Penalty kill', overtime: 'Overtime unit' };

/** The club without the men in `gone`: out of the roster, every line, unit, lock, goalie choice and scratch list. A slot of the owner's lines or units he held is left '' for the coach; `holes` says which, in words. */
export function without(c: ClubState, gone: Set<string>, name: (id: string) => string, verb = 'retired'): { club: ClubState; holes: string[] } {
  const holes: string[] = [];
  const out: ClubState = { ...c, players: c.players.filter((p) => !gone.has(p.id)), scratches: c.scratches.filter((id) => !gone.has(id)) };
  const fix = (id: string, where: string): string => {
    if (!gone.has(id)) return id;
    holes.push(`${where}: ${name(id)} ${verb}`);
    return '';
  };
  if (c.lines !== null) {
    out.lines = {
      ...c.lines,
      forwards: c.lines.forwards.map((u, i) => u.map((id, k) => fix(id, `Line ${i + 1} ${FS[k] ?? `slot ${k + 1}`}`)) as [string, string, string]),
      defence: c.lines.defence.map((u, i) => u.map((id, k) => fix(id, `Pair ${i + 1} ${DS[k] ?? `slot ${k + 1}`}`)) as [string, string]),
      goalie: gone.has(c.lines.goalie) ? (holes.push(`Goalie: ${name(c.lines.goalie)} ${verb}`), '') : c.lines.goalie,
    };
  }
  if (c.goalie !== null && gone.has(c.goalie)) {
    if (!holes.some((h) => h.startsWith('Goalie:'))) holes.push(`Goalie: ${name(c.goalie)} ${verb}`);
    out.goalie = null;
  }
  if (c.units !== null && c.units !== undefined) {
    const u = c.units;
    out.units = Object.fromEntries((Object.keys(u) as (keyof typeof u)[]).map((kind) => [kind, u[kind].map((unit, i) => unit.map((id, k) => fix(id, `${UNIT_WORDS[kind] ?? kind} ${i + 1} slot ${k + 1}`)))])) as typeof u;
  }
  if (c.locks !== undefined) out.locks = Object.fromEntries(Object.entries(c.locks).filter(([, id]) => !gone.has(id)));
  return { club: out, holes };
}

/** His regular season from the books (zeros if he did not play), counted as `skaterTotals` / `goalieTotals` count it. */
function lastSeason(st: LeagueState, p: LeaguePlayer): LastSeason {
  if (p.position === 'G') {
    const g = st.stats.regular.goalies[p.id];
    return { gp: g?.gp ?? 0, g: 0, a: 0, p: 0, w: g?.w ?? 0, svPct: g === undefined || g.sa === 0 ? 0 : g.sv / g.sa };
  }
  const s = st.stats.regular.skaters[p.id];
  return { gp: s?.gp ?? 0, g: s?.g ?? 0, a: s?.a ?? 0, p: (s?.g ?? 0) + (s?.a ?? 0) };
}

/** His points a game in the season just played (0 for a goalie or a man with no games). */
function ppg(st: LeagueState, p: LeaguePlayer): number {
  const l = lastSeason(st, p);
  return p.position === 'G' || l.gp === 0 ? 0 : l.p / l.gp;
}

/** A man leaving the league (retired or released) as the summary lists him: his last season from the books, his career with the season just played. */
function leaver(st: LeagueState, p: LeaguePlayer, club: string): OffseasonPlayer {
  const b = st.careerBase?.[p.id] ?? [0, 0, 0];
  const career = p.position === 'G' ? { gp: b[0]!, g: 0, a: 0, p: 0, w: b[1]! } : { gp: b[0]!, g: b[1]!, a: b[2]!, p: b[1]! + b[2]! };
  return { id: p.id, name: p.name, club, age: p.age, position: p.position, overall: p.overall, last: lastSeason(st, p), career };
}

/** The men in `list` leave `dev`, `shown` and `careerBase` and join the alumni (their career lines stay in `careers`; `drafted` is kept); `before` holds the clubs they left. Replaces the objects, never mutates. */
function archive(st: LeagueState, list: readonly OffseasonPlayer[], before: readonly ClubState[], left?: 'released' | 'unsigned', extra: readonly LeaguePlayer[] = []): void {
  const dev = { ...st.dev }, shown = { ...st.shown };
  const base = { ...st.careerBase }, alumni: Record<string, Alumnus> = { ...st.alumni };
  const nhl = new Map([...before.flatMap((c) => c.players), ...extra].map((p) => [p.id, p.nhlId] as const));
  const slots = new Map([...before.flatMap((c) => c.players), ...extra].flatMap((p) => (p.drafted === undefined ? [] : [[p.id, p.drafted] as const])));
  for (const r of list) {
    delete dev[r.id]; delete shown[r.id]; delete base[r.id];
    alumni[r.id] = { name: r.name, position: r.position, nhlId: nhl.get(r.id) ?? 0, club: r.club, last: st.season, ...(left === undefined ? {} : { left }), ...(slots.has(r.id) ? { drafted: slots.get(r.id)! } : {}) };
  }
  st.dev = dev; st.shown = shown; st.careerBase = base; st.alumni = alumni;
}

/** The retirements of the summer: out of the clubs, `dev` and `shown`; returns who went. */
function retire(st: LeagueState): { retired: OffseasonPlayer[]; holes: string[] } {
  const before = st.clubs;
  const level = replacementLevels(st.clubs);
  const retired: OffseasonPlayer[] = [];
  const names = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, p.name] as const)));
  const holes: string[] = [];
  st.clubs = st.clubs.map((c) => {
    const gone = new Set(c.players.filter((p) => careerOver(st, p.id) || retires(p, level[groupKey(p)], st.seed, st.season, ppg(st, p))).map((p) => p.id));
    if (gone.size === 0) return c;
    for (const p of c.players) if (gone.has(p.id)) retired.push(leaver(st, p, c.id));
    const r = without(c, gone, (id) => names.get(id) ?? id);
    if (c.id === st.userClub) holes.push(...r.holes);
    return r.club;
  });
  archive(st, retired, before);
  return { retired, holes };
}

/** The cap hit he signs for, by overall: `floor` under `from`, then a straight line to `top` at `topAt`. */
export function resignHit(overall: number): number {
  const R = TUNING.resign;
  const t = clamp((overall - R.from) / (R.topAt - R.from), 0, 1);
  return Math.round((R.floor + (R.top - R.floor) * t) / R.round) * R.round;
}

/** His deal next season. Where the deal he signed ahead takes over, what another team kept of the old one is over. */
function rolled(c: Contract, years: ContractYear[]): Contract {
  const out: Contract = { ...c, capHit: years[0]!.capHit, clause: years[0]!.clause, years };
  if (c.ext !== undefined && years[0]!.season >= c.ext) { delete out.ext; delete out.kept; }
  return out;
}

/** Every contract drops its first year (the cap hit and clause become next year's); a man with none left signs again with his team. Returns who signed. */
function rollContracts(st: LeagueState): OffseasonSummary['resigned'] {
  const next = nextSeasonLabel(st.season), R = TUNING.resign;
  const resigned: OffseasonSummary['resigned'] = [];
  if (st.market !== undefined) {
    // A man with no year left keeps his contract as it was and is marked: nobody is re-signed until the window.
    st.clubs = st.clubs.map((c) => ({
      ...c,
      players: c.players.map((p) => {
        const years = p.contract?.years.filter((y) => y.season >= next) ?? [];
        if (p.contract !== null && years.length > 0) return { ...p, contract: rolled(p.contract, years) };
        return { ...p, expiring: true as const };
      }),
    }));
    return resigned;
  }
  st.clubs = st.clubs.map((c) => ({
    ...c,
    players: c.players.map((p) => {
      const years = p.contract?.years.filter((y) => y.season >= next) ?? [];
      if (p.contract !== null && years.length > 0) return { ...p, contract: rolled(p.contract, years) };
      const n = p.age >= R.first.age ? R.first.years : p.age >= R.second.age ? R.second.years : R.third;
      const contract = flatContract(next, n, resignHit(p.overall), p.age >= R.ufaAge ? 'UFA' : 'RFA');
      resigned.push({ id: p.id, name: p.name, club: c.id, years: n, capHit: contract.capHit });
      return { ...p, contract };
    }),
  }));
  return resigned;
}

/** The cap limits a year on, and every club's cap from its players' cap hits (no dead cap carried). */
function settleCaps(st: LeagueState): void {
  const L = TUNING.capLimits;
  const upper = Math.round((st.capLimits.upper * (1 + raiseOf(st))) / L.round) * L.round;
  const market = st.market !== undefined;
  st.capLimits = { upper, lower: lowerOf(upper) };
  if (market) {
    // Market leagues: the cap is a rule. A team's dead money for the new season is counted apart from its players' hits.
    const first = nextSeasonLabel(st.season);
    st.clubs = st.clubs.map((c) => {
      const hit = c.players.reduce((a, p) => a + (p.contract?.capHit ?? 0), 0);
      const d = (c.deadMoney ?? []).filter((x) => x.through >= first).reduce((a, x) => a + x.hit, 0);
      return { ...c, cap: { hit, dead: d, space: upper - hit - d } };
    });
    return;
  }
  st.clubs = st.clubs.map((c) => {
    const hit = c.players.reduce((a, p) => a + (p.contract?.capHit ?? 0), 0);
    return { ...c, cap: { hit, dead: 0, space: upper - hit } };
  });
}

const POSITIONS_OF = { F: ['C', 'LW', 'RW'], D: ['LD', 'RD'], G: ['G'] } as const;

/** The men a club's coach would dress (best by overall in each group: 12 forwards, 6 defencemen, 2 goalies): his overalls by group, best first. */
function dressedOverall(c: ClubState): Record<'F' | 'D' | 'G', number[]> {
  const plain: ClubState = { ...c, lines: null, units: null, goalie: null, scratches: [], locks: undefined };
  const team = coachSetup(plain, { backToBack: false, gameSeed: 0 });
  const out: Record<'F' | 'D' | 'G', number[]> = { F: [], D: [], G: [] };
  const off = new Set(team.scratches);
  for (const p of c.players) if (!off.has(p.id)) out[groupKey(p)].push(p.overall);
  for (const g of ['F', 'D', 'G'] as const) out[g].sort((a, b) => b - a);
  return out;
}

/**
 * New players: the teams in reverse order of last season's standings each take one in turn until every team has the minimum of forwards, defencemen and
 * goalies (the group with the most missing, goalies then defence then forwards on a tie): the team's best prospect of the group of at least `arrive.floor`
 * arrives, else a free agent is made (a rookie as `makeRookie` makes him: id `r{year}-{n}`, his own stream, the wider ceiling). Then, team by team in the same
 * order, a prospect whose level is at least the overall of the team's weakest dressed man of his group plus `arrive.margin` arrives too, best first, at most
 * `arrive.maxPerTeam` prospects a team. A group (of a league with prospects) that holds more than its minimum plus its `arrive.over` (by group) releases its weakest men who did not
 * arrive this summer (they leave the league like the retired). A league with no prospects only makes free agents. A prospect arrives on merit only
 * when his group can still end at its cap by releasing men who did not arrive this summer and whose overall is below his level (counting the men earlier
 * arrivals already push out), so an arrival never pushes out a better man and no team ends the summer over a group's cap.
 */
function signNew(st: LeagueState, retiredNames: readonly string[]): { rookies: OffseasonPlayer[]; released: OffseasonPlayer[]; added: Set<string>; holes: string[] } {
  const R = TUNING.rookies, A = TUNING.prospects.arrive;
  const year = firstYear(nextSeasonLabel(st.season));
  const next = nextSeasonLabel(st.season);
  // Not a name in the league now, nor one of any man who retired (so a real player's name does not come back).
  const taken = new Set([...st.clubs.flatMap((c) => c.players.map((p) => p.name)), ...st.history.flatMap((h) => h.retired), ...retiredNames]);
  const order = leagueOrder(st).reverse();
  const byId = new Map(st.clubs.map((c) => [c.id, c]));
  const rookies: OffseasonPlayer[] = [];
  const dev = { ...st.dev };
  // The men whose habits a new man can take: the league's skaters before anyone is signed this summer.
  const pool = st.clubs.flatMap((c) => c.players);
  let waiting = st.prospects ?? [];
  const arrivedOn = new Map<string, number>();
  let n = 0;
  const shortOf = (c: ClubState) => {
    const have = { F: 0, D: 0, G: 0 };
    for (const p of c.players) have[groupKey(p)]++;
    return { have, miss: { G: Math.max(0, R.minimum.G - have.G), D: Math.max(0, R.minimum.D - have.D), F: Math.max(0, R.minimum.F - have.F) } };
  };
  const agreements: NonNullable<LeagueState['contractHistory']> = [];
  const add = (c: ClubState, p0: LeaguePlayer, d0: Dev, rid: string, rnd: () => number): void => {
    let p = p0;
    // Market leagues: an entry deal is never under the league minimum of the coming season.
    if (st.market !== undefined) p = { ...p, contract: flatContract(next, R.contract.years, Math.max(R.contract.capHit, minimumHit(nextUpper(st))), 'RFA') };
    const d = { ...d0 };
    p = takeHabits(p, d, pool, rnd);
    // His habits were taken for his potential overall: they are his own until he grows past it.
    if (p.position !== 'G') d.habits = ownHabits(p, potentialOverall(p, d));
    dev[rid] = d;
    byId.set(c.id, { ...c, players: [...c.players, p] });
    if (p.contract !== null) agreements.push({ id: p.id, team: c.id, season: next, years: p.contract.years.length, capHit: p.contract.capHit });
    rookies.push({ id: rid, name: p.name, club: c.id, age: p.age, position: p.position, overall: p.overall });
  };
  const arriveOne = (c: ClubState, pr: Prospect): void => {
    waiting = waiting.filter((q) => q.id !== pr.id);
    arrivedOn.set(c.id, (arrivedOn.get(c.id) ?? 0) + 1);
    const p = arrive(pr, c, next, st.seed);
    add(c, p, arrivalDev(p, pr, st.seed), pr.id, streamOf(st.seed, pr.id, `rookie-habits:${st.season}`));
  };
  const bestOf = (club: string, g: 'F' | 'D' | 'G', least: number): Prospect | undefined =>
    waiting.filter((q) => q.club === club && groupKey(q) === g && q.level >= least).sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1))[0];
  for (let guard = 0; guard < 100; guard++) {
    let any = false;
    for (const id of order) {
      const c = byId.get(id)!;
      const { miss } = shortOf(c);
      if (miss.G + miss.D + miss.F === 0) continue;
      any = true;
      const group = (['G', 'D', 'F'] as const).reduce((best, g) => (miss[g] > miss[best] ? g : best), 'G' as 'G' | 'D' | 'F');
      const own = bestOf(id, group, A.floor);
      if (own !== undefined) { arriveOne(c, own); continue; }
      const position = POSITIONS_OF[group].reduce((best, pos) => (c.players.filter((p) => p.position === pos).length < c.players.filter((p) => p.position === best).length ? pos : best));
      n++;
      const rid = `r${year}-${n}`;
      const rnd = streamOf(st.seed, rid, `rookie:${st.season}`);
      const level = rookieLevel(rnd);
      let p = makeRookie(rnd, c.id, position, level, rid, next, taken);
      // His fighting before his dev is made: `pot` is built from the attributes as they stand.
      p = takeFighting(p, streamOf(st.seed, rid, `rookie-fighting:${st.season}`));
      const used = new Set(c.players.map((q) => q.number));
      p = { ...p, number: drawNumber(streamOf(st.seed, rid, `number:${st.season}`), position, used) };
      taken.add(p.name);
      add(c, p, makeDev(p, st.seed, R.ceiling), rid, streamOf(st.seed, rid, `rookie-habits:${st.season}`));
    }
    if (!any) break;
  }
  // Merit: a prospect who would take a dressed man's place, only when the group can still end at its cap by releasing men who did not arrive this summer and are worse than he is.
  const canEndAtCap = (c: ClubState, g: 'F' | 'D' | 'G', level: number): boolean => {
    const excess = c.players.filter((p) => groupKey(p) === g).length + 1 - (R.minimum[g] + A.over[g]);
    if (excess <= 0) return true;
    const arrived = new Set(rookies.map((r) => r.id));
    return c.players.filter((p) => groupKey(p) === g && !arrived.has(p.id) && p.overall < level).length >= excess;
  };
  if (waiting.length > 0) for (const id of order) {
    for (let k = arrivedOn.get(id) ?? 0; k < A.maxPerTeam; k++) {
      const c = byId.get(id)!;
      const weakest = dressedOverall(c);
      let pick: Prospect | undefined;
      for (const g of ['F', 'D', 'G'] as const) {
        const w = weakest[g][TUNING.dress[g === 'F' ? 'forwards' : g === 'D' ? 'defence' : 'goalies'] - 1];
        if (w === undefined) continue;
        const q = bestOf(id, g, w + A.margin);
        if (q !== undefined && !canEndAtCap(c, g, q.level)) continue;
        if (q !== undefined && (pick === undefined || q.level > pick.level)) pick = q;
      }
      if (pick === undefined) break;
      // Market leagues: a man beyond the roster minimum is signed only when the team can afford him under next season's limit.
      if (st.market !== undefined) {
        const room = nextUpper(st) - c.players.reduce((a, p) => a + (p.contract?.capHit ?? 0), 0) - (c.deadMoney ?? []).filter((x) => x.through >= next).reduce((a, x) => a + x.hit, 0);
        if (room < Math.max(R.contract.capHit, minimumHit(nextUpper(st)))) break;
      }
      arriveOne(c, pick);
    }
  }
  const added = new Set(rookies.map((r) => r.id));
  // Release: with prospects in the league, the weakest men (not this summer's) of any group over its minimum plus its `over`.
  const before = [...byId.values()];
  const released: OffseasonPlayer[] = [];
  const holes: string[] = [];
  const names = new Map(before.flatMap((c) => c.players.map((p) => [p.id, p.name] as const)));
  if (st.prospects !== undefined) for (const id of order) {
    const c = byId.get(id)!;
    const groups = ['F', 'D', 'G'] as const;
    const gone = new Set<string>();
    for (const g of groups) {
      const mine = c.players.filter((p) => groupKey(p) === g);
      const cap = R.minimum[g] + A.over[g];
      const out = mine.filter((p) => !added.has(p.id)).sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1));
      for (let i = 0; mine.length - i > cap && i < out.length; i++) {
        gone.add(out[i]!.id);
        released.push(leaver(st, out[i]!, id));
      }
    }
    if (gone.size === 0) continue;
    const r = without(c, gone, (pid) => names.get(pid) ?? pid, 'released');
    if (id === st.userClub) holes.push(...r.holes);
    byId.set(id, r.club);
  }
  st.clubs = st.clubs.map((c) => byId.get(c.id)!);
  st.dev = dev;
  if (st.prospects !== undefined) st.prospects = waiting;
  if (released.length > 0) {
    if (st.market === undefined) archive(st, released, before, 'released');
    else {
      // Market leagues: a man an arrival pushes out joins the pool (his records stay).
      const gone = new Map(before.flatMap((c) => c.players.filter((p) => released.some((r) => r.id === p.id)).map((p) => [p.id, p] as const)));
      const upper = nextUpper(st);
      const pool: FreeAgent[] = [...(st.freeAgents ?? [])];
      for (const r of released) {
        const { expiring: _x, ...p } = gone.get(r.id)!;
        pool.push({ player: p, from: r.club, ask: askOf(p, st, upper, false), day: 11 });
      }
      st.freeAgents = pool;
      // He was not signed in the end.
      const out = new Set(released.map((r) => r.id));
      st.market = { ...st.market, signed: st.market.signed.filter((x) => !out.has(x.id)) };
    }
  }
  if (agreements.length) st.contractHistory = [...(st.contractHistory ?? []), ...agreements];
  return { rookies, released, added, holes };
}

/**
 * The user's club's five biggest risers and fallers in overall over the summer (only men whose whole-number overall, as
 * the page shows it, moved: they are picked before the cut to five, so five show when five moved).
 */
function movers(st: LeagueState): { risers: Mover[]; fallers: Mover[] } {
  const club = st.clubs.find((c) => c.id === st.userClub)!;
  const all = club.players
    .map((p) => ({ id: p.id, name: p.name, from: st.trend!.overall[p.id] ?? p.overall, to: p.overall }))
    .sort((a, b) => (b.to - b.from) - (a.to - a.from) || (a.id < b.id ? -1 : 1));
  return { risers: all.filter((m) => Math.round(m.to) > Math.round(m.from)).slice(0, 5), fallers: all.filter((m) => Math.round(m.to) < Math.round(m.from)).reverse().slice(0, 5) };
}

/**
 * `shown` for next season: made again for everyone with last season's as `prev` (a tier moves at most one rung), on the man
 * as he will be then (a year older, so a man who turns his lock age is locked), from the next label's stream.
 */
/** (Career games come from `gamesBefore`, already holding the season just played.) */
function shownNext(st: LeagueState, rookies: ReadonlySet<string>): LeagueState['shown'] {
  const next = nextSeasonLabel(st.season);
  const out: LeagueState['shown'] = {};
  for (const c of st.clubs) for (const p of c.players) {
    const d = st.dev[p.id];
    if (d !== undefined) out[p.id] = showPotential(rookies.has(p.id) ? p : { ...p, age: p.age + 1 }, d, st.gamesBefore[p.id] ?? 0, st.seed, next, st.shown[p.id]);
  }
  return out;
}

/** The season's lines join `careers`, and its regular sums join `careerBase` (before anyone retires: the books still hold everyone). Replaces both, never mutates. */
function addCareers(st: LeagueState): void {
  const lines = seasonLines(st);
  const careers: Record<string, CareerBook> = { ...st.careers };
  for (const [id, l] of Object.entries(lines)) {
    const old = careers[id];
    careers[id] = { r: [...(old?.r ?? []), ...l.r], p: [...(old?.p ?? []), ...l.p] };
  }
  const base: Record<string, number[]> = { ...st.careerBase };
  const gone = new Set(st.clubs.flatMap((c) => c.players.map((p) => p.id)));
  for (const c of st.clubs) for (const p of c.players) if (base[p.id] === undefined) base[p.id] = [0, 0, 0];
  for (const [id, l] of Object.entries(lines)) {
    if (!gone.has(id) || !l.r.length) continue;
    const b = base[id] ?? [0, 0, 0], r = l.r[0]!;
    base[id] = [b[0]! + r[2]!, b[1]! + r[3]!, b[2]! + (st.stats.regular.goalies[id] !== undefined ? r[8]! : r[4]!)];
  }
  const splits = { ...st.careerSplits };
  for (const [id, l] of Object.entries(seasonSplits(st))) splits[id] = [...(splits[id] ?? []), ...l];
  st.careers = careers; st.careerBase = base;
  if (Object.keys(splits).length > 0) st.careerSplits = splits;
  const deep = Object.entries(depthLines(st, firstYear(st.season)));
  if (deep.length > 0) {
    const all = { ...st.careerDepth };
    for (const [id, l] of deep) all[id] = [...(all[id] ?? []), l];
    st.careerDepth = all;
  }
}

/** A market league's summer opens: the men still in the pool leave the league unsigned (their per-id records go like a retired man's); dead money that ended is dropped. */
function leavePool(st: LeagueState): void {
  const pool = st.freeAgents ?? [];
  if (pool.length > 0) {
    const gone = pool.map((f) => leaver(st, f.player, f.from ?? ''));
    archive(st, gone, [], 'unsigned', pool.map((f) => f.player));
    st.freeAgents = [];
  }
  const next = nextSeasonLabel(st.season);
  st.clubs = st.clubs.map((c) => (c.deadMoney === undefined ? c : { ...c, deadMoney: c.deadMoney.filter((d) => d.through >= next) }));
}

/**
 * After the final: the summer, up to the re-signings (history entry, awards, careers, summer growth, retirements, contracts), then the draft opens:
 * the lottery and the order. A league with no prospects has no draft: the rest of the summer follows at once. Idempotent once `offseason` is set.
 */
export function openSummer(state: LeagueState, opts?: { staff?: boolean }): LeagueState {
  if (!state.growth) throw new Error('growth is off: there is no off-season');
  if (state.offseason !== null) return state;
  if (state.phase !== 'done' || state.playoffs === null || state.playoffs.champion === null) throw new Error('the season is not over: play the final first');
  const st: LeagueState = { ...state, clubs: state.clubs.slice(), history: state.history.slice() };
  if (st.market !== undefined) leavePool(st);
  const entry = historyEntry(st);
  const awards = seasonAwards(st);
  addCareers(st);
  summerGrowth(st);
  st.dev = shiftPotential(st.clubs, st.dev, st.stats, st.seed, st.season);
  const { retired, holes } = retire(st);
  entry.retired = retired.map((r) => r.name);
  const summary: OffseasonSummary = {
    season: st.season, next: nextSeasonLabel(st.season), champion: entry.champion, finalist: entry.finalist,
    retired, risers: [], fallers: [], rookies: [], resigned: [], holes,
  };
  summary.resigned = rollContracts(st);
  // Without the market these renewals bypass signTo.
  if (summary.resigned.length) {
    st.contractHistory = [...(st.contractHistory ?? []), ...summary.resigned.map(({ id, club, years, capHit }) =>
      ({ id, team: club, years, capHit, season: summary.next }))];
  }
  if (st.market !== undefined) st.market = { ...st.market, step: 'season', day: 0, bids: [], offers: [], signed: [], talks: [], unqualified: [], directions: directionsOf(st) };
  st.history.push(entry);
  summary.awards = awards;
  st.awards = [...(st.awards ?? []), awards];
  st.offseason = summary;
  if (st.prospects === undefined) return st.market !== undefined ? openResign(st) : completeSummer(st);
  // Trades (leagues made with them): the day the draft opens is a day of trades, once (the summer opens once; a pick is not a day).
  const drafting = openDraft(st);
  return drafting.trade === undefined ? drafting : tradeDay(drafting, opts);
}

/**
 * The rest of the summer, once the draft is over (or at once with no draft): prospects grow and some are released, new players are signed, the caps are
 * settled, the user's risers and fallers, career games and shown potential for next season. `draft.done` is set. Throws while the draft has picks to make;
 * a summer already finished (the draft done, or no draft at all: `openSummer` finishes that one itself) is returned as it is.
 */
export function finishSummer(state: LeagueState): LeagueState {
  if (state.offseason === null) throw new Error('the season has not been closed: call openSummer first');
  const d = state.draft;
  if (d === undefined || d === null || d.done) return state;
  if (d.at < d.picks.length) throw new Error(`the draft has ${d.picks.length - d.at} picks still to make`);
  // A market league: the draft's end opens the re-signing window (the summer finishes when the market does).
  if (state.market !== undefined) return state.market.step === 'season' ? openResign(rollPicks(state)) : state;
  return completeSummer(state);
}

/** `starred` keeps only ids of prospects still held (one who arrived, was released from the pool or left with his class is dropped). */
function dropStarred(st: LeagueState): void {
  if (st.starred === undefined) return;
  const held = new Set((st.prospects ?? []).map((p) => p.id));
  st.starred = st.starred.filter((id) => held.has(id));
}

export function completeSummer(state: LeagueState): LeagueState {
  const st: LeagueState = { ...state, clubs: state.clubs.slice(), careerBase: { ...state.careerBase } };
  if (st.prospects !== undefined) st.prospects = growProspects(st);
  const summary: OffseasonSummary = { ...state.offseason! };
  const signed = signNew(st, summary.retired.map((r) => r.name));
  summary.rookies = signed.rookies;
  if (signed.released.length > 0) {
    summary.released = signed.released;
    // The re-signing list was made before the draft: a man released since is not on it.
    const gone = new Set(signed.released.map((r) => r.id));
    summary.resigned = summary.resigned.filter((x) => !gone.has(x.id));
  }
  if (state.draft !== undefined && state.draft !== null) {
    const held = new Map((state.prospects ?? []).map((q) => [q.id, q] as const));
    summary.drafted = state.draft.picks.filter((k) => k.club === st.userClub && k.prospect !== null && held.has(k.prospect))
      .map((k) => { const q = held.get(k.prospect!)!; return { id: q.id, name: q.name, position: q.position, round: k.round, overall: k.overall }; });
  }
  summary.holes = [...summary.holes, ...signed.holes];
  settleCaps(st);
  const { risers, fallers } = movers(st);
  summary.risers = risers; summary.fallers = fallers;
  st.offseason = summary;
  // The season just played joins every man's career games (a retired man is gone, a rookie starts at 0).
  const before: Record<string, number> = {};
  for (const c of st.clubs) for (const p of c.players) before[p.id] = signed.added.has(p.id) ? 0 : gamesOf(p, st.stats, st.gamesBefore[p.id]);
  for (const f of st.freeAgents ?? []) before[f.player.id] = gamesOf(f.player, st.stats, st.gamesBefore[f.player.id]);
  for (const id of signed.added) st.careerBase![id] = [0, 0, 0];
  st.gamesBefore = before;
  dropStarred(st);
  dropGone(st);
  st.shown = shownNext(st, signed.added);
  // A man in the free-agent pool counts as in the league: his shown potential is made again like a rostered man's.
  for (const f of st.freeAgents ?? []) {
    const d = st.dev[f.player.id];
    if (d !== undefined) st.shown[f.player.id] = showPotential({ ...f.player, age: f.player.age + 1 }, d, st.gamesBefore[f.player.id] ?? 0, st.seed, nextSeasonLabel(st.season), state.shown[f.player.id]);
  }
  if (st.draft !== undefined && st.draft !== null) st.draft = { ...st.draft, done: true };
  return st;
}

/** After the final: the whole summer, the staff making the user's picks. A summer opened and not finished (the draft open) is finished the same way; a finished one is returned as it is. */
export function closeSeason(state: LeagueState): LeagueState {
  if (!state.growth) throw new Error('growth is off: there is no off-season');
  const open = state.offseason !== null ? state : openSummer(state, { staff: true });
  if (open.market !== undefined) {
    if (open.market.step === 'done') return open;
    const drafted = open.draft === undefined || open.draft === null ? open : draftSim(setDraftAuto(open, true), 'end');
    return marketSim(drafted, { staff: true });
  }
  const d = open.draft;
  if (open === state && (d === undefined || d === null || d.done)) return state;
  return draftSim(setDraftAuto(open, true), 'end');
}

/** Keep the identity behind each reserve's career lines before the season's
 * recall pool is cleared. A dressed backup can finish the year without playing. */
function alumniAfterRecalls(st: LeagueState): LeagueState['alumni'] {
  if (!st.health) return st.alumni;
  const played: Record<string, Alumnus> = {};
  for (const [club, pool] of Object.entries(st.health.reserves)) {
    for (const p of pool) {
      if (st.alumni?.[p.id]) continue;
      const group = p.position === 'G' ? 'goalies' : 'skaters';
      const appeared = [st.stats.regular, st.stats.playoffs].some(book => {
        const line = book[group][p.id];
        return line?.club === club && line.gp > 0;
      });
      if (appeared) played[p.id] = { name: p.name, position: p.position, nhlId: p.nhlId, club, last: st.season, left: 'reserve' };
    }
  }
  return Object.keys(played).length ? { ...st.alumni, ...played } : st.alumni;
}

/**
 * From a closed season: everyone a year older (the summer's rookies are not: they are signed for the coming season at
 * 19 to 23), books and records cleared, a new 84-game schedule starting 7 October of the new year with ids that start with
 * the year, the label a year on. The owner's lines stay; each slot a retirement emptied is a news line on his team.
 */
export function startNextSeason(input: LeagueState): LeagueState {
  if (!input.growth) throw new Error('growth is off: there is no off-season');
  // A draft still open is finished by the staff.
  let state = input.draft !== undefined && input.draft !== null && !input.draft.done ? draftSim(setDraftAuto(input, true), 'end') : input;
  // A market league: a market not done is finished by the staff.
  if (state.market !== undefined && state.offseason !== null && state.market.step !== 'done') state = marketSim(state, state.market.auto ? { staff: true } : undefined);
  if (state.market !== undefined && state.offseason !== null) {
    const problems = marketProblems(state);
    if (problems.length > 0) throw new Error('The team cannot start the season: ' + problems.join('; '));
  }
  const o = state.offseason;
  if (o === null) throw new Error('the season has not been closed: call closeSeason first');
  const year = firstYear(o.next);
  const start = `${year}-10-07`;
  const rookies = new Set(o.rookies.map((r) => r.id));
  const clubs = state.clubs.map((c) => ({ ...c, players: c.players.map((p) => (rookies.has(p.id) ? p : agePlayer(state.seed, p))) }));
  const market = state.market === undefined ? undefined : { ...state.market, before: bigOnes(state.market.signed).sort(bySigning).slice(0, 10), step: 'season' as const, day: 0, bids: [], offers: [], signed: [], talks: [], unqualified: [] };
  if (market !== undefined) delete market.ahead;
  // Offers to the GM are counted in the summer's days: none carries into the season.
  const trade = state.trade === undefined ? undefined : { ...state.trade, offers: [], refused: { day: -1, keys: [] } };
  const pool = state.freeAgents === undefined ? undefined : state.freeAgents.map((f) => ({ ...f, player: agePlayer(state.seed, f.player) }));
  const schedule = generateSchedule(clubs, mix32(state.seed ^ year), 84, { start }).map((g) => ({ ...g, id: `${year}-${g.id}` }));
  const records: LeagueState['records'] = {};
  for (const c of clubs) records[c.id] = emptyRecord();
  const alumni = alumniAfterRecalls(state);
  // Prospects: the class just drafted that nobody holds is dropped, the next class is made; ages follow from the birth dates.
  let prospects = state.prospects;
  if (prospects !== undefined) {
    const kept = prospects.filter((p) => !(p.year === year && p.club === null));
    const moved = refreshPlaces(kept, o.next, clubs);
    prospects = [...moved, ...makeClass(state.seed, year + 1, undefined, takenNames({ clubs, alumni, prospects: moved }), classLift(state, year + 1))];
  }
  const { draft: _draft, seenIn: _seen, ...rest } = state;
  const starred = rest.starred === undefined || prospects === undefined ? undefined : rest.starred.filter((id) => prospects!.some((p) => p.id === id));
  const next: LeagueState = {
    ...rest,
    ...keepYear(state),
    ...(alumni ? { alumni } : {}),
    ...(state.health ? { health: nextHealth(state, start) } : {}),
    ...(prospects !== undefined ? { prospects } : {}),
    ...(starred !== undefined ? { starred } : {}),
    ...(market !== undefined ? { market } : {}),
    ...(trade !== undefined ? { trade } : {}),
    ...(pool !== undefined ? { freeAgents: pool } : {}),
    season: o.next, start, day: 0, clubs, schedule, results: {}, playoffs: null, phase: 'regular',
    news: o.holes.map((text) => ({ day: 0, date: start, kind: 'lineup' as const, text, club: state.userClub })),
    records, stats: { regular: emptyBook(), playoffs: emptyBook() },
    trend: null, offseason: null,
  };
  if (next.health) for (const team of next.clubs) prepareReserves(next, team);
  // Old summer saves can still supply a playoff debut just before the books
  // are cleared. Never count it in regular-season milestones.
  const needsRecovery = (id: string) => !state.careers?.[id]?.p.some(row => row[0] === year - 1);
  const { regular, playoffs } = state.stats;
  if (state.careers && (Object.keys(playoffs.skaters).some(id => !regular.skaters[id]?.gp && needsRecovery(id))
      || Object.keys(playoffs.goalies).some(id => !regular.goalies[id]?.gp && needsRecovery(id)))) {
    const missing = Object.entries(seasonLines(state)).filter(([id, b]) =>
      !b.r.length && b.p.length && needsRecovery(id));
    if (missing.length) {
      next.careers = { ...state.careers };
      for (const [id, b] of missing) {
        const old = state.careers[id];
        next.careers[id] = { r: old?.r ?? [], p: [...(old?.p ?? []), ...b.p] };
      }
    }
  }
  if (next.talk?.roles) {
    const roles = carryRoles(next, year);
    next.talk = { ...next.talk, roles };
  }
  // The viewings of a class member nobody picked (gone with the class) are dropped; this season's month-by-month marks start empty.
  dropGone(next);
  return handInLists(peopleNewSeason(next));
}
