/**
 * What is really going on with one of the GM's men: his ice, his scoring, the team's run, his deal and his name in trades, all read from the season as it was played. And what he makes of it, by who he
 * is. Nothing here is stored, and nothing here is shown as a number.
 */
import { coachSetup } from './coach';
import { injuryFor } from './injuries';
import { availableTeam } from './medical-roster';
import { plannedTeam } from './people-coach';
import { personalityOf } from './makeup';
import { arrivalDay } from './role-transfers';
import { standingWith, todayOf } from './talk';
import { TUNING } from './tuning';
import { marketHit } from './value';
import { upperFor } from './market';
import type { LeaguePlayer, LeagueState } from './types';
import { addDays, dayNumber } from './util';

const P = TUNING.people;
const clamp = (x: number, lo = -1, hi = 1): number => Math.max(lo, Math.min(hi, x));
const mean = (v: readonly number[]): number => (v.length === 0 ? 0 : v.reduce((a, b) => a + b, 0) / v.length);

/** One of the team's games, from his side: whether he dressed, whether he was hurt, and what he did. */
export type Night = { game: string; day: number; date: string; opponent: string; won: boolean; dressed: boolean; hurt: boolean; toi: number; goals: number; assists: number; shotsAgainst: number; saves: number; started: boolean };
export type Situation = {
  man: LeaguePlayer; goalie: boolean;
  /** The team's games since he came, oldest first. */
  nights: Night[];
  games: number; goals: number; assists: number;
  /** Minutes a night: his last five, the ones before them (null: too few to say), and what the men around his level here get. */
  ice: number | null; iceBefore: number | null; fair: number | null;
  /** Healthy and not dressed: in a row now, and of the last ten. */
  sat: number; sat10: number;
  /** Nights dressed since his last point; points in his last five; a goalie's save share in his last five and before. */
  dry: number; hot: number; saves: number | null; savesBefore: number | null;
  /** The team's last ten and the run it is on (losses negative). */
  last10: { w: number; l: number; ot: number }; run: number;
  /** His line or pair tonight (1 is the first); null when he would not dress. */
  unit: number | null; mates: string[];
  /** One of the men a team carries to fill in: he knows it. */
  extra: boolean;
  lastYear: boolean; underpaid: number; onBlock: boolean; askedToWaive: boolean; hurt: boolean;
  /** Days since he came, when he came this season. */
  since: number | null;
};

const mine = (st: LeagueState) => st.clubs.find((c) => c.id === st.userClub)!;
export const manOf = (st: LeagueState, id: string): LeaguePlayer | undefined => mine(st).players.find((p) => p.id === id);
const lastWord = (name: string): string => name.slice(name.lastIndexOf(' ') + 1);
const isD = (p: { position: string }): boolean => p.position === 'LD' || p.position === 'RD';

type Book = { slots: { game: string; day: number; date: string; opponent: string; won: boolean; ot: boolean }[]; rows: Map<string, Map<string, { toi: number; g: number; a: number; sa: number; sv: number; start: boolean }>>; hurt: Set<string> };
let held: { results: LeagueState['results']; count: number; season: string; team: string; seed: number; cases: unknown; book: Book } | null = null;

