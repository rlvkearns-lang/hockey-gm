/** Reports that fit the man and sound like the scout: single-rating findings, personality, voices, the scout's own word, and findings that come true in his NHL ratings. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { TUNING as SIM, tuned } from '@hockey/sim';
import { newLeague, simUntil, TUNING, type LeagueState, type Prospect, type ProspectsFile, type Scout } from '../src/index';
import { attrValues, makeupOf, personalityOf } from '../src/makeup';
import { isRealProspect, makeClass } from '../src/prospects';
import { arrive } from '../src/rookies';
import { characterOf, findingsOf, groupValues, noteInput, report, writtenOf } from '../src/report';
import { note } from '../src/scout-note';
import { CATALOGUE, ENTRY, fits, profileOf } from '../src/report-findings';
import { CLASH, SUBJECT } from '../src/report-words';
import { readOf } from '../src/scouting';
import { fakeSim, leagueFile } from './helpers';
import { gauss, streamOf } from '../src/growth';

const file = prospectsJson as unknown as ProspectsFile;
const past = (compsJson as unknown as CompsFile).players;
const F = TUNING.scouting.findings;
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const scout = (over: Partial<Scout> = {}): Scout => ({ id: 'scout1', name: 'Test Scout', region: 'any', ability: 0.9, leaning: 'none', sure: 1, ...over });

const SEEDS = [1, 2, 3, 4, 5, 6, 7];
let base: LeagueState;
/** Seven invented classes at the end of a played season (so each man has this season's line), each watched six times by one scout of ability 0.9. */
const classes: LeagueState[] = [];
/** The same seven classes as they are made, before any game (no numbers yet). */
const fresh: LeagueState[] = [];
function watchedBy(st: LeagueState, members: Prospect[], views: number, s: Scout): LeagueState {
  const viewings: Record<string, number[]> = {};
  for (const p of members) viewings[p.id] = [views];
  return { ...st, scouts: [s], viewings, prospects: members } as LeagueState;
}
/** A class of invented men (no season line), watched `views` times by `s`. */
function classState(seed: number, views: number, s: Scout = scout()): LeagueState {
  return watchedBy({ ...base, seed }, makeClass(seed, 2027, file.shares, new Set()), views, s);
}
beforeAll(() => {
  base = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  for (const seed of SEEDS) {
    const played = simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), 'end');
    classes.push(watchedBy(played, played.prospects!.filter((p) => p.club === null && p.year === 2027 && !isRealProspect(p)), 6, scout()));
    fresh.push(classState(seed, 6));
  }
}, 240000);

const everyone = (): { st: LeagueState; p: Prospect }[] => classes.flatMap((st) => st.prospects!.map((p) => ({ st, p })));
const byOf = (st: LeagueState, p: Prospect) => readOf(st, p)!.reads[0]!;

