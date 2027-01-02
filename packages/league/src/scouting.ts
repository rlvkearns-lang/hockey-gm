/**
 * The user's scouts and their viewings. A staff of seven (six regions and a head scout who works anywhere) is made once per league (`makeStaff`, stream `scouts`);
 * each monthly step `scoutMonth` spends every scout's viewings (`TUNING.scouting`): first the games a sent player is owed, then the team's own prospects in his region,
 * then the class. A viewing changes no game, rating or pick: it is only counted (`viewings` by scout, `seenIn` by month step) for the reports and for `lastGames`' marks.
 * A scout's `ability`, `leaning` and `sure` stay in this package: a view carries `publicScout` only.
 */
import { gauss, streamOf } from './growth';
import { finishCheck } from './interview-check';
import { draftYear } from './draft';
import { displayLeague } from './places';
import { poolFor, drawNameFrom } from './names';
import { makeupOf } from './makeup';
import { starsOf } from './potential';
import { estimatedCeil, goalieSqueeze, prospectAge, publicRank, publicScore, roleOf, takenNames } from './prospects';
import { firstYear } from './labels';
import { gradeOfLeague } from './places';
import { TUNING } from './tuning';
import { monthGames } from './games';
import type { Focus, Leaning, LeagueState, Prospect, PublicScout, Region, Scout } from './types';
import { addDays } from './util';

const S = TUNING.scouting;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const sum = (v: readonly number[] | undefined): number => (v ?? []).reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------------------------------------------------
// Regions

const REGION_OF_NAME: Record<string, Exclude<Region, 'any'>> = {
  WHL: 'west', BCHL: 'west', AJHL: 'west', MJHL: 'west',
  OHL: 'ontario', OJHL: 'ontario', GOJHL: 'ontario', CCHL: 'ontario', GOHL: 'ontario',
  QMJHL: 'quebec',
  USHL: 'usa', NCAA: 'usa', NAHL: 'usa', USMAAAE: 'usa',
  SHL: 'nordic', Liiga: 'nordic', 'J20 Nationell': 'nordic', 'U20 SM-sarja': 'nordic', HockeyAllsvenskan: 'nordic', 'J18 Nationell': 'nordic', Mestis: 'nordic', Hockeyettan: 'nordic', 'Division 2': 'nordic', 'Metal Ligaen': 'nordic',
  KHL: 'east', VHL: 'east', MHL: 'east', Extraliga: 'east', 'U20 Extraliga': 'east', 'Slovak Extraliga': 'east', 'Slovak U20': 'east', NL: 'east', 'Elite Jr.': 'east', DEL: 'east', DNL: 'east',
  'Latvian Hockey League': 'east', 'Alps Hockey League': 'east',
};

/**
 * The region whose scout covers a league (a raw key or the name a person reads). The AHL and any league not listed are the head scout's (`any`).
 * (The brief's signature excludes `any`; it is returned here so that "the head scout covers it" is one rule, not a second function.)
 */
export function regionOfLeague(league: string): Region {
  const name = displayLeague(league);
  return REGION_OF_NAME[name] ?? (name.startsWith('USHS-') ? 'usa' : 'any');
}

// ---------------------------------------------------------------------------------------------------------------------
// The staff

const REGIONS: readonly Region[] = ['west', 'ontario', 'quebec', 'usa', 'nordic', 'east', 'any'];
const COUNTRY_OF: Record<Region, readonly string[]> = { west: ['CAN'], ontario: ['CAN'], quebec: ['CAN'], usa: ['USA'], nordic: ['SWE', 'FIN'], east: ['CZE', 'RUS'], any: ['CAN'] };

