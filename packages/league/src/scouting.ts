/**
 * The user's scouts and their viewings. A staff of seven (six regions and a head scout who works anywhere) is made once per league (`makeStaff`, stream `scouts`);
 * each monthly step `scoutMonth` spends every scout's viewings (`TUNING.scouting`): first the games a sent player is owed, then the team's own prospects in his region,
 * then the class. A viewing changes no game, rating or pick: it is only counted (`viewings` by scout, `seenIn` by month step) for the reports and for `lastGames`' marks.
 * A scout's `ability`, `leaning` and `sure` stay in this package: a view carries `publicScout` only.
 */
import { gauss, streamOf } from './growth';
import { draftYear } from './draft';
import { displayLeague } from './places';
import { poolFor, drawNameFrom } from './names';
import { publicRank, takenNames } from './prospects';
import { TUNING } from './tuning';
import type { Leaning, LeagueState, Prospect, PublicScout, Region, Scout } from './types';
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

const weightOfRank = (rank: number): number => {
  const bands = Object.entries(S.topWeight).map(([to, w]) => [Number(to), w] as const).sort((a, b) => a[0] - b[0]);
  for (const [to, w] of bands) if (rank <= to) return w;
  return bands[bands.length - 1]![1];
};

/**
 * One monthly step of viewings: the new `viewings`, `seenIn` and `sent` (pure; nothing is changed in `st`). Each scout, in order: the games owed to players sent to his region
 * (a player sent to a league nobody covers goes to the head scout; one who is gone or held by a rival is dropped, one the scout had no room for waits a month); then, with auto
 * scouting on, `own` viewings of the team's own prospects in his region; then the rest of his month on the class, in his region (the head scout anywhere), drawn by public rank
 * band and doubled for a starred player; with auto scouting off only starred class members are watched. No player is watched more than `maxPerPlayerMonth` times a month.
 */
export function scoutMonth(st: LeagueState): Pick<LeagueState, 'viewings' | 'seenIn' | 'sent'> {
  const unchanged = { viewings: st.viewings, seenIn: st.seenIn, sent: st.sent };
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
  const head = scouts.findIndex((s) => s.region === 'any');
  const ownerOf = (p: Prospect): number => { const i = scouts.findIndex((s) => s.region === regionOfLeague(p.league)); return i >= 0 ? i : head; };

  const month = new Map<string, number[]>();
  const total = (id: string): number => sum(month.get(id));
  const add = (id: string, i: number, n: number): void => { const v = month.get(id) ?? scouts.map(() => 0); v[i]! += n; month.set(id, v); };
  const waiting: string[] = [];

  // The sends first, each to the scout of his league, so nobody's month is spent before the owed games are watched.
  const owed = new Map<number, string[]>();
  for (const id of st.sent ?? []) {
    const p = byId.get(id);
    if (p === undefined || (p.club !== null && p.club !== st.userClub)) continue;
    const i = ownerOf(p);
    if (i < 0) continue;
    owed.set(i, [...(owed.get(i) ?? []), id]);
  }
  scouts.forEach((scout, i) => {
    const r = streamOf(st.seed, `${st.season}:${m}:${scout.id}`, 'scouting:month');
    let left = S.perMonth;
    for (const id of owed.get(i) ?? []) {
      const n = Math.min(S.sentViews, cap - total(id), left);
      if (n <= 0) { waiting.push(id); continue; }
      add(id, i, n); left -= n;
    }
    const draw = (pool: readonly Prospect[], pick: (p: Prospect) => number, limit = Infinity): void => {
      for (let made = 0; left > 0 && made < limit; made++) {
        const open = pool.filter((p) => total(p.id) < cap);
        if (open.length === 0) return;
        const w = open.map(pick), all = sum(w);
        let x = r() * all, chosen = open[open.length - 1]!;
        for (let k = 0; k < open.length; k++) { x -= w[k]!; if (x < 0) { chosen = open[k]!; break; } }
        add(chosen.id, i, 1); left--;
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
  return { viewings, seenIn, sent: waiting.length > 0 ? waiting : undefined };
}

// ---------------------------------------------------------------------------------------------------------------------
// Commands and reads

/** Sends a scout to see a prospect: his region's scout watches him at least `sentViews` games next month. Throws `no such prospect` or `already sent`. */
export function sendScout(st: LeagueState, prospectId: string): LeagueState {
  if (!(st.prospects ?? []).some((p) => p.id === prospectId)) throw new Error('no such prospect');
  if ((st.sent ?? []).includes(prospectId)) throw new Error('already sent');
  return { ...st, sent: [...(st.sent ?? []), prospectId] };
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
  const prune = (rec: Record<string, number[]> | undefined): Record<string, number[]> | undefined => {
    if (rec === undefined) return undefined;
    const out = Object.fromEntries(Object.entries(rec).filter(([id]) => held.has(id)));
    return Object.keys(out).length === 0 ? undefined : out;
  };
  const set = <K extends 'viewings' | 'seenIn'>(k: K, v: LeagueState[K]): void => { if (v === undefined) delete st[k]; else st[k] = v; };
  set('viewings', prune(st.viewings)); set('seenIn', prune(st.seenIn));
  if (st.sent !== undefined) {
    const sent = st.sent.filter((id) => { const p = held.get(id); return p !== undefined && (p.club === null || p.club === st.userClub); });
    if (sent.length === 0) delete st.sent; else st.sent = sent;
  }
}