// ---------------------------------------------------------------------------------------------------------------------
describe('single ratings and personality', () => {
  it('attrValues is the sum groupValues averages (a skater: style bias plus noise; a goalie: gNoise); fighting is not in it', () => {
    const list = classes[0]!.prospects!;
    const sk = list.find((p) => p.position !== 'G')!, g = list.find((p) => p.position === 'G')!;
    const a = attrValues(sk, 1);
    expect(Object.keys(a)).not.toContain('fighting');
    expect(Object.keys(a).sort()).toEqual(SKATER_ATTRS.filter((k) => k !== 'fighting').sort());
    const shot = groupValues(sk, 1).find(([k]) => k === 'shot')![1];
    expect(mean(['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower'].map((k) => a[k]!))).toBeCloseTo(shot, 9);
    const ga = attrValues(g, 1), m = makeupOf(g, 1);
    expect(Object.keys(ga).sort()).toEqual([...GOALIE_ATTRS].sort());
    GOALIE_ATTRS.forEach((k, i) => expect(ga[k]).toBe(m.gNoise[i]));
  });

  it('personalityOf: six standard-normal draws that are the same man for good, from a stream of its own', () => {
    const a = personalityOf(5, 'p2027-1'), b = personalityOf(5, 'p2027-1');
    expect(a).toEqual(b);
    expect(Object.keys(a)).toEqual(['lead', 'loyal', 'ego', 'team', 'temper', 'quiet']);
    expect(personalityOf(6, 'p2027-1')).not.toEqual(a);
    expect(personalityOf(5, 'p2027-2')).not.toEqual(a);
    for (const k of Object.keys(a) as (keyof typeof a)[]) {
      const xs = Array.from({ length: 2000 }, (_, i) => personalityOf(3, `p2027-${i}`)[k]);
      expect(Math.abs(mean(xs))).toBeLessThan(0.1);
      const sd = Math.sqrt(mean(xs.map((x) => x * x)));
      expect(sd).toBeGreaterThan(0.9); expect(sd).toBeLessThan(1.1);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('the catalogue', () => {
  const LIKES = ['quickRelease', 'heavyShot', 'passer', 'hands', 'poise', 'smart', 'speed', 'firstStep', 'strong', 'bigAndMoves', 'usesSize', 'bodyOnLine', 'compete', 'motor', 'disciplined', 'pest', 'stick', 'positioning', 'faceoffs', 'netFront', 'durable', 'sticksUp', 'lovedInRoom'];
  const WORRIES = ['softForSize', 'nervous', 'needsPush', 'slowFeet', 'noTopGear', 'offAwareness', 'caughtOut', 'turnovers', 'badPenalties', 'weakShot', 'noFinish', 'weak', 'shyContact', 'fragile', 'fades', 'drawsLost', 'notTeam', 'selfFirst'];
  const FACTS = ['big', 'small', 'young', 'old', 'strongLeague', 'weakLeague', 'producer', 'light'];

  it('has every key of the brief with its kind and group; the facts are group fact; a goalie has eight of each kind', () => {
    for (const k of LIKES) expect(ENTRY[k]?.kind, k).toBe('like');
    for (const k of WORRIES) expect(ENTRY[k]?.kind, k).toBe('worry');
    for (const k of FACTS) expect(ENTRY[k]?.group, k).toBe('fact');
    expect(new Set(CATALOGUE.map((e) => e.key)).size).toBe(CATALOGUE.length);
    const goalie = CATALOGUE.filter((e) => e.for === 'G' && e.group !== 'fact');
    expect(goalie.filter((e) => e.kind === 'like')).toHaveLength(8);
    expect(goalie.filter((e) => e.kind === 'worry')).toHaveLength(8);
    expect(new Set(goalie.flatMap((e) => e.reads))).toEqual(new Set(GOALIE_ATTRS));
    const d = classes[0]!.prospects!.find((p) => p.position === 'LD')!;
    expect(ENTRY.faceoffs!.can(profileOf(classes[0]!, d))).toBe(false);
    expect(ENTRY.gGlove!.can(profileOf(classes[0]!, d))).toBe(false);
  });

});

// ---------------------------------------------------------------------------------------------------------------------
describe('which lines are written', () => {
  const memo = new Map<LeagueState[], { likes: number[]; worries: number[]; keys: Map<string, number>; men: number }>();
  const stats = (sets: LeagueState[]) => {
    const got = memo.get(sets);
    if (got !== undefined) return got;
    const likes: number[] = [], worries: number[] = [], keys = new Map<string, number>();
    for (const st of sets) for (const p of st.prospects!) {
      const w = writtenOf(st, p, byOf(st, p));
      likes.push(w.likes.length); worries.push(w.worries.length);
      for (const k of [...w.likes, ...w.worries]) keys.set(k, (keys.get(k) ?? 0) + 1);
    }
    const out = { likes, worries, keys, men: likes.length };
    memo.set(sets, out);
    return out;
  };

  for (const [name, sets] of [['at the end of a played season', () => classes], ['as made, before any game', () => fresh]] as const) {
    it(`the bars ${name}: no likes 5 to 15% of men, no worries 8 to 20%, mean likes 1.8 to 2.6, mean worries 1.2 to 2.0 (2,000+ men, ability 0.9, 6 viewings)`, () => {
      const s = stats(sets());
      expect(s.men).toBeGreaterThanOrEqual(2000);
      const none = (v: number[]): number => v.filter((x) => x === 0).length / v.length;
      expect(none(s.likes)).toBeGreaterThanOrEqual(0.05); expect(none(s.likes)).toBeLessThanOrEqual(0.15);
      expect(none(s.worries)).toBeGreaterThanOrEqual(0.08); expect(none(s.worries)).toBeLessThanOrEqual(0.2);
      expect(mean(s.likes)).toBeGreaterThanOrEqual(1.8); expect(mean(s.likes)).toBeLessThanOrEqual(2.6);
      expect(mean(s.worries)).toBeGreaterThanOrEqual(1.2); expect(mean(s.worries)).toBeLessThanOrEqual(2.0);
      expect(Math.max(...s.likes)).toBeLessThanOrEqual(4); expect(Math.max(...s.worries)).toBeLessThanOrEqual(3);
    });
  }

  it('every catalogue key is written for at least 0.5% of the men it can apply to', () => {
    const s = stats(classes);
    const apply = new Map<string, number>();
    for (const { st, p } of everyone()) {
      const pr = profileOf(st, p);
      for (const e of CATALOGUE) if (e.can(pr)) apply.set(e.key, (apply.get(e.key) ?? 0) + 1);
    }
    for (const e of CATALOGUE) {
      const n = apply.get(e.key) ?? 0, w = s.keys.get(e.key) ?? 0;
      expect(n, e.key).toBeGreaterThan(0);
      expect(w / n, `${e.key}: ${w} of ${n}`).toBeGreaterThanOrEqual(0.005);
    }
  });

  it('a report never contradicts itself: no like and worry on one rating, no worry from a shown trait group, at most one like from one, no two lines of a kind from a rating group', () => {
    for (const { st, p } of everyone()) {
      const by = byOf(st, p);
      const w = writtenOf(st, p, by);
      const traits = findingsOf(st, p, by).filter((f) => f.kind === 'trait').map((f) => f.key.slice(1));
      const reads = (ks: string[]): Set<string> => new Set(ks.flatMap((k) => ENTRY[k]!.reads));
      const lr = reads(w.likes);
      for (const r of reads(w.worries)) expect(lr.has(r), `${p.id} ${r}`).toBe(false);
      for (const k of w.worries) expect(traits.includes(ENTRY[k]!.group), `${p.id} worry ${k}`).toBe(false);
      expect(w.likes.filter((k) => traits.includes(ENTRY[k]!.group)).length).toBeLessThanOrEqual(1);
      for (const list of [w.likes, w.worries]) {
        const gs = list.map((k) => ENTRY[k]!.group).filter((g) => g !== 'fact' && g !== 'character');
        expect(new Set(gs).size).toBe(gs.length);
        const subjects = list.filter((k) => ENTRY[k]!.group === 'fact').map((k) => SUBJECT[k]!);       // the way the code treats facts: one a subject (size, age, league, numbers)
        expect(new Set(subjects).size, p.id).toBe(subjects.length);
      }
    }
  });

  it('no paragraph makes a defenceman a winger, a centre or a faceoff man', () => {
    let checked = 0;
    for (const { st, p } of everyone()) {
      // Every note the lead scout could write of him (seen minViews times or more), whether or not he speaks.
      const input = noteInput(st, p, past), text = input === null ? null : note(input);
      const lines = text === null ? [] : [text];
      for (const l of lines) {
        if (p.position === 'LD' || p.position === 'RD') expect(l, l).not.toMatch(/winger|centre|center|faceoff|\bdot\b|\bdraws?\b/i);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });

  it('the same holds for scouts who misread a lot (ability 0.2, a few viewings): a wrong finding is still written, and still fits the man', () => {
    let wrong = 0;
    for (const seed of [1, 2, 3]) {
      const st = classState(seed, 3, scout({ ability: 0.2 }));
      for (const p of st.prospects!) {
        const exact = writtenOf(st, p, byOf(st, p), true), got = writtenOf(st, p, byOf(st, p));
        wrong += got.likes.filter((k) => !exact.likes.includes(k)).length + got.worries.filter((k) => !exact.worries.includes(k)).length;
        const r = report(st, p, past)!;
        for (const l of r.said === null ? [] : [r.said.text]) {
          if (p.position === 'LD' || p.position === 'RD') expect(l).not.toMatch(/winger|centre|center|faceoff|\bdot\b|\bdraws?\b/i);
        }
      }
    }
    expect(wrong).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('character and personality', () => {
  it('words are one to four, strongest first; nothing standing out reads "Neither here nor there" alone', () => {
    let alone = 0, men = 0, withPersonality = 0, trouble = 0, leader = 0;
    const personality = new Set(['Leader', 'Loyal', 'Looks out for himself', 'Egotistical', 'Humble', 'Loved in the room', 'Trouble in the room', 'Heart on his sleeve', 'Even keel', 'Quiet', 'Vocal', 'Dog on a bone']);
    for (const { st, p } of everyone()) {
      const r = report(st, p, past)!;
      const w = r.character!.words;
      expect(w.length).toBeGreaterThanOrEqual(1); expect(w.length).toBeLessThanOrEqual(4);
      if (w.includes('Neither here nor there')) { expect(w).toEqual(['Neither here nor there']); alone++; }
      expect(new Set(w).size).toBe(w.length);
      men++;
      if (w.some((x) => personality.has(x))) withPersonality++;
      if (w.includes('Trouble in the room')) trouble++;
      if (w.includes('Leader')) leader++;
    }
    expect(alone).toBeGreaterThan(0);
    expect(withPersonality / men).toBeGreaterThanOrEqual(0.35); expect(withPersonality / men).toBeLessThanOrEqual(0.55);
    expect(trouble / men).toBeLessThanOrEqual(0.06); expect(leader / men).toBeLessThanOrEqual(0.08);
  });

  it('a very low work draw reads Lazy; a misread character flips every word (a scout who has misread reads the opposite)', () => {
    const st = classes[0]!;
    const has = (k: string): boolean => everyone().some(({ st: s, p }) => findingsOf(s, p, byOf(s, p)).some((f) => f.key === k));
    expect(has('lazy')).toBe(true);
    void st;
    const weak = classState(2, 1, scout({ ability: 0.2 }));
    let flipped = 0;
    for (const p of weak.prospects!) {
      const exact = findingsOf(weak, p, byOf(weak, p), true).filter((f) => f.kind === 'character').map((f) => f.key).sort().join();
      const got = findingsOf(weak, p, byOf(weak, p)).filter((f) => f.kind === 'character').map((f) => f.key).sort().join();
      if (exact !== got) flipped++;
    }
    expect(flipped).toBeGreaterThan(20);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('what a report says builds only on what is known', () => {
  it('with 1 viewing no tags and nothing said; with 2 only strengths (no concerns, no character, no comp); with 3 concerns too but no character or comp; with 6 all of them are written', () => {
    const seen = { strengths: 0, concerns: 0, said: 0, comp: 0, char: 0 };
    for (const views of [1, 2, 3, 6]) {
      for (const seed of [1, 2, 3]) {
        const st = classState(seed, views, scout({ ability: 0.55 }));
        for (const p of st.prospects!) {
          const r = report(st, p, past)!;
          if (views === 1) { expect(r.strengths, p.id).toEqual([]); expect(r.concerns, p.id).toEqual([]); expect(r.said, p.id).toBeNull(); expect(r.standing, p.id).toBeNull(); }
          if (views <= 2) expect(r.concerns, p.id).toEqual([]);
          if (views <= 3) { expect(r.character, p.id).toBeNull(); }
          if (views <= 3) expect(r.comp, p.id).toBeNull();
          if (views === 2) expect(r.strengths.length, p.id).toBeGreaterThan(0);
          if (views === 6) { if (r.strengths.length > 0) seen.strengths++; if (r.concerns.length > 0) seen.concerns++; if (r.said !== null) seen.said++; if (r.comp !== null) seen.comp++; if (r.character !== null) seen.char++; }
        }
      }
    }
    expect(seen.strengths).toBeGreaterThan(200); expect(seen.concerns).toBeGreaterThan(200); expect(seen.said).toBeGreaterThan(200); expect(seen.comp).toBeGreaterThan(5); expect(seen.char).toBeGreaterThan(200);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('true in his NHL ratings', () => {
  const club = (): LeagueState['clubs'][number] => base.clubs[0]!;
  type Row = { keys: Set<string>; trait: Set<string>; attrs: Record<string, number>; overall: number };
  let rows: Row[] = [];
  beforeAll(() => {
    const out: Row[] = [];
    for (let seed = 11; seed <= 40; seed++) {
      const st = classState(seed, 9, scout({ ability: 0.95 }));
      for (const p of st.prospects!) {
        const by = byOf(st, p), w = writtenOf(st, p, by, true);
        const q = arrive(p, club(), '2027-28', st.seed);
        const attrs: Record<string, number> = p.position === 'G' ? { ...(q.goalie as Record<string, number>) } : { ...(q.attrs as Record<string, number>) };
        out.push({ keys: new Set([...w.likes, ...w.worries]), trait: new Set(findingsOf(st, p, by, true).filter((f) => f.kind === 'trait').map((f) => f.key)), attrs, overall: q.overall });
        void p;
      }
    }
    rows = out;
  }, 240000);

  it('for every key that reads ratings, the men with the finding are 2 points or more on its side of the men without it (against their own overall)', () => {
    expect(rows.length).toBeGreaterThanOrEqual(3000);          // 30 classes of 300
    const table: string[] = [];
    for (const e of CATALOGUE) {
      if (e.reads.length === 0) continue;
      const read = (r: Row): number => mean(e.reads.map((k) => r.attrs[k]! - r.overall));
      const withIt = rows.filter((r) => r.keys.has(e.key)).map(read), without = rows.filter((r) => !r.keys.has(e.key) && (e.for === undefined || (e.for === 'G') === (r.attrs.reflexes !== undefined))).map(read);
      expect(withIt.length, e.key).toBeGreaterThan(5);
      const gap = e.kind === 'like' ? mean(withIt) - mean(without) : mean(without) - mean(withIt);
      table.push(`${e.key} ${gap.toFixed(1)}`);
      expect(gap, `${e.key} ${gap.toFixed(2)}`).toBeGreaterThanOrEqual(2);
    }
    expect(table.length).toBeGreaterThan(30);
  });

  it('disciplined men take fewer penalties than men with bad penalties (their discipline differs by 5 or more), and quickRelease or the +shot trait mean a better wrist shot', () => {
    const down = (x: number, slope: number): number => Math.max(SIM.minFactor, 1 - slope * SIM.ratingScale * (tuned(x) - SIM.neutral)), up = (x: number, slope: number): number => Math.max(SIM.minFactor, 1 + slope * SIM.ratingScale * (tuned(x) - SIM.neutral));
    const pen = (r: Row): number => down(r.attrs.discipline!, SIM.penalties.discipline) * up(r.attrs.aggression!, SIM.penalties.aggression);
    const good = rows.filter((r) => r.keys.has('disciplined')), bad = rows.filter((r) => r.keys.has('badPenalties'));
    expect(mean(good.map((r) => r.attrs.discipline!)) - mean(bad.map((r) => r.attrs.discipline!))).toBeGreaterThanOrEqual(5);
    expect(mean(good.map(pen))).toBeLessThan(mean(bad.map(pen)));
    const shooters = rows.filter((r) => r.keys.has('quickRelease') || r.trait.has('+shot')), others = rows.filter((r) => !(r.keys.has('quickRelease') || r.trait.has('+shot')) && r.attrs.wristAccuracy !== undefined);
    expect(mean(shooters.map((r) => r.attrs.wristAccuracy! - r.overall)) - mean(others.map((r) => r.attrs.wristAccuracy! - r.overall))).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Fix round 1: wordings that fit the man, a word that agrees with the report, words of the finding itself
type Rep = NonNullable<ReturnType<typeof report>>;
type Seen = { st: LeagueState; p: Prospect; r: Rep; likes: string[]; worries: string[]; chars: string[] };
const CHAR_KEY: Record<string, string> = { Driven: 'work+', Casual: 'work-', Lazy: 'lazy', Early: 'early', Late: 'late', 'Late bloomer': 'bloom', Leader: 'lead', Loyal: 'loyal', 'Looks out for himself': 'disloyal', Egotistical: 'ego', Humble: 'humble', 'Loved in the room': 'room', 'Trouble in the room': 'trouble', 'Heart on his sleeve': 'heart', 'Even keel': 'keel', Quiet: 'quiet', Vocal: 'vocal', 'Dog on a bone': 'dog' };
const clash = (a: string, b: string): boolean => CLASH.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Five scouts of different ids (each alone on a staff, so each has a voice of his own by his id and the seed). */
function scoutsByVoice(lean: Scout['leaning'] = 'none', ability = 0.55): Scout[] {
  return [1, 2, 3, 4, 5].map((i) => scout({ id: `scout${i}`, name: `Voice ${i}`, leaning: lean, ability }));
}
let sampleMemo: Seen[] | null = null;
/** 17,000 men's reports from scouts of every leaning and voice (a fresh class per seed), the written keys and the character keys read back. */
function sample(): Seen[] {
  if (sampleMemo !== null) return sampleMemo;
  const out: Seen[] = [];
  const add = (st: LeagueState): void => {
    for (const p of st.prospects!) {
      const r = report(st, p, past);
      if (r === null) continue;
      const w = writtenOf(st, p, byOf(st, p));
      out.push({ st, p, r, likes: w.likes, worries: w.worries, chars: (r.character?.words ?? []).map((x) => CHAR_KEY[x]).filter((x): x is string => x !== undefined) });
    }
  };
  for (const seed of [1, 2, 3, 4]) for (const lean of ['none', 'size', 'small', 'skill', 'numbers', 'home'] as const) for (const s of scoutsByVoice(lean).slice(0, 2)) add(classState(seed, 7, s));
  for (const seed of [5, 6]) add(classState(seed, 3, scout({ ability: 0.2 })));
  for (const st of classes) add(st);
  sampleMemo = out;
  return out;
}

const LIGHT = /\blight(er)?\b|\bthin\b|slight|skinny|add weight|weight on his frame|fill(s|ing)? out|years of meals/i;
const HEAVY = /\bheavy\b|\bweight\b|built solid|\bsturdy\b|\bstocky\b|\bthick\b|\bsolid\b/i;
const BIG = /imposing|big body|towering|huge|massive|big frame|big man|big men|long and strong|size to play|take size|teach his size|his size|big and|tall(est)?\b|gentle giant|\bbig\b(?! (moment|step|ego|dog|one|save|heart|game|play))/i;
const SMALL = /undersized|small for|too small|short for|small man|small men|bigger men|\bsmall\b|\bshort\b(?! (fuse|memory))/i;
describe('fix 1, A: wordings that fit the man', () => {

  it('A4: Dog on a bone and Driven are never shown with Casual or Lazy', () => {
    let dogs = 0;
    for (const { r } of sample()) {
      const w = r.character?.words ?? [];
      if (w.includes('Dog on a bone')) dogs++;
      if (w.includes('Dog on a bone') || w.includes('Driven')) { expect(w).not.toContain('Casual'); expect(w).not.toContain('Lazy'); }
    }
    expect(dogs).toBeGreaterThan(50);
  });

});

describe('fix 1, C: from the task review', () => {

  it('C5: pairs that cannot sit in one report: strong or big with thin, old with late or bloom, selfFirst with Humble, pest with disciplined, a shown trouble with lovedInRoom or sticksUp, notTeam with Loved in the room, hotHead with Even keel, dog with lazy or work-', () => {
    const pairs: [string, string][] = [['strong', 'thin'], ['big', 'thin'], ['old', 'late'], ['old', 'bloom'], ['selfFirst', 'humble'], ['pest', 'disciplined'], ['lovedInRoom', 'trouble'], ['sticksUp', 'trouble'], ['notTeam', 'room'], ['hotHead', 'keel'], ['dog', 'lazy'], ['dog', 'work-']];
    for (const [a, b] of pairs) expect(clash(a, b), `${a} / ${b}`).toBe(true);
    for (const { p, likes, worries, chars } of sample()) {
      const shown = [...likes, ...worries, ...chars];
      for (const [a, b] of pairs) expect(shown.includes(a) && shown.includes(b), `${p.id}: ${a} with ${b}`).toBe(false);
    }
  });

  it('C6: two facts of different subjects both show (big with young, producer with strongLeague); two of one subject never do', () => {
    const both = (a: string, b: string): number => sample().filter((x) => x.likes.includes(a) && x.likes.includes(b)).length;
    expect(both('big', 'young')).toBeGreaterThan(0);
    expect(both('producer', 'strongLeague')).toBeGreaterThan(0);
    expect(SUBJECT.big).toBe(SUBJECT.thin); expect(SUBJECT.young).toBe(SUBJECT.old); expect(SUBJECT.big).not.toBe(SUBJECT.young);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Fix round 2: no character praise in a rating finding, no effort praise under a negative key, a word true of every key of its occasion, likes against character, the mind trait, positions, height
describe('fix 2: paragraphs', () => {
  /** A man's character praised: said only where the report shows a positive character finding (`char:work+`, `char:lead`, the personality keys). */
  const PRAISE = /gentle|nice kid|lovely kid|good kid|great kid|sweet kid|polite (kid|young|boy)|good family|great teammate|glue|captain|leader|loves him|room listens|works harder|nobody works|lives in the gym|never saw a man want it more|no one trains|first on the ice/i;

  it('1: a warm scout (and every other voice) never praises the character of a man shown with a negative character word, over seven classes (the case is built: the men are counted)', () => {
    const NEG = new Set(['Trouble in the room', 'Egotistical', 'Looks out for himself', 'Lazy', 'Casual']);
    let neg = 0, words = 0;
    for (const s of scoutsByVoice('none', 0.55)) for (const seed of SEEDS) {
      const st = classState(seed, 7, s);
      for (const p of st.prospects!) {
        const r = report(st, p, past)!;
        if (r.character === null || !r.character.words.some((x) => NEG.has(x))) continue;
        neg++;
        if (r.said === null) continue;
        words++;
        expect(r.said.text, `${r.said.feeling} ${p.id}: ${r.character.words.join(', ')}`).not.toMatch(PRAISE);
      }
    }
    expect(neg).toBeGreaterThan(300); expect(words).toBeGreaterThan(100);
  });

  it('4: a like does not sit beside the opposite character: compete and motor with lazy and work- (the stronger kept), over the sample', () => {
    const pairs: [string, string][] = [['compete', 'lazy'], ['compete', 'work-'], ['motor', 'lazy'], ['motor', 'work-']];
    for (const [a, b] of pairs) expect(clash(a, b), `${a} / ${b}`).toBe(true);
    let competes = 0, motors = 0;
    for (const { p, likes, worries, chars } of sample()) {
      const shown = [...likes, ...worries, ...chars];
      if (likes.includes('compete')) competes++;
      if (likes.includes('motor')) motors++;
      for (const [a, b] of pairs) expect(shown.includes(a) && shown.includes(b), `${p.id}: ${a} with ${b}`).toBe(false);
    }
    expect(competes).toBeGreaterThan(100); expect(motors).toBeGreaterThan(100);
  });

  it('7: the tallest condition is 77 in or more, and a paragraph never says "tallest" of a shorter man or "taller than most" of a man under 74 in', () => {
    expect(fits(['tallest'], { height: 76, weight: 200, position: 'LD' })).toBe(false);
    expect(fits(['tallest'], { height: 77, weight: 200, position: 'LD' })).toBe(true);
    for (const { p, r } of sample()) {
      for (const l of r.said === null ? [] : [r.said.text]) {
        if (/tallest/i.test(l)) { expect(p.height, l).toBeGreaterThanOrEqual(77); }
        if (/taller than most/i.test(l)) { expect(p.height, l).toBeGreaterThanOrEqual(74); }
      }
    }
  });
});

describe('final fixes: comps, clashes, work words', () => {

  it('2: a lovedInRoom or sticksUp like never sits beside Egotistical or Looks out for himself (ego, disloyal), over the sample', () => {
    const pairs: [string, string][] = [['sticksUp', 'ego'], ['sticksUp', 'disloyal'], ['lovedInRoom', 'ego'], ['lovedInRoom', 'disloyal']];
    for (const [a, b] of pairs) expect(clash(a, b), `${a} / ${b}`).toBe(true);
    let n = 0;
    for (const { p, likes, chars } of sample()) {
      const shown = [...likes, ...chars];
      if (likes.includes('lovedInRoom') || likes.includes('sticksUp')) n++;
      for (const [a, b] of pairs) expect(shown.includes(a) && shown.includes(b), `${p.id}: ${a} with ${b}`).toBe(false);
    }
    expect(n).toBeGreaterThan(50);
  });

  it('4: his work is his next three growth steps from the season in hand, as the league will draw them (ledger S.34: true of what happens next, so it can change from summer to summer)', () => {
    const st = classes[0]!;
    const next = (s: string): string => { const y = Number(s.slice(0, 4)) + 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; };
    let n = 0, moved = 0;
    for (const p of st.prospects!.slice(0, 60)) {
      const z = (s: string): number => gauss(streamOf(st.seed, p.id, `prospect-grow:${s}`));
      const s1 = st.season, s2 = next(s1), s3 = next(s2);
      expect(characterOf(st, p).work, p.id).toBeCloseTo((z(s1) + z(s2) + z(s3)) / Math.sqrt(3), 12); n++;
      if (characterOf({ ...st, season: next(s1) }, p).work !== characterOf(st, p).work) moved++;
    }
    expect(n).toBe(60);
    expect(moved).toBeGreaterThan(50);
  });
});

describe('a kid who arrives nearly ready is not called slow to develop', () => {
  const R = TUNING.prospects.gap.ready;
  /** The ready draw as `levelAt` makes it (prospects.ts): a ceiling of `R.ceil` or more and his own `prospect:ready` stream under `R.chance`. */
  const fired = (seed: number, id: string, ceil: number): boolean => ceil >= R.ceil && streamOf(seed, id, 'prospect:ready')() < R.chance;
  const words = (st: LeagueState, p: Prospect): string[] => report(watchedBy(st, [p], 15, scout({ ability: 1 })), p)?.character?.words ?? [];
  /** Ids whose growth-timing draw is late enough that a not-ready kid (ceiling under the bar) has "Slow to develop", and whose ready draw fires at a ceiling of 92. */
  const pairs = (): { st: LeagueState; ready: Prospect; plain: Prospect }[] => {
    const st = fresh[0]!, tpl = st.prospects!.find((q) => q.position !== 'G')!, out: { st: LeagueState; ready: Prospect; plain: Prospect }[] = [];
    for (let i = 0; i < 4000 && out.length < 5; i++) {
      const id = `slow${i}`;
      if (gauss(streamOf(st.seed, id, 'prospect-grow:timing')) > -F.early || !fired(st.seed, id, 92)) continue;
      const plain = { ...tpl, id, ceil: R.ceil - 1 }, ready = { ...tpl, id, ceil: 92 };
      if (fired(st.seed, id, plain.ceil) || !words(st, plain).includes('Slow to develop')) continue;
      out.push({ st, ready, plain });
    }
    return out;
  };
  it('a ready kid whose timing draw is late has no "Slow to develop"; the same draw without the ready draw still has it', () => {
    const list = pairs();
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const { st, ready, plain } of list) {
      expect(words(st, plain)).toContain('Slow to develop');
      expect(words(st, ready)).not.toContain('Slow to develop');
    }
  });
});