/** The team's games of the season as played, by man. Read once for a state of the results. */
function bookOf(st: LeagueState): Book {
  const slots = st.schedule.filter((s) => (s.home === st.userClub || s.away === st.userClub) && st.results[s.id] !== undefined).sort((a, b) => a.day - b.day);
  const last = slots[slots.length - 1];
  if (held !== null && held.results === st.results && held.count === slots.length && held.season === st.season && held.team === st.userClub && held.seed === st.seed && held.cases === st.health?.cases
    && held.book.slots[held.book.slots.length - 1]?.game === last?.id) return held.book;
  const book: Book = { slots: [], rows: new Map(), hurt: new Set() };
  for (const s of slots) {
    const game = st.results[s.id]!, box = game.result, side = s.home === st.userClub ? 'home' : 'away', other = side === 'home' ? s.away : s.home;
    book.slots.push({ game: s.id, day: s.day, date: s.date, opponent: lastWord(st.clubs.find((c) => c.id === other)?.name ?? other), won: box.winner === side, ot: box.decidedIn !== 'regulation' });
    const put = (id: string, v: { toi: number; g: number; a: number; sa: number; sv: number; start: boolean }): void => { let m = book.rows.get(id); if (m === undefined) book.rows.set(id, (m = new Map())); m.set(s.id, v); };
    if (game.trimmed === true || !('skaters' in box)) continue;
    for (const l of box.skaters) if (l.side === side && l.toi > 0) put(l.id, { toi: l.toi, g: l.goals, a: l.assists, sa: 0, sv: 0, start: false });
    for (const l of box.goalies) if (l.side === side) put(l.id, { toi: l.toi, g: 0, a: 0, sa: l.shotsAgainst, sv: l.saves, start: l.relief !== true && l.toi > 0 });
  }
  for (const c of st.health?.cases ?? []) for (const g of c.missed) book.hurt.add(`${c.id}|${g}`);
  held = { results: st.results, count: slots.length, season: st.season, team: st.userClub, seed: st.seed, cases: st.health?.cases, book };
  return book;
}

/** The team's nights since he came, from his side. */
export function nightsOf(st: LeagueState, man: LeaguePlayer): Night[] {
  const book = bookOf(st), rows = book.rows.get(man.id), came = arrivalDay(st, man);
  return book.slots.filter((s) => s.day >= came || rows?.has(s.game) === true).map((s) => {
    const r = rows?.get(s.game);
    return {
      game: s.game, day: s.day, date: s.date, opponent: s.opponent, won: s.won, dressed: r !== undefined, hurt: r === undefined && book.hurt.has(`${man.id}|${s.game}`),
      toi: r?.toi ?? 0, goals: r?.g ?? 0, assists: r?.a ?? 0, shotsAgainst: r?.sa ?? 0, saves: r?.sv ?? 0, started: r?.start ?? false,
    };
  });
}

/** What the men of his level here get: the minutes of the man who is as high in ice time as he is in ability, among the healthy men of his kind. */
function fairIce(st: LeagueState, man: LeaguePlayer): number | null {
  const book = bookOf(st), recent = new Set(book.slots.slice(-10).map((s) => s.game));
  const kind = mine(st).players.filter((p) => p.position !== 'G' && isD(p) === isD(man) && !injuryFor(st, p.id));
  const ice = kind.map((p) => mean([...(book.rows.get(p.id) ?? [])].filter(([g]) => recent.has(g)).map(([, r]) => r.toi / 60))).filter((x) => x > 0).sort((a, b) => b - a);
  const place = kind.filter((p) => p.overall > man.overall).length;
  return ice.length < (isD(man) ? 6 : 9) ? null : ice[Math.min(place, ice.length - 1)]!;
}

let lined: { st: LeagueState; team: unknown; plans: unknown; lines: ReturnType<typeof coachSetup>['lines'] } | null = null;
/** The lines as the coach has them tonight, with what he has agreed to. */
export function linesOf(st: LeagueState): ReturnType<typeof coachSetup>['lines'] {
  const team = mine(st), plans = st.talk?.people?.plans;
  if (lined === null || lined.st !== st || lined.team !== team || lined.plans !== plans) lined = { st, team, plans, lines: coachSetup(plannedTeam(st, availableTeam(st, team)), { backToBack: false, gameSeed: 0 }).lines };
  return lined.lines;
}
/** The team's games played so far this season, the playoffs with them. */
export const gamesPlayed = (st: LeagueState): number => st.schedule.reduce((n, s) => n + ((s.home === st.userClub || s.away === st.userClub) && st.results[s.id] !== undefined ? 1 : 0), 0);