/** Seven scouts: one for each region and a head scout, with invented names not in `taken`; the same staff for the same seed. */
export function makeStaff(seed: number, taken: ReadonlySet<string>): Scout[] {
  const r = streamOf(seed, 'staff', 'scouts');
  const used = new Set(taken);
  return REGIONS.map((region, i) => {
    const codes = COUNTRY_OF[region];
    const name = drawNameFrom(r, poolFor(codes[Math.floor(r() * codes.length)]!), used);
    used.add(name);
    const ability = Math.round(clamp(S.ability.mean + S.ability.sd * gauss(r), S.ability.min, S.ability.max) * 100) / 100;
    const sure = Math.round(clamp(S.sure.mean + S.sure.sd * gauss(r), S.sure.min, S.sure.max) * 100) / 100;
    let x = r(), leaning: Leaning = 'none';
    for (const [k, share] of Object.entries(S.leanings)) { x -= share; if (x < 0) { leaning = k as Leaning; break; } }
    return { id: `scout${i + 1}`, name, region, ability, leaning, sure };
  });
}

/** A state that has prospects and no scouts gets a staff (made from its seed and the names in use); any other state is returned as it is. */
export function withScouts(st: LeagueState): LeagueState {
  if (st.prospects === undefined || st.scouts !== undefined) return st;
  return { ...st, scouts: makeStaff(st.seed, takenNames(st)) };
}

// ---------------------------------------------------------------------------------------------------------------------
// A month of viewings

/** The list without its trailing zeros (a save stays small). */
const trim = (v: number[]): number[] => { while (v.length > 0 && v[v.length - 1] === 0) v.pop(); return v; };

/** Calendar month (1 to 12) to month step: November is step 0, December 1, January 2, February 3, March 4, April 5 (the steps `prospectMonth` and `lastGames` use); any other month is null. */
const stepOfMonth = (calendarMonth: number): number | null => {
  const step = (calendarMonth + 1) % 12;
  return step <= 5 ? step : null;
};

/** The month step the state is being stepped in, from the step's day; null outside the six steps or before any step. */
function monthStep(st: LeagueState): number | null {
  return st.trend === null ? null : stepOfMonth(Number(addDays(st.start, st.trend.day).slice(5, 7)));
}

/** The letter a trip's focus teaches (a `potential` trip teaches none), and the fixed order the letters keep. */
const LETTER: Partial<Record<Focus, string>> = { type: 't', game: 'g', comp: 'c', character: 'h' };
const ORDER = 'tgch';

const weightOfRank = (rank: number): number => {
  const bands = Object.entries(S.topWeight).map(([to, w]) => [Number(to), w] as const).sort((a, b) => a[0] - b[0]);
  for (const [to, w] of bands) if (rank <= to) return w;
  return bands[bands.length - 1]![1];
};

/** The id of the scout a sent trip on this man belongs to (his region's scout, else the head scout), or null when no trip on him would be made (unknown, or held by another team). */
export function tripScout(st: LeagueState, prospectId: string): string | null {
  const p = (st.prospects ?? []).find((q) => q.id === prospectId), scouts = st.scouts ?? [];
  if (p === undefined || (p.club !== null && p.club !== st.userClub)) return null;
  const region = regionOfLeague(p.league);
  const own = scouts.find((s) => s.region === region) ?? scouts.find((s) => s.region === 'any');
  return own?.id ?? null;
}

/** The games a trip is owed in a month: `sentViews`, or the larger `potentialViews` for a Potential trip. */
export function tripGames(focus: Focus | null | undefined): number {
  return focus === 'potential' ? S.focus.potentialViews : S.sentViews;
}

/**
 * One monthly step of viewings: the new `viewings`, `seenIn` and `sent` (pure; nothing is changed in `st`). Each scout, in order: the games owed to players sent to his region
 * (a player sent to a league nobody covers goes to the head scout; one who is gone or held by a rival is dropped, one the scout had no room for waits a month); then, with auto
 * scouting on, `own` viewings of the team's own prospects in his region; then the rest of his month on the class, in his region (the head scout anywhere), drawn by public rank
 * band and doubled for a starred player; with auto scouting off only starred class members are watched. No player is watched more than `maxPerPlayerMonth` times a month.
 */
