/**
 * The catalogue of findings a report can make about a man: a like or a worry, from one or two of his ratings (read from his make-up: `attrValues`, points above or below his level),
 * from his body and his numbers (the facts), or from what kind of man he is (`personalityOf`). Each entry has a test on his profile that returns a strength (a like is true of him at
 * `TUNING.scouting.findings.show` or more, a worry the same: for a ratings test the mean of the ratings' points, sign turned for a worry), the group it belongs to (a rating group a
 * report shows as a trait, `fact` or `character`), the ratings it reads, the conditions on his body that make it sayable, and its wordings (`report-words.ts`).
 */
import type { Style } from '@hockey/engine';
import { firstYear } from './labels';
import { attrValues, makeupOf, personalityOf, type Personality } from './makeup';
import { gradeOfLeague } from './places';
import { TUNING } from './tuning';
import type { LeagueState, Prospect } from './types';
import { dayNumber } from './util';
import { WORDINGS, fits, type Body, type Cond } from './report-words';

export { WORDINGS, fits };
export type { Body, Cond };

const F = TUNING.scouting.findings;
const LINE = TUNING.prospects.line;

/** A man as the catalogue reads him. */
export type Profile = {
  attr: Record<string, number>; height: number; weight: number; position: string; style: Style | null; age: number;
  grade: 'A' | 'B' | 'C' | 'D';
  /** A skater's points a game this season over his grade's rate, as a share (0.3 is 30% over); null without a season line. */
  over: number | null;
  /** A goalie's save percentage this season over a level-60 goalie's in his league, in thousandths; null without a line. */
  svGap: number | null;
  personality: Personality;
};

/** Years above 18 on September 15 of his draft year. */
export const classAge = (p: Prospect): number => (dayNumber(`${p.year}-09-15`) - dayNumber(p.born)) / 365.25 - 18;

/** The man as the catalogue reads him: his make-up's ratings, his facts and his personality. */
export function profileOf(st: LeagueState, p: Prospect): Profile {
  const grade = gradeOfLeague(p.league);
  const last = p.lines[p.lines.length - 1];
  let over: number | null = null, svGap: number | null = null;
  if (last !== undefined && last[0] === firstYear(st.season) && last[2] >= F.minGames) {
    if (p.position === 'G') svGap = last[3] - (LINE.sv.at60 + LINE.sv[grade]);
    else over = ((last[3] + last[4]) / last[2]) / (LINE.ppg[grade] * (p.position === 'LD' || p.position === 'RD' ? LINE.defence : 1)) - 1;
  }
  return { attr: attrValues(p, st.seed), height: p.height, weight: p.weight, position: p.position, style: makeupOf(p, st.seed).primary, age: classAge(p), grade, over, svGap, personality: personalityOf(st.seed, p.id) };
}

export type Entry = {
  key: string; kind: 'like' | 'worry';
  /** A rating group (`shot`, `hands`, `skating`, `physical`, `defence`, `mind`, a goalie's `reflex`, `position`, `glove`, `poise`, or `fitness`), or `fact` or `character`. */
  group: string;
  /** The ratings it reads (so a like and a worry never read one). */
  reads: string[];
  /** `S`: only a skater, `G`: only a goalie. */
  for?: 'S' | 'G';
  /** What must be true of his body for the finding to be sayable at all. */
  cond?: Cond[];
  /** A fact is only ever missed by a scout, never swapped for another finding. */
  sub: boolean;
  test: (pr: Profile) => number;
  /** Whether the finding can be made of him at all: his position, his body and what it needs (a season line, a personality draw). */
  can: (pr: Profile) => boolean;
};

const mean = (pr: Profile, keys: readonly string[]): number => keys.reduce((s, k) => s + pr.attr[k]!, 0) / keys.length;
const body = (pr: Profile): Body => ({ height: pr.height, weight: pr.weight, position: pr.position });

type Spec = {
  key: string; kind: Entry['kind']; group: string; reads?: string[]; for?: 'S' | 'G'; cond?: Cond[]; sub?: boolean;
  /** Extra condition on the man (a faceoff man is a centre; a team man has the draw). */
  needs?: (pr: Profile) => boolean;
  test?: (pr: Profile) => number;
};

function entry(s: Spec): Entry {
  const reads = s.reads ?? [], sign = s.kind === 'like' ? 1 : -1;
  const needs = s.needs ?? ((): boolean => true);
  const can = (pr: Profile): boolean => (s.for === undefined || (s.for === 'G') === (pr.position === 'G')) && fits(s.cond ?? [], body(pr)) && needs(pr) && WORDINGS[s.key]!.some((w) => fits(w.need, body(pr)));
  const test = s.test ?? ((pr: Profile): number => (can(pr) ? sign * mean(pr, reads) : 0));
  return { key: s.key, kind: s.kind, group: s.group, reads, ...(s.for === undefined ? {} : { for: s.for }), ...(s.cond === undefined ? {} : { cond: s.cond }), sub: s.sub ?? true, test, can };
}