/** Where he stands today; null for a man who is not the GM's. */
export function situationOf(st: LeagueState, id: string): Situation | null {
  const man = manOf(st, id);
  if (man === undefined) return null;
  const goalie = man.position === 'G', nights = nightsOf(st, man), book = bookOf(st);
  const played = nights.filter((n) => n.dressed && (!goalie || n.started)), able = nights.filter((n) => !n.hurt);
  let sat = 0;
  if (!goalie) for (let i = able.length - 1; i >= 0 && !able[i]!.dressed; i--) sat++;
  let dry = 0;
  for (let i = played.length - 1; i >= 0 && played[i]!.goals + played[i]!.assists === 0; i--) dry++;
  const five = played.slice(-5), before = played.slice(0, -5), share = (v: Night[]): number | null => { const sa = v.reduce((s, n) => s + n.shotsAgainst, 0); return sa === 0 ? null : v.reduce((s, n) => s + n.saves, 0) / sa; };
  const last10 = { w: 0, l: 0, ot: 0 };
  for (const s of book.slots.slice(-10)) if (s.won) last10.w++; else if (s.ot) last10.ot++; else last10.l++;
  let run = 0;
  for (let i = book.slots.length - 1; i >= 0; i--) { const w = book.slots[i]!.won; if (run === 0) run = w ? 1 : -1; else if (w === run > 0) run += w ? 1 : -1; else break; }
  const setup = linesOf(st), units: string[][] = isD(man) ? setup.defence : setup.forwards, at = units.findIndex((u) => u.includes(id));
  const above = mine(st).players.filter((p) => p.position !== 'G' && p.id !== id && isD(p) === isD(man) && p.overall > man.overall && !injuryFor(st, p.id)).length;
  const got = st.trade?.got?.[id], contract = man.contract, today = dayNumber(todayOf(st));
  const market = contract === null ? 0 : marketHit(man, st, upperFor(st), contract.expiry === 'RFA');
  return {
    man, goalie, nights, games: played.length, goals: played.reduce((s, n) => s + n.goals, 0), assists: played.reduce((s, n) => s + n.assists, 0),
    ice: goalie || five.length < 3 ? null : mean(five.map((n) => n.toi / 60)), iceBefore: goalie || before.length < 5 ? null : mean(before.map((n) => n.toi / 60)), fair: goalie ? null : fairIce(st, man),
    sat, sat10: goalie ? 0 : able.slice(-10).filter((n) => !n.dressed).length, dry: goalie ? 0 : dry, hot: goalie ? 0 : five.reduce((s, n) => s + n.goals + n.assists, 0),
    saves: goalie && five.length >= 3 ? share(five) : null, savesBefore: goalie && before.length >= 5 ? share(before) : null,
    last10, run, unit: goalie || at < 0 ? null : at + 1, mates: at < 0 ? [] : units[at]!.filter((x) => x !== id).map((x) => manOf(st, x)?.name ?? '').filter(Boolean),
    extra: !goalie && above >= (isD(man) ? 6 : 12),
    lastYear: contract !== null && (man.expiring === true || contract.through === st.season), underpaid: contract === null || market <= 0 ? 0 : clamp((market - contract.capHit) / market, 0, 1),
    onBlock: st.trade?.block.includes(id) ?? false, askedToWaive: st.trade?.asked?.some((a) => a.id === id && a.season === st.season) ?? false, hurt: injuryFor(st, id) !== undefined,
    since: got?.season === st.season ? today - dayNumber(addDays(st.start, got.day)) : null,
  };
}

/** What can be on his mind. */
export type Topic = 'sat' | 'ice' | 'slump' | 'losing' | 'trade' | 'contract' | 'pay' | 'gm' | 'hot' | 'winning' | 'fine' | 'hurt' | 'new';
/** `weight`: how much it matters to him (0 nothing, 1 all he thinks about); `good`: something he is glad of. */
export type Concern = { topic: Topic; weight: number; good: boolean };