export function scoutMonth(st: LeagueState): Pick<LeagueState, 'viewings' | 'seenIn' | 'sent' | 'sentFor' | 'learned'> {
  const unchanged = { viewings: st.viewings, seenIn: st.seenIn, sent: st.sent, sentFor: st.sentFor, learned: st.learned };
  const m = monthStep(st);
  if (m === null || st.scouts === undefined || st.prospects === undefined) return unchanged;
  const scouts = st.scouts, auto = st.autoScout !== false, cap = S.maxPerPlayerMonth;
  const year = draftYear(st);
  const byId = new Map(st.prospects.map((p) => [p.id, p] as const));
  const members = st.prospects.filter((p) => p.club === null && p.year === year);
  const mine = st.prospects.filter((p) => p.club === st.userClub);
  const stars = new Set(st.starred ?? []);
  const rank = new Map(publicRank(st, year).map((id, i) => [id, i + 1] as const));
  const weight = (p: Prospect): number => weightOfRank(rank.get(p.id) ?? Infinity) * (stars.has(p.id) ? S.starBoost : 1);

  const month = new Map<string, number[]>();
  const total = (id: string): number => sum(month.get(id));
  const add = (id: string, i: number, n: number): void => { const v = month.get(id) ?? scouts.map(() => 0); v[i]! += n; month.set(id, v); };
  const waiting: string[] = [];
  const learned: Record<string, string> = { ...(st.learned ?? {}) };

  // The sends first, each to the scout of his league, so nobody's month is spent before the owed games are watched.
  const owed = new Map<number, string[]>();
  for (const id of st.sent ?? []) {
    const who = tripScout(st, id);
    if (who === null) continue;
    const i = scouts.findIndex((s) => s.id === who);
    owed.set(i, [...(owed.get(i) ?? []), id]);
  }
  scouts.forEach((scout, i) => {
    const r = streamOf(st.seed, `${st.season}:${m}:${scout.id}`, 'scouting:month');
    let left = S.perMonth;
    for (const id of owed.get(i) ?? []) {
      const potential = st.sentFor?.[id] === 'potential';
      const n = potential ? Math.min(tripGames('potential'), monthGames(byId.get(id)!), left) : Math.min(tripGames(st.sentFor?.[id]), cap - total(id), left);
      if (n <= 0) { waiting.push(id); continue; }
      add(id, i, n); left -= n;
      const letter = st.sentFor?.[id] === undefined ? undefined : LETTER[st.sentFor[id]!];
      if (letter !== undefined && !(learned[id] ?? '').includes(letter)) learned[id] = [...(learned[id] ?? '') + letter].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).join('');
    }
    const draw = (pool: readonly Prospect[], pick: (p: Prospect) => number, limit = Infinity): void => {
      if (left <= 0 || limit <= 0) return;
      // Rank and stars stay fixed for this draw. Only reaching the cap changes the pool.
      const open = pool.filter((p) => total(p.id) < cap);
      const w = open.map(pick);
      let all = sum(w);
      for (let made = 0; left > 0 && made < limit && open.length > 0; made++) {
        let x = r() * all, chosen = open[open.length - 1]!;
        for (let k = 0; k < open.length; k++) { x -= w[k]!; if (x < 0) { chosen = open[k]!; break; } }
        add(chosen.id, i, 1); left--;
        if (total(chosen.id) >= cap) {
          // The cap is per ID. Preserve order and re-sum in that order for seeded draws.
          for (let k = open.length - 1; k >= 0; k--) {
            if (open[k]!.id !== chosen.id) continue;
            open.splice(k, 1);
            w.splice(k, 1);
          }
          all = sum(w);
        }
      }
    };
    if (auto) {
      const ownHere = mine.filter((p) => regionOfLeague(p.league) === scout.region);
      draw(ownHere, () => 1, S.own);
    }
    const here = members.filter((p) => scout.region === 'any' || regionOfLeague(p.league) === scout.region);
    draw(auto ? here : here.filter((p) => stars.has(p.id)), weight);
  });

  const viewings = { ...(st.viewings ?? {}) }, seenIn = { ...(st.seenIn ?? {}) };
  for (const [id, c] of month) {
    const v = (viewings[id] ?? []).slice(), seen = (seenIn[id] ?? []).slice();
    scouts.forEach((_, i) => { v[i] = (v[i] ?? 0) + c[i]!; });
    while (seen.length < m) seen.push(0);
    seen[m] = (seen[m] ?? 0) + sum(c);
    viewings[id] = trim(v); seenIn[id] = trim(seen);
  }
  const sentFor = Object.fromEntries(waiting.filter((id) => st.sentFor?.[id] !== undefined).map((id) => [id, st.sentFor![id]!]));
  return {
    viewings, seenIn, sent: waiting.length > 0 ? waiting : undefined,
    sentFor: Object.keys(sentFor).length > 0 ? sentFor : undefined, learned: Object.keys(learned).length > 0 ? learned : undefined,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Commands and reads

/** Sends a scout to see a prospect: his region's scout watches him at least `sentViews` games next month. Throws `no such prospect` or `already sent`. */
export function sendScout(st: LeagueState, prospectId: string, focus?: Focus): LeagueState {
  if (!(st.prospects ?? []).some((p) => p.id === prospectId)) throw new Error('no such prospect');
  if ((st.sent ?? []).includes(prospectId)) throw new Error('already sent');
  return { ...st, sent: [...(st.sent ?? []), prospectId], ...(focus === undefined ? {} : { sentFor: { ...st.sentFor, [prospectId]: focus } }) };
}

/** Changes the focus of a pending trip, or clears it (a plain trip) with null. Throws `not sent`. */
export function setSendFocus(st: LeagueState, prospectId: string, focus: Focus | null): LeagueState {
  if (!(st.sent ?? []).includes(prospectId)) throw new Error('not sent');
  // A different assignment cannot later be reported as having checked the original question.
  const { sentFor: _f, ...rest } = focus === st.sentFor?.[prospectId] ? st : finishCheck(st, prospectId, true);
  const sentFor = { ...st.sentFor };
  if (focus === null) delete sentFor[prospectId]; else sentFor[prospectId] = focus;
  return Object.keys(sentFor).length > 0 ? { ...rest, sentFor } : rest;
}

/** Takes a pending trip off the list (and its focus). Throws `not sent`. */
export function cancelSend(st: LeagueState, prospectId: string): LeagueState {
  if (!(st.sent ?? []).includes(prospectId)) throw new Error('not sent');
  const { sent: _s, sentFor: _f, ...rest } = finishCheck(st, prospectId, true);
  const sent = (st.sent ?? []).filter((id) => id !== prospectId);
  const sentFor = Object.fromEntries(Object.entries(st.sentFor ?? {}).filter(([id]) => id !== prospectId));
  return { ...rest, ...(sent.length > 0 ? { sent } : {}), ...(Object.keys(sentFor).length > 0 ? { sentFor } : {}) };
}

/** Auto scouting on (the default: the field is absent) or off. */
export function setAutoScout(st: LeagueState, on: boolean): LeagueState {
  if (on) { const { autoScout: _a, ...rest } = st; return rest; }
  return { ...st, autoScout: false };
}

/** All the viewings of a prospect, every scout together. */
export const viewsOf = (st: LeagueState, prospectId: string): number => sum(st.viewings?.[prospectId]);

/** The scouts who watched him and how often each did. */
export function scoutsWhoSaw(st: LeagueState, prospectId: string): { scout: PublicScout; views: number }[] {
  const v = st.viewings?.[prospectId] ?? [];
  return (st.scouts ?? []).map((scout, i) => ({ scout: publicScout(scout), views: v[i] ?? 0 })).filter((x) => x.views > 0);
}

/** The only scout fields a view may carry. */
export const publicScout = (s: Scout): PublicScout => ({ id: s.id, name: s.name, region: s.region });

/**
 * Drops the viewings of anyone no longer in `st.prospects` (arrived, released or left with his class), and a send that can no longer be made. Works on a working copy (it
 * replaces the three fields, and removes one that ends up empty).
 */
export function dropGone(st: LeagueState): void {
  const held = new Map((st.prospects ?? []).map((p) => [p.id, p] as const));
  const prune = <T>(rec: Record<string, T> | undefined): Record<string, T> | undefined => {
    if (rec === undefined) return undefined;
    const out = Object.fromEntries(Object.entries(rec).filter(([id]) => held.has(id)));
    return Object.keys(out).length === 0 ? undefined : out;
  };
  const set = <K extends 'viewings' | 'seenIn' | 'learned'>(k: K, v: LeagueState[K]): void => { if (v === undefined) delete st[k]; else st[k] = v; };
  set('viewings', prune(st.viewings)); set('seenIn', prune(st.seenIn)); set('learned', prune(st.learned));
  if (st.looks !== undefined) {
    const looks = st.looks.filter((x) => held.has(x.id));
    if (looks.length === 0) delete st.looks; else st.looks = looks;
  }
  if (st.sent !== undefined) {
    const sent = st.sent.filter((id) => { const p = held.get(id); return p !== undefined && (p.club === null || p.club === st.userClub); });
    if (sent.length === 0) delete st.sent; else st.sent = sent;
  }
  if (st.voice?.said !== undefined) {
    const said = prune(st.voice.said);
    const { said: _s, ...rest } = st.voice;
    if (said !== undefined) st.voice = { ...rest, said };
    else if (Object.keys(rest).length === 0) delete st.voice; else st.voice = rest;
  }
  if (st.sentFor !== undefined) {
    const sentFor = Object.fromEntries(Object.entries(st.sentFor).filter(([id]) => (st.sent ?? []).includes(id)));
    if (Object.keys(sentFor).length === 0) delete st.sentFor; else st.sentFor = sentFor;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// What the staff knows

const R = S.read;
const LINE = TUNING.prospects.line;
const D = TUNING.draft;

export type StaffView =
  | { seen: number; scouted: false }
  | {
    seen: number; scouted: true;
    /** The staff's ordering score (for `packages/league` only: views drop it). */
    value: number; stars: number; role: string; now: number; range: [number, number]; sure: 'low' | 'medium' | 'high';
    ourRank: number; consensus: number; gem: 'boom' | 'ready' | 'sleeper' | 'late' | null; flag: 'overrated' | 'safe' | null;
  };

/** One scout's read of one prospect (hidden: stays in this package). */
export type ScoutRead = { scout: Scout; views: number; ceil: number; now: number; err: number; tilt: number };
/** The staff's read: the blend of the public estimate and every scout's read. */
export type StaffRead = { views: number; ceil: number; now: number; err: number; half: number; sure: 'low' | 'medium' | 'high'; reads: ScoutRead[]; pub: number };

const floorOf = (age: number): number => Math.max(R.floor.min, R.floor.at18 - R.floor.perYear * (age - 18));
/** A scout's error (points) after `views` viewings of a prospect of `age`. */
export const readError = (ability: number, views: number, age: number): number => Math.max(floorOf(age), R.base / Math.sqrt(1 + (ability * views) / R.k));

/** The region a prospect is from (where he is born: for a Canadian, where he plays); null for any other country. */
function homeRegion(p: Prospect): Region | null {
  switch (p.country) {
    case 'SWE': case 'FIN': return 'nordic';
    case 'CZE': case 'RUS': return 'east';
    case 'USA': return 'usa';
    case 'CAN': { const r = regionOfLeague(p.league); return r === 'west' || r === 'ontario' || r === 'quebec' ? r : null; }
    default: return null;
  }
}

/** How far a scout's leaning moves his read of this prospect (points, up to +-`tilt`). */
export function tiltOf(scout: Scout, p: Prospect, seed: number, season: string): number {
  switch (scout.leaning) {
    case 'size': return R.tilt * clamp(((p.height - R.size.from[0]) / R.size.full[0] + (p.weight - R.size.from[1]) / R.size.full[1]) / 2, 0, 1);
    case 'small': return p.height < R.small ? -R.tilt * Math.min(1, (R.small - p.height) / R.smallFull) : 0;
    case 'skill': { const m = makeupOf(p, seed); return m.primary === 'Playmaker' || m.primary === 'Sniper' ? R.tilt : m.secondary === 'Playmaker' || m.secondary === 'Sniper' ? R.tilt / 2 : 0; }
    case 'numbers': {
      const last = p.lines[p.lines.length - 1];
      if (p.position === 'G' || last === undefined || last[0] !== firstYear(season) || last[2] <= 0) return 0;
      const bench = LINE.ppg[gradeOfLeague(p.league)] * (p.position === 'LD' || p.position === 'RD' ? LINE.defence : 1);
      return R.tilt * clamp((((last[3] + last[4]) / last[2]) / bench - 1) / R.numbersFull, 0, 1);
    }
    case 'home': return homeRegion(p) === scout.region ? R.home : 0;
    default: return 0;
  }
}

/**
 * The staff's read of a prospect in `season`; null with no viewings. Each scout's read is the truth + his error x a draw of his own for the prospect (fixed: more
 * viewings only shrink it) + his leaning's tilt; the staff's ceiling is the mean of the public estimate and the reads weighted by 1/err^2. Pure.
 */
export function readOf(st: LeagueState, p: Prospect, season: string = st.season): StaffRead | null {
  const v = st.viewings?.[p.id];
  if (v === undefined || st.scouts === undefined) return null;
  const age = prospectAge(p, season);
  const pub = estimatedCeil(p, 'public', st.seed, season);
  const wPub = 1 / (R.publicSd * R.publicSd);
  let w = wPub, sum = wPub * pub.value, shown = 1 / (R.priorSd * R.priorSd), nw = 0, ns = 0, views = 0, sure = 0;
  const reads: ScoutRead[] = [];
  st.scouts.forEach((scout, i) => {
    const n = v[i] ?? 0;
    if (n <= 0) return;
    const err = readError(scout.ability, n, age);
    const r = streamOf(st.seed, p.id, `scouting:read:${scout.id}`);
    const z = gauss(r), z2 = gauss(r);
    const tilt = tiltOf(scout, p, st.seed, season);
    // A scout who is too sure (`sure` under 1) is wrong by more than he says; a careful one by less.
    const real = err / scout.sure;
    const ceil = clamp(p.ceil + real * z + tilt, 30, 99);
    const now = clamp(p.level + real * R.nowShare * z2, 30, 99);
    reads.push({ scout, views: n, ceil, now, err, tilt });
    w += 1 / (err * err); sum += ceil / (err * err);
    shown += 1 / (err * err);
    const wn = 1 / Math.pow(err * R.nowShare, 2);
    nw += wn; ns += wn * now;
    views += n; sure += n * scout.sure;
  });
  if (views === 0) return null;
  const half = (1 / Math.sqrt(shown)) * R.rangeK * (sure / views);
  return {
    views, ceil: sum / w, now: ns / nw, err: 1 / Math.sqrt(w), half, reads, pub: pub.value,
    sure: half <= R.sure.high ? 'high' : half <= R.sure.medium ? 'medium' : 'low',
  };
}

/** The staff's ceiling for a prospect (in `season`), or null when no scout has seen him. */
export const staffCeil = (st: LeagueState, p: Prospect, season: string = st.season): number | null => readOf(st, p, season)?.ceil ?? null;

/** The staff's blend of ceiling and level now (the draft's blend); `staffScore` squeezes and eases a goalie down as the public ranking does. */
export const staffBlend = (read: StaffRead): number => D.blend.ceil * read.ceil + D.blend.level * read.now;
export const staffScore = (p: Prospect, read: StaffRead): number => p.position === 'G' ? goalieSqueeze(staffBlend(read)) - D.goalieEase : staffBlend(read);

const readCache = new WeakMap<Prospect, { v: number[] | undefined; scouts: Scout[] | undefined; season: string; seed: number; read: StaffRead | null }>();
export function staffRead(st: LeagueState, p: Prospect): StaffRead | null {
  const v = st.viewings?.[p.id], hit = readCache.get(p);
  if (hit !== undefined && hit.v === v && hit.scouts === st.scouts && hit.season === st.season && hit.seed === st.seed) return hit.read;
  const read = readOf(st, p);
  readCache.set(p, { v, scouts: st.scouts, season: st.season, seed: st.seed, read });
  return read;
}

type Board = { order: string[]; ours: Map<string, number>; consensus: Map<string, number>; score: Map<string, number> };
const boardCache = new WeakMap<Prospect[], { viewings: LeagueState['viewings']; scouts: Scout[] | undefined; season: string; seed: number; years: Map<number, Board> }>();

/** The class of `year` ordered by the staff, with both ranks (1 is best); cached for the state's own lists. */
function boardOf(st: LeagueState, year: number): Board {
  const list = st.prospects ?? [];
  let hit = boardCache.get(list);
  if (hit === undefined || hit.viewings !== st.viewings || hit.scouts !== st.scouts || hit.season !== st.season || hit.seed !== st.seed) {
    hit = { viewings: st.viewings, scouts: st.scouts, season: st.season, seed: st.seed, years: new Map() };
    boardCache.set(list, hit);
  }
  const got = hit.years.get(year);
  if (got !== undefined) return got;
  const members = list.filter((p) => p.year === year);
  const pub = members.map((p) => [p.id, publicScore(st, p)] as const).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const score = new Map<string, number>(pub);
  for (const p of members) { const r = staffRead(st, p); if (r !== null) score.set(p.id, staffScore(p, r)); }
  const order = [...score].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id);
  const board: Board = { order, ours: new Map(order.map((id, i) => [id, i + 1] as const)), consensus: new Map(pub.map(([id], i) => [id, i + 1] as const)), score };
  hit.years.set(year, board);
  return board;
}

/** The class of `year` ordered by the staff: players a scout has seen by the staff's score, the rest at the public score (so with nobody seen it is the public order). */
export const ourBoard = (st: LeagueState, year: number): string[] => boardOf(st, year).order.slice();

/** What the user's team knows of a prospect: nothing but how often he was seen when no scout has watched him. */
export function staffView(st: LeagueState, p: Prospect): StaffView {
  const seen = viewsOf(st, p.id);
  const read = seen > 0 ? staffRead(st, p) : null;
  if (read === null) return { seen, scouted: false };
  const board = boardOf(st, p.year);
  const ourRank = board.ours.get(p.id) ?? board.order.length + 1, consensus = board.consensus.get(p.id) ?? board.order.length + 1;
  const G = S.gem, gap = Math.max(G.min, consensus * G.share);
  const isGem = ourRank <= consensus - gap;
  const gem = !isGem ? null : read.sure === 'low' ? 'boom' : read.now >= S.readyNow ? 'ready' : read.sure === 'high' ? 'sleeper' : 'late';
  const flag = isGem ? null : ourRank >= consensus + gap ? 'overrated' : read.sure === 'high' ? 'safe' : null;
  return {
    seen, scouted: true, value: board.score.get(p.id) ?? staffScore(p, read), stars: starsOf(read.ceil), role: roleOf(p.position, read.ceil), now: Math.round(read.now),
    range: [Math.round(clamp(read.ceil - read.half, 0, 99)), Math.round(clamp(read.ceil + read.half, 0, 99))], sure: read.sure, ourRank, consensus, gem, flag,
  };
}