/** A like or worry spoken by a personality draw speaks from `PERS` standard deviations out, and as strong as `show` there (a few points more further out). */
const PERS = 1.3;
const spoken = (z: number): number => (F.show * z) / PERS;
const like = (key: string, group: string, reads: string[], more: Partial<Spec> = {}): Entry => entry({ key, kind: 'like', group, reads, ...more });
const worry = (key: string, group: string, reads: string[], more: Partial<Spec> = {}): Entry => entry({ key, kind: 'worry', group, reads, ...more });
const S = 'S' as const, G = 'G' as const;

/** A fact: true of him when its test says so; it speaks at `show` and above, the larger the more. */
function fact(key: string, kind: Entry['kind'], more: { cond?: Cond[]; needs?: (pr: Profile) => boolean; test: (pr: Profile) => number }): Entry {
  return entry({ key, kind, group: 'fact', sub: false, ...more, test: (pr) => { const x = more.test(pr); return x > 0 ? F.show + x : 0; } });
}

/** The catalogue: likes then worries, a skater's, a goalie's, the facts. */
export const CATALOGUE: Entry[] = [
  // ---- a skater's likes
  like('quickRelease', 'shot', ['wristAccuracy'], { for: S }),
  like('heavyShot', 'shot', ['wristPower', 'slapPower'], { for: S }),
  like('passer', 'hands', ['passing', 'vision'], { for: S }),
  like('hands', 'hands', ['puckHandling', 'deking'], { for: S }),
  like('netFront', 'hands', ['handEye'], { for: S }),
  like('poise', 'mind', ['poise'], { for: S }),
  like('smart', 'mind', ['iq'], { for: S }),
  like('compete', 'mind', ['compete'], { for: S }),
  like('disciplined', 'mind', ['discipline'], { for: S }),
  like('speed', 'skating', ['speed'], { for: S }),
  like('firstStep', 'skating', ['acceleration', 'agility'], { for: S }),
  /** "Skates well for his size": a big man whose skating is at least average; every inch over 74 makes it count more. */
  like('bigAndMoves', 'skating', ['speed', 'acceleration', 'agility'], { for: S, cond: ['tall'], needs: (pr) => pr.height >= 75, test: (pr) => { const m = mean(pr, ['speed', 'acceleration', 'agility']); return pr.height >= 75 && m >= 0 ? m + 1.5 * (pr.height - 74) : 0; } }),
  like('strong', 'physical', ['strength', 'balance'], { for: S }),
  like('usesSize', 'physical', ['bodyChecking'], { for: S, cond: ['tall'] }),
  like('pest', 'physical', ['aggression'], { for: S, needs: (pr) => pr.height < 74 }),
  like('durable', 'physical', ['durability'], { for: S }),
  like('sticksUp', 'physical', ['aggression'], { for: S, needs: (pr) => pr.personality.team >= 0.8 }),
  like('bodyOnLine', 'defence', ['shotBlocking', 'fortitude'], { for: S }),
  like('stick', 'defence', ['stickChecking'], { for: S }),
  like('positioning', 'defence', ['defensivePositioning'], { for: S }),
  like('faceoffs', 'defence', ['faceoffs'], { for: S, cond: ['C'] }),
  like('motor', 'fitness', ['stamina'], { for: S }),
  like('lovedInRoom', 'character', [], { needs: (pr) => pr.personality.team >= F.personality, test: (pr) => (pr.personality.team >= F.personality ? spoken(pr.personality.team) : 0) }),

  // ---- a skater's worries
  worry('weakShot', 'shot', ['wristPower', 'slapPower'], { for: S }),
  worry('noFinish', 'shot', ['wristAccuracy', 'handEye'], { for: S }),
  worry('wildSlap', 'shot', ['slapAccuracy'], { for: S }),
  worry('turnovers', 'hands', ['puckHandling', 'passing'], { for: S }),
  worry('offAwareness', 'hands', ['vision', 'iq'], { for: S }),
  worry('nervous', 'mind', ['poise'], { for: S }),
  worry('needsPush', 'mind', ['compete'], { for: S }),
  worry('badPenalties', 'mind', ['discipline'], { for: S }),
  worry('slowFeet', 'skating', ['acceleration', 'agility'], { for: S }),
  worry('noTopGear', 'skating', ['speed'], { for: S }),
  worry('unsteady', 'skating', ['balance'], { for: S }),
  worry('weak', 'physical', ['strength', 'balance'], { for: S }),
  worry('softForSize', 'physical', ['bodyChecking', 'aggression'], { for: S, cond: ['tall'] }),
  worry('shyContact', 'physical', ['bodyChecking', 'aggression'], { for: S, needs: (pr) => pr.height < 74 }),
  worry('fragile', 'physical', ['durability'], { for: S }),
  worry('caughtOut', 'defence', ['defensivePositioning'], { for: S }),
  worry('drawsLost', 'defence', ['faceoffs'], { for: S, cond: ['C'] }),
  worry('fades', 'fitness', ['stamina'], { for: S }),
  worry('foldsUp', 'physical', ['fortitude'], { for: S }),
  worry('noBlocks', 'defence', ['shotBlocking'], { for: S }),
  worry('poorStick', 'defence', ['stickChecking'], { for: S }),
  worry('dull', 'mind', ['iq'], { for: S }),
  worry('noPass', 'hands', ['passing'], { for: S }),
  worry('noTips', 'hands', ['handEye'], { for: S }),
  worry('oneTrick', 'hands', ['deking'], { for: S }),
  worry('hotHead', 'character', [], { test: (pr) => (pr.personality.temper >= PERS ? spoken(pr.personality.temper) : 0) }),
  worry('notTeam', 'character', [], { needs: () => true, test: (pr) => (pr.personality.team <= -PERS ? spoken(-pr.personality.team) : 0) }),
  worry('selfFirst', 'character', [], { needs: () => true, test: (pr) => { const z = Math.max(pr.personality.ego, -pr.personality.loyal); return z >= PERS ? spoken(z) : 0; } }),

  // ---- a goalie's likes and worries
  like('gQuick', 'reflex', ['reflexes'], { for: G }),
  like('gLateral', 'reflex', ['lateral'], { for: G }),
  like('gSquare', 'position', ['positioning'], { for: G }),
  like('gRebounds', 'position', ['reboundControl'], { for: G }),
  like('gGlove', 'glove', ['glove'], { for: G }),
  like('gBlocker', 'glove', ['blocker'], { for: G }),
  like('gPlaysPuck', 'poise', ['puckHandling'], { for: G }),
  like('gCalm', 'poise', ['poise'], { for: G }),
  worry('gSlowReact', 'reflex', ['reflexes'], { for: G }),
  worry('gSlides', 'reflex', ['lateral'], { for: G }),
  worry('gOutOfPos', 'position', ['positioning'], { for: G }),
  worry('gSpills', 'position', ['reboundControl'], { for: G }),
  worry('gSoftGlove', 'glove', ['glove'], { for: G }),
  worry('gWeakBlocker', 'glove', ['blocker'], { for: G }),
  worry('gNoPuck', 'poise', ['puckHandling'], { for: G }),
  worry('gRattled', 'poise', ['poise'], { for: G }),

  // ---- the facts
  fact('big', 'like', { cond: ['tall'], test: (pr) => { const at = F.big + (pr.position === 'G' ? F.goalie : 0); return pr.height >= at ? 1 + pr.height - at : 0; } }),
  fact('small', 'worry', { cond: ['short'], test: (pr) => { const at = F.small + (pr.position === 'G' ? F.goalie : 0); return pr.height <= at ? 1 + at - pr.height : 0; } }),
  fact('thin', 'worry', { cond: ['light'], test: (pr) => { const x = pr.weight - (pr.height - 72) * 5; return pr.position !== 'G' && x <= 165 ? 1 + (165 - x) / 5 : 0; } }),
  fact('young', 'like', { test: (pr) => (pr.age <= F.young ? 1 + (F.young - pr.age) * 8 : 0) }),
  fact('old', 'worry', { test: (pr) => (pr.age >= F.old ? 1 + (pr.age - F.old) * 4 : 0) }),
  fact('strongLeague', 'like', { test: (pr) => (pr.grade === 'A' ? 2 : 0) }),
  fact('weakLeague', 'worry', { test: (pr) => (pr.grade === 'D' ? 2 : 0) }),
  fact('producer', 'like', { needs: (pr) => pr.over !== null || pr.svGap !== null, test: (pr) => (pr.over !== null ? (pr.over >= F.numbers ? 1 + (pr.over - F.numbers) * 4 : 0) : pr.svGap !== null && pr.svGap >= F.sv ? 1 + (pr.svGap - F.sv) / 4 : 0) }),
  fact('light', 'worry', { needs: (pr) => pr.over !== null || pr.svGap !== null, test: (pr) => (pr.over !== null ? (pr.over <= -F.numbers ? 1 + (-F.numbers - pr.over) * 4 : 0) : pr.svGap !== null && pr.svGap <= -F.sv ? 1 + (-F.sv - pr.svGap) / 4 : 0) }),
];

export const ENTRY: Record<string, Entry> = Object.fromEntries(CATALOGUE.map((e) => [e.key, e]));