/** What is on his mind, the most pressing first. Always one at least: he is fine. */
export function concernsOf(st: LeagueState, s: Situation): Concern[] {
  const me = personalityOf(st.seed, s.man.id), trust = standingWith(st, `player:${s.man.id}`), out: Concern[] = [];
  const add = (topic: Topic, weight: number, good = false): void => { if (weight > 0.08) out.push({ topic, weight: clamp(weight, 0, 1.4), good }); };
  const ego = 1 + 0.3 * clamp(me.ego, -2, 2), team = 1 + 0.3 * clamp(me.team, -2, 2), loyal = 1 + 0.3 * clamp(me.loyal, -2, 2);
  const vet = clamp((s.man.age - 24) / 10, 0, 1);
  if (s.hurt) add('hurt', 0.9);
  if (s.sat > 0) add('sat', Math.min(1, 0.22 + 0.13 * s.sat + 0.03 * s.sat10) * ego * (s.extra ? 0.45 : 1) * (0.75 + 0.5 * vet));
  if (s.ice !== null && s.games >= 8) {
    const drop = s.iceBefore === null ? 0 : s.iceBefore - s.ice, short = s.fair === null ? 0 : s.fair - s.ice;
    add('ice', (Math.max(0, drop - 0.8) * 0.17 + clamp(short - 1.2, 0, 3) * 0.15) * ego);
  }
  const scorer = !isD(s.man) && s.unit !== null && s.unit <= 2;
  if (!s.goalie && s.games >= 10 && s.dry >= (scorer ? 5 : isD(s.man) ? 14 : 10)) add('slump', (scorer ? 0.35 + 0.05 * (s.dry - 5) : 0.25 + 0.02 * (s.dry - 10)));
  if (s.saves !== null && s.saves < 0.885) add('slump', 0.4 + (0.885 - s.saves) * 8);
  else if (s.saves !== null && s.savesBefore !== null && s.games >= 15 && s.saves < 0.91 && s.savesBefore < 0.893) add('slump', 0.24);
  const lost = s.last10.l + s.last10.ot * 0.6;
  if (s.nights.length >= 8 && lost >= 5.5) add('losing', (lost - 5) * 0.17 * team * (0.7 + 0.6 * vet) + (s.run <= -4 ? 0.12 : 0));
  // A long year wears on them even in a week that went all right.
  else if (s.nights.length >= 25 && s.last10.w <= 5) { const won = s.nights.filter((n) => n.won).length / s.nights.length; if (won < 0.4) add('losing', (0.4 - won) * 2 * team); }
  if (s.onBlock || s.askedToWaive) add('trade', (s.askedToWaive ? 0.6 : 0.45) * loyal);
  const late = st.offseason !== null || st.day > P.contractFrom;
  if (s.lastYear && late) add('contract', (0.28 + (st.day > P.contractFrom + 50 ? 0.12 : 0)) * (0.7 + 0.6 * vet));
  if (s.underpaid > 0.4 && s.games >= 20 && s.man.age >= 25) add('pay', (s.underpaid - 0.3) * 0.7 * ego);
  // A word that was not kept, for as long as it still weighs on how he sees the GM.
  if (trust < -0.12 && (st.talk?.people?.promises.some((p) => p.id === s.man.id && p.outcome === 'broke') ?? false)) add('gm', -trust * 1.3);
  if (s.since !== null && s.since <= 21) add('new', 0.42);
  if (s.hot >= (isD(s.man) ? 4 : 5) || (s.saves !== null && s.saves >= 0.93)) add('hot', 0.3 + 0.05 * s.hot, true);
  if (s.last10.w >= 7) add('winning', (s.last10.w - 5) * 0.11 * team, true);
  out.push({ topic: 'fine', weight: 0.1, good: true });
  return out.sort((a, b) => b.weight - a.weight || (a.topic < b.topic ? -1 : 1));
}

/** How he feels about being here, -1 to 1: what bothers him against what he is glad of, and how the GM has treated him. Hidden. */
export function feelingOfMan(st: LeagueState, id: string): number {
  const s = situationOf(st, id);
  if (s === null) return 0;
  const me = personalityOf(st.seed, id);
  let sum = 0.1 + 0.08 * clamp(me.loyal, -2, 2);
  for (const c of concernsOf(st, s)) {
    if (c.topic === 'gm' || c.topic === 'fine' || c.topic === 'hurt' || c.topic === 'new') continue;
    sum += c.good ? 0.35 * c.weight : -0.55 * c.weight;
  }
  return clamp(sum + 0.6 * standingWith(st, `player:${id}`));
}
