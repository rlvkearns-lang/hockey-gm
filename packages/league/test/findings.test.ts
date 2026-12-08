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
import { characterOf, findingsOf, groupValues, report, writtenOf } from '../src/report';
import { CATALOGUE, ENTRY, WORDINGS, fits, profileOf, type Body } from '../src/report-findings';
import { CHAR_OCCASION, CLASH, OCCASION_OF, SUBJECT, TEMPLATES, VOICES, parseWording, voiceOf, type Voice } from '../src/report-words';
import { readOf, staffView } from '../src/scouting';
import { WORD } from '../src/report-words';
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
const bodyOf = (p: Prospect): Body => ({ height: p.height, weight: p.weight, position: p.position });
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
describe('the catalogue and its words', () => {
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

  it('every key has at least five wordings of at most 70 characters, never "club", and at least two tagged to different voices', () => {
    const keys = [...CATALOGUE.map((e) => e.key), '+shot', '+hands', '+skating', '+physical', '+defence', '+mind', '+reflex', '+position', '+glove', '+poise', 'work+', 'work-', 'early', 'late', 'bloom'];
    for (const k of keys) {
      const ws = WORDINGS[k]!;
      expect(ws, k).toBeDefined();
      expect(ws.length, k).toBeGreaterThanOrEqual(5);
      expect(new Set(ws.filter((w) => w.voice !== undefined).map((w) => w.voice)).size, k).toBeGreaterThanOrEqual(2);
      for (const w of ws) { expect(w.text.length, w.text).toBeLessThanOrEqual(70); expect(w.text, w.text).not.toMatch(/club/i); }
    }
  });

  it('every key has a wording for every body it can be said of (so a misread never runs out of words)', () => {
    for (const e of CATALOGUE) for (const height of [66, 69, 71, 72, 73, 74, 75, 78]) for (const weight of [150, 175, 185, 200, 225]) for (const position of ['C', 'LW', 'RD', 'G']) {
      const body = { height, weight, position };
      if (!fits(e.cond ?? [], body) || (e.for === 'G') !== (position === 'G') && e.for !== undefined) continue;
      expect(WORDINGS[e.key]!.some((w) => fits(w.need, body)), `${e.key} ${height} ${weight} ${position}`).toBe(true);
    }
  });

  it('a wording that names a body or a position carries its condition', () => {
    const big = /imposing|big body|throws his weight|towering|huge|massive|big frame|his size|for his size|big man|long and strong|size to play/i;
    const small = /undersized|slight|small for|too small|short for|small frame|small man|light and short/i;
    const forward = /winger|centre|center|faceoff|\bdot\b|\bdraws?\b/i;
    for (const [k, ws] of Object.entries(WORDINGS)) {
      const e = ENTRY[k];
      for (const w of ws) {
        if (big.test(w.text)) expect(w.need.includes('tall') || e?.cond?.includes('tall'), `${k}: ${w.text}`).toBe(true);
        if (small.test(w.text)) expect(w.need.includes('short') || e?.cond?.includes('short'), `${k}: ${w.text}`).toBe(true);
        if (forward.test(w.text)) expect(w.need.some((c) => c === 'F' || c === 'C' || c === 'W') || e?.cond?.some((c) => c === 'C' || c === 'F' || c === 'W'), `${k}: ${w.text}`).toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('voices', () => {
  it('voiceOf is one of the five, fixed by the scout; a numbers leaning is numbers, a size leaning is oldSchool or blunt; all five appear', () => {
    const seen = new Set<Voice>();
    for (let i = 0; i < 300; i++) {
      const s = scout({ id: `scout${1 + (i % 7)}`, name: `Name ${i}`, leaning: (['none', 'size', 'skill', 'numbers', 'small', 'home'] as const)[i % 6] });
      const v = voiceOf(s);
      expect(VOICES).toContain(v);
      expect(voiceOf({ ...s })).toBe(v);
      if (s.leaning === 'numbers') expect(v).toBe('numbers');
      if (s.leaning === 'size') expect(['oldSchool', 'blunt']).toContain(v);
      seen.add(v);
    }
    expect(seen.size).toBe(5);
  });

  it('a scout uses the wordings tagged to his voice for a key when it has any, the untagged ones otherwise', () => {
    const st = classes[0]!;
    let tagged = 0, plain = 0;
    for (const voice of VOICES) {
      const s = scout({ id: `v-${voice}`, name: voice, leaning: voice === 'numbers' ? 'numbers' : 'none' });
      for (const p of st.prospects!.slice(0, 80)) {
        const sv = { ...st, scouts: [s], viewings: { [p.id]: [6] } } as LeagueState;
        const r = report(sv, p, past)!;
        const v = voiceOf(s);
        const keys = writtenOf(sv, p, byOf(sv, p));
        [...keys.likes, ...keys.worries].forEach((k, i) => {
          const line = [...r.likes, ...r.worries][i]!;
          const mine = WORDINGS[k]!.filter((w) => w.voice === v && fits(w.need, bodyOf(p)));
          if (mine.length > 0) { expect(mine.map((w) => w.text), k).toContain(line); tagged++; }
          else { expect(WORDINGS[k]!.filter((w) => w.voice === undefined).map((w) => w.text), k).toContain(line); plain++; }
        });
      }
    }
    expect(tagged).toBeGreaterThan(100);
    expect(plain).toBeGreaterThan(50);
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

  it('no wording names a man to be small or big who is not: a man of 71 in or less holds no big-man word, one of 75 or more no small-man word, a defenceman never a winger, centre or faceoff', () => {
    const big = /imposing|big body|throws his weight|towering|huge|massive|his size|big man|long and strong|size to play/i;
    const small = /undersized|slight|small for|too small|short for|small man|light and short/i;
    let checked = 0;
    for (const { st, p } of everyone()) {
      const r = report(st, p, past)!;
      const lines = [...r.traits, ...r.likes, ...r.worries, r.character!.note, ...(r.word === null ? [] : [r.word.text])];
      for (const l of lines) {
        if (p.height <= 71) expect(l, `${p.height}: ${l}`).not.toMatch(big);
        if (p.height >= 75) expect(l, `${p.height}: ${l}`).not.toMatch(small);
        if (p.position === 'LD' || p.position === 'RD') expect(l, l).not.toMatch(/winger|centre|center|faceoff|\bdot\b|\bdraws?\b/i);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(8000);
  });

  it('the same holds for scouts who misread a lot (ability 0.2, one viewing): a wrong finding still fits the man', () => {
    const big = /imposing|big body|throws his weight|towering|huge|massive|his size|big man|long and strong|size to play/i;
    const small = /undersized|slight|small for|too small|short for|small man|light and short/i;
    let wrong = 0;
    for (const seed of [1, 2, 3]) {
      const st = classState(seed, 3, scout({ ability: 0.2 }));
      for (const p of st.prospects!) {
        const exact = writtenOf(st, p, byOf(st, p), true), got = writtenOf(st, p, byOf(st, p));
        wrong += got.likes.filter((k) => !exact.likes.includes(k)).length + got.worries.filter((k) => !exact.worries.includes(k)).length;
        const r = report(st, p, past)!;
        for (const l of [...r.likes, ...r.worries]) {
          if (p.height <= 71) expect(l).not.toMatch(big);
          if (p.height >= 75) expect(l).not.toMatch(small);
          if (p.position === 'LD' || p.position === 'RD') expect(l).not.toMatch(/winger|centre|center|faceoff|\bdot\b|\bdraws?\b/i);
        }
      }
    }
    expect(wrong).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('character and personality', () => {
  it('words are one to four, strongest first; nothing standing out reads "Neither here nor there" alone; each word has a note of at least five wordings', () => {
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
      expect(r.character!.note.length).toBeLessThan(70);
    }
    expect(alone).toBeGreaterThan(0);
    expect(withPersonality / men).toBeGreaterThanOrEqual(0.35); expect(withPersonality / men).toBeLessThanOrEqual(0.55);
    expect(trouble / men).toBeLessThanOrEqual(0.06); expect(leader / men).toBeLessThanOrEqual(0.08);
    for (const k of ['work+', 'work-', 'lazy', 'early', 'late', 'bloom', 'even', 'lead', 'loyal', 'disloyal', 'ego', 'humble', 'room', 'trouble', 'heart', 'keel', 'quiet', 'vocal', 'dog']) expect(WORDINGS[k]?.length, k).toBeGreaterThanOrEqual(5);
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
describe("the scout's own word", () => {
  it('has at least six templates an occasion across the voices and at least 70 in all, each short, with no "club"', () => {
    let all = 0;
    for (const [occasion, byVoice] of Object.entries(TEMPLATES)) {
      const n = Object.values(byVoice).reduce((s, l) => s + l.length, 0);
      expect(n, occasion).toBeGreaterThanOrEqual(6);
      all += n;
      for (const l of Object.values(byVoice).flat()) { expect(l.length, l).toBeLessThanOrEqual(130); expect(l, l).not.toMatch(/club/i); }
    }
    expect(all).toBeGreaterThanOrEqual(70);
  });

  it('is written for 45 to 75% of the men with 4 or more viewings, in first person within 120 characters, and a class has at most 3% exact repeats from one scout', () => {
    for (const views of [4, 7]) {
      let men = 0, words = 0, repeats = 0, groups = 0;
      for (const seed of SEEDS) {
        const st = classState(seed, views, scout({ ability: 0.55 }));
        const seen = new Map<string, number>();
        for (const p of st.prospects!) {
          men++;
          const r = report(st, p, past)!;
          if (r.word === null) continue;
          words++;
          expect(r.word.text.length, r.word.text).toBeLessThanOrEqual(120);
          expect(r.word.text, r.word.text).not.toMatch(/club|\{|\}/i);
          seen.set(r.word.text, (seen.get(r.word.text) ?? 0) + 1);
        }
        for (const n of seen.values()) repeats += n - 1;
        groups++;
      }
      expect(words / men, `views ${views}`).toBeGreaterThanOrEqual(0.45); expect(words / men, `views ${views}`).toBeLessThanOrEqual(0.75);
      expect(repeats / words, `repeats at ${views}`).toBeLessThanOrEqual(0.03);
      expect(groups).toBe(SEEDS.length);
    }
  });

  it('a word is true of his standing: no "up" word for a man the consensus has in its top 10 or one our staff does not clearly rank ahead, no "down" word unless our rank is clearly worse, no sleeper word for consensus 32 or better', () => {
    const G = TUNING.scouting.gem;
    const rx = (list: readonly string[]): RegExp[] => list.map((raw) => new RegExp('^' + raw.replace(/^[^|]*\|/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+') + '$'));
    const flat = (occ: string): string[] => Object.values(TEMPLATES[occ]!).flat() as string[];
    const UP = rx([...flat('read:up'), ...WORD.up!]), DOWN = rx([...flat('read:down'), ...WORD.down!]);
    const SLEEP = [...rx([...flat('gem'), ...WORD.sleeper!]), /sleep on|sleeping on|overlook|\bsteal\b|late-round|under the radar/i];
    const hit = (list: RegExp[], t: string): boolean => list.some((x) => x.test(t));
    let men = 0, up = 0, down = 0, sleeper = 0, top = 0;
    for (const seed of SEEDS) for (const [ability, views] of [[0.4, 3], [0.9, 7]] as const) for (const lean of ['none', 'size', 'numbers'] as const) {
      const st = classState(seed, views, scout({ ability, leaning: lean }));
      for (const p of st.prospects!) {
        const r = report(st, p, past), v = staffView(st, p);
        if (r === null || !v.scouted) continue;
        men++;
        if (r.word === null) continue;
        const t = r.word.text, c = v.consensus, gap = Math.max(G.min, c * G.share);
        if (hit(UP, t)) { up++; expect(c, t).toBeGreaterThan(10); expect(v.ourRank, t).toBeLessThanOrEqual(c - gap); }
        if (hit(DOWN, t)) { down++; expect(v.ourRank, t).toBeGreaterThanOrEqual(c + gap); }
        if (hit(SLEEP, t)) { sleeper++; expect(c, t).toBeGreaterThanOrEqual(33); }
        if (c <= 10 && /top of the class|best in the class/i.test(t)) top++;
      }
    }
    expect(men).toBeGreaterThanOrEqual(2000);
    expect(up).toBeGreaterThan(0); expect(down).toBeGreaterThan(0); expect(sleeper).toBeGreaterThan(0); expect(top).toBeGreaterThan(0);
  });

  it('builds only on what is known: with 1 or 2 viewings no word is about a like, a worry, his character or a comp; with 3 none about his character or a comp; with 5 or more all of them are written', () => {
    const rx = (occasion: string): RegExp[] => Object.values(TEMPLATES[occasion]!).flat().map((t) => new RegExp(`^${t.replace(/^[A-Za-z ]+\|/, '').replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '.+')}$`));
    const of = (prefix: string): RegExp[] => Object.keys(TEMPLATES).filter((o) => o === prefix || o.startsWith(prefix)).flatMap(rx);
    const like = of('like:'), worry = of('worry:'), char = of('char:'), comp = of('comp');
    const seen = { like: 0, worry: 0, char: 0, comp: 0 };
    for (const views of [1, 2, 3, 6]) {
      for (const seed of [1, 2, 3]) {
        const st = classState(seed, views, scout({ ability: 0.55 }));
        for (const p of st.prospects!) {
          const r = report(st, p, past)!;
          if (r.word === null) continue;
          const t = r.word.text, hit = (list: RegExp[]): boolean => list.some((x) => x.test(t));
          if (views <= 2) { expect(hit(like) || hit(worry), t).toBe(false); }
          if (views <= 4) { expect(hit(char) || hit(comp), t).toBe(false); }
          if (views === 6) { if (hit(like)) seen.like++; if (hit(worry)) seen.worry++; if (hit(char)) seen.char++; if (hit(comp)) seen.comp++; }
        }
      }
    }
    expect(seen.like).toBeGreaterThan(20); expect(seen.worry).toBeGreaterThan(20); expect(seen.char).toBeGreaterThan(5); expect(seen.comp).toBeGreaterThan(5);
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
const tplRx = (raw: string): RegExp => new RegExp('^' + parseWording(raw).text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}|\{\w+\}/g, '.+') + '$');

/** Scouts of every voice, found by id. */
function scoutsByVoice(lean: Scout['leaning'] = 'none', ability = 0.55): Scout[] {
  const out = new Map<Voice, Scout>();
  for (let i = 0; i < 400 && out.size < 5; i++) { const s = scout({ id: `scout${1 + (i % 7)}`, name: `Voice ${i}`, leaning: lean, ability }); if (!out.has(voiceOf(s))) out.set(voiceOf(s), s); }
  return [...out.values()];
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
const SIZE_WORD = /\bsize\b|\bframe\b|\bhis reach\b|\bheight\b|\d'\d|\{height\}/i;
const FORWARD_ONLY = /winger|\bwing\b|\bcentre\b|\bcenter\b|faceoff|\bdot\b|\bdraws?\b|behind the defence|beat the defence|\bwide\b/i;
const CREASE = /\bcrease\b|\bpipes\b|blocker|\bglove\b/i;
type Row = { key: string; w: ReturnType<typeof parseWording>; cond: readonly string[] };
const allWordings = (): Row[] => [
  ...Object.entries(WORDINGS).flatMap(([key, ws]) => ws.map((w) => ({ key, w, cond: (ENTRY[key]?.cond ?? []) as readonly string[] }))),
  ...Object.entries(TEMPLATES).flatMap(([key, by]) => Object.values(by).flat().map((raw) => ({ key, w: parseWording(raw as string), cond: [] as readonly string[] }))),
  ...Object.entries(WORD).flatMap(([key, list]) => list.map((raw) => ({ key: `WORD.${key}`, w: parseWording(raw), cond: [] as readonly string[] }))),
];

describe('fix 1, A: wordings that fit the man', () => {
  it('A1: a wording that names weight, size, frame or height carries a condition: light words 180 lb or less, heavy and weight words 195 lb or more, big-man words 74 in or more, small-man words 71 in or less', () => {
    for (const { key, w, cond } of allWordings()) {
      const has = (c: string): boolean => w.need.includes(c as never) || cond.includes(c);
      const t = `${key}: ${w.text}`;
      if (LIGHT.test(w.text)) expect(has('light'), t).toBe(true);
      else if (HEAVY.test(w.text)) expect(has('heavy'), t).toBe(true);
      if (BIG.test(w.text)) expect(has('tall'), t).toBe(true);
      if (SMALL.test(w.text)) expect(has('short'), t).toBe(true);
      if (SIZE_WORD.test(w.text) && !/^(\+|-)/.test(key) && key !== 'comp') expect(['tall', 'short', 'light', 'heavy'].some(has), t).toBe(true);
    }
  });

  it('A1: no light word at 195 lb or more, no heavy word at 175 lb or less, no big-man word at 71 in or less, no small-man word at 75 in or more (reports of 17,000 men: traits, likes, worries, character, note, word)', () => {
    let lines = 0;
    for (const { p, r } of sample()) {
      for (const l of [...r.traits, ...r.likes, ...r.worries, ...(r.character === null ? [] : [r.character.note]), ...(r.word === null ? [] : [r.word.text])]) {
        lines++;
        const t = `${p.height} in ${p.weight} lb: ${l}`;
        if (p.weight >= 195) expect(l, t).not.toMatch(LIGHT);
        if (p.weight <= 175 && !LIGHT.test(l)) expect(l, t).not.toMatch(HEAVY);
        if (p.height <= 71) expect(l, t).not.toMatch(BIG);
        if (p.height >= 75) expect(l, t).not.toMatch(SMALL);
      }
    }
    expect(lines).toBeGreaterThan(40000);
  });

  it('A1: a wording that names a winger, a centre, the faceoff or beating the defence is for forwards; one that names the crease, the glove or the blocker is for goalies (a net-front skater key aside)', () => {
    for (const { key, w, cond } of allWordings()) {
      const t = `${key}: ${w.text}`;
      if (FORWARD_ONLY.test(w.text)) expect(w.need.some((c) => c === 'F' || c === 'C' || c === 'W') || cond.some((c) => c === 'C' || c === 'F' || c === 'W'), t).toBe(true);
      if (CREASE.test(w.text) && !['netFront', 'noTips', 'like:netFront', 'worry:noTips', '+reflex', '+position', '+glove', '+poise', '-reflex', '-position', '-glove', '-poise'].includes(key)) expect(w.need.includes('G') || ENTRY[key]?.for === 'G' || /^(like|worry):g/.test(key), t).toBe(true);
    }
  });

  it('A2: a rating finding speaks only of its rating: no teammates, room, team player, leader, character, trust, coach, linemates, captain, "his team" or good-kid praise in the wordings of traits, rating likes and worries, facts or their scout words', () => {
    const FORBID = /teammate|\broom\b|team player|leader|character|trust|coach|linemate|captain|\bhis team\b|good kid|nice kid|hard-working|good family|nice guy|good guy/i;
    const personality = new Set(['lovedInRoom', 'sticksUp', 'notTeam', 'selfFirst', 'hotHead']);
    let n = 0;
    for (const { key, w } of allWordings()) {
      const rating = /^[+-]/.test(key) || (ENTRY[key] !== undefined && ENTRY[key]!.group !== 'character' && !personality.has(key)) || /^(like|worry):/.test(key);
      if (!rating) continue;
      n++;
      expect(w.text, `${key}: ${w.text}`).not.toMatch(FORBID);
    }
    expect(n).toBeGreaterThan(400);
  });

  it('A2: a rating finding never claims what its rating does not measure (a dull man is not bright, a no-top-gear man is not a worker, bad penalties are not competing, a passer does not "make everyone better")', () => {
    const no = (key: string, rx: RegExp): void => { for (const w of WORDINGS[key]!) expect(w.text, `${key}: ${w.text}`).not.toMatch(rx); };
    no('dull', /bright|clever|good kid/i); no('noTopGear', /work/i); no('badPenalties', /compet/i); no('passer', /everyone|better/i); no('+physical', /teammate/i);
    no('hotHead', /penalt/i); no('unsteady', /fills? out/i); no('lazy', /\bfile\b|trainers?/i);
  });

  it('A3: with a negative character word shown (Trouble in the room, Egotistical, Looks out for himself, Lazy) the scout\'s word never praises his character or says he is trusted; and no word is built on a finding that a shown finding clashes with', () => {
    const NEG = new Set(['Trouble in the room', 'Egotistical', 'Looks out for himself', 'Lazy']);
    const PRAISE = /trust|good kid|good family|great teammate|glue|captain|leader|loves him|room listens|works harder|nobody works|lives in the gym|never saw a man want it more|no one trains|first on the ice|real thing|I would sign him/i;
    const rxs = Object.entries(TEMPLATES).flatMap(([occ, by]) => Object.values(by).flat().map((raw) => [occ, tplRx(raw as string)] as const));
    let neg = 0, built = 0;
    for (const { p, r, likes, worries, chars } of sample()) {
      if (r.word === null) continue;
      const text = r.word.text;
      if (r.character !== null && r.character.words.some((x) => NEG.has(x))) { neg++; expect(text, `${p.id}: ${r.character.words.join(', ')}`).not.toMatch(PRAISE); }
      const occ = rxs.filter(([, x]) => x.test(text)).map(([o]) => o);
      const on: string[] = [];
      for (const o of occ) {
        if (o.startsWith('like:')) on.push(...likes.filter((k) => OCCASION_OF[k] === o).slice(0, 1));
        if (o.startsWith('worry:')) on.push(...worries.filter((k) => OCCASION_OF[k] === o).slice(0, 1));
        if (o.startsWith('char:')) on.push(...chars.filter((k) => CHAR_OCCASION[k] === o));
      }
      for (const k of on) { built++; for (const s of [...likes, ...worries, ...chars]) expect(clash(k, s), `${p.id}: "${text}" is built on ${k}, and ${s} is shown`).toBe(false); }
    }
    expect(neg).toBeGreaterThan(100); expect(built).toBeGreaterThan(1000);
  });

  it('A4: Dog on a bone and Driven are never shown with Casual or Lazy', () => {
    let dogs = 0;
    for (const { r } of sample()) {
      const w = r.character?.words ?? [];
      if (w.includes('Dog on a bone')) dogs++;
      if (w.includes('Dog on a bone') || w.includes('Driven')) { expect(w).not.toContain('Casual'); expect(w).not.toContain('Lazy'); }
    }
    expect(dogs).toBeGreaterThan(50);
  });

  it('A5: a league fact says nothing about how he played: no "stands out", "holds his own", "thriving", "dominates", "produces", "well above" in strongLeague or weakLeague wordings', () => {
    for (const k of ['strongLeague', 'weakLeague']) for (const w of WORDINGS[k]!) expect(w.text, `${k}: ${w.text}`).not.toMatch(/stands? out|holds? his own|thriv|dominat|produc|well above|plays well|beating up/i);
  });

  it('A6: every worry occasion has at least eight templates (every like occasion six), and no template is one scout\'s word for more than 6% of his words in a class (a scout of each voice, 7 classes)', () => {
    for (const [occ, by] of Object.entries(TEMPLATES)) {
      const n = Object.values(by).reduce((s, l) => s + l.length, 0);
      if (occ.startsWith('worry:')) expect(n, occ).toBeGreaterThanOrEqual(8);
      if (occ.startsWith('like:')) expect(n, occ).toBeGreaterThanOrEqual(6);
    }
    const rxs = [...Object.entries(TEMPLATES).flatMap(([occ, by]) => Object.values(by).flat().map((raw) => [`${occ}: ${raw}`, tplRx(raw as string)] as const)), ...Object.entries(WORD).flatMap(([k, list]) => list.map((raw) => [`WORD.${k}: ${raw}`, tplRx(raw)] as const))];
    let worst = 0, checked = 0;
    const over = new Map<string, number>();
    for (const seed of SEEDS) for (const s of scoutsByVoice('none', 0.55)) {
      const st = classState(seed, 6, s), count = new Map<string, number>();
      let words = 0;
      for (const p of st.prospects!) {
        const r = report(st, p, past)!;
        if (r.word === null) continue;
        words++;
        const hit = rxs.find(([, x]) => x.test(r.word!.text));
        if (hit !== undefined) count.set(hit[0], (count.get(hit[0]) ?? 0) + 1);
      }
      for (const [t, n] of count) { worst = Math.max(worst, n / words); if (n / words > 0.06) over.set(`${voiceOf(s)} ${t}`, Math.max(over.get(`${voiceOf(s)} ${t}`) ?? 0, n / words)); }
      checked++;
    }
    expect([...over].map(([t, x]) => `${(x * 100).toFixed(1)}% ${t}`).sort(), 'templates over 6%').toEqual([]);
    expect(checked).toBe(SEEDS.length * 5);
    expect(worst).toBeGreaterThan(0);
  });
});

describe('fix 1, C: from the task review', () => {
  it('C1: a size-leaning or small-leaning scout never says a big-man word of a man under 74 in or a small-man word of a man over 71, even with no template that fits (the old fallback line is gone or fitted)', () => {
    let far = 0;
    for (const lean of ['size', 'small'] as const) for (const seed of [1, 2, 3, 4]) for (const s of scoutsByVoice(lean, 0.7)) {
      const st = classState(seed, 8, s);
      for (const p of st.prospects!) {
        const r = report(st, p, past)!;
        if (r.word === null) continue;
        far++;
        if (p.height <= 73) expect(r.word.text, `${p.height}: ${r.word.text}`).not.toMatch(BIG);       // a big-man word is for 74 in or more, a small-man word for 71 or less: the men between get neither
        if (p.height >= 72) expect(r.word.text, `${p.height}: ${r.word.text}`).not.toMatch(SMALL);
      }
    }
    expect(far).toBeGreaterThan(1000);
  });

  it('C2: no work- / Lazy / Casual wording or template praises his work (hours, gym, first on the ice, driven, hardest)', () => {
    const PRAISE = /puts in more|more than the rest|extra hours|lives in the gym|first on the ice|first one in|hardest|every off-season|takes the work seriously|great attitude|driven|works harder|never seen a man want it more|goes at it/i;
    for (const k of ['work-', 'lazy']) for (const w of WORDINGS[k]!) expect(w.text, `${k}: ${w.text}`).not.toMatch(PRAISE);
    for (const raw of Object.values(TEMPLATES['char:work-']!).flat()) expect(raw as string, 'char:work-').not.toMatch(PRAISE);
    for (const raw of WORD['work-']!) expect(raw, 'WORD.work-').not.toMatch(PRAISE);
  });

  it('C3: only the standing occasions (read:*, gem) and the standing one-liners speak of rank, the board, a slot, taking or passing: no leaning, like, worry, character or comp template does', () => {
    const RANK = /\bI rate\b|\brate (him|\{last\})\b|\brated\b|\brank\w*|\bboard\b|\bslot\b|\bhigher\b|\blower\b|ahead of the (rest|board|class)|\bearlier\b|\bsleep\w*|\bsteal\b|overlook|\bpick\w*|\bdraft\w*|\btake him\b|\btake size\b|\bgive me\b|\bI would take\b|\bpass(?:ing)? on\b|\bI would pass\b|\bpass at\b|\bsign him\b|\bbetting\b|first round|top of the class|best in the class/i;
    let n = 0;
    for (const [occ, by] of Object.entries(TEMPLATES)) {
      if (occ.startsWith('read:') || occ === 'gem') continue;
      for (const raw of Object.values(by).flat()) { n++; expect(raw as string, occ).not.toMatch(RANK); }
    }
    for (const [k, list] of Object.entries(WORD)) { if (['up', 'down', 'sleeper', 'agree', 'top'].includes(k)) continue; for (const raw of list) expect(raw, `WORD.${k}`).not.toMatch(RANK); }
    expect(n).toBeGreaterThan(200);
  });

  it('C4: a like or a worry is told in the words of the finding itself: each key has its occasion, and the word of a man is the one of his first written finding of that kind that has one', () => {
    for (const e of CATALOGUE) { if (e.group === 'fact' || e.group === 'character' || e.key === 'sticksUp') continue; expect(OCCASION_OF[e.key], e.key).toBeDefined(); expect(TEMPLATES[OCCASION_OF[e.key]!], e.key).toBeDefined(); }
    const rxs = Object.entries(TEMPLATES).filter(([o]) => /^(like|worry):/.test(o)).flatMap(([occ, by]) => Object.values(by).flat().map((raw) => [occ, tplRx(raw as string)] as const));
    let told = 0;
    for (const { p, r, likes, worries } of sample()) {
      if (r.word === null) continue;
      const occ = [...new Set(rxs.filter(([, x]) => x.test(r.word!.text)).map(([o]) => o))];
      if (occ.length === 0) continue;
      told++;
      const mine = [likes.map((k) => OCCASION_OF[k]).find((o) => o !== undefined), worries.map((k) => OCCASION_OF[k]).find((o) => o !== undefined)];
      expect(occ.some((o) => mine.includes(o)), `${p.id}: "${r.word.text}" from ${occ.join('/')} but his findings tell ${mine.join('/')}`).toBe(true);
    }
    expect(told).toBeGreaterThan(1500);
  });

  it('C4: a disciplined like is never told as "thinks the game faster", a durable like never as "wins the battles along the boards", a noTips worry never as "turns the puck over"', () => {
    const texts = (k: string): string[] => Object.values(TEMPLATES[OCCASION_OF[k]!]!).flat() as string[];
    for (const t of texts('disciplined')) expect(t).not.toMatch(/faster|thinks the game|late in a game|head for/i);
    for (const t of texts('durable')) expect(t).not.toMatch(/battles|boards|hard way|go through a wall/i);
    for (const t of texts('noTips')) expect(t).not.toMatch(/turns the puck over|gives it away|loses the puck/i);
  });

  it('C5: pairs that cannot sit in one report: strong or big with thin, old with late or bloom, selfFirst with Humble, pest with disciplined, a shown trouble with lovedInRoom or sticksUp, notTeam with Loved in the room, hotHead with Even keel, dog with lazy or work-', () => {
    const pairs: [string, string][] = [['strong', 'thin'], ['big', 'thin'], ['old', 'late'], ['old', 'bloom'], ['selfFirst', 'humble'], ['pest', 'disciplined'], ['lovedInRoom', 'trouble'], ['sticksUp', 'trouble'], ['notTeam', 'room'], ['hotHead', 'keel'], ['dog', 'lazy'], ['dog', 'work-']];
    for (const [a, b] of pairs) expect(clash(a, b), `${a} / ${b}`).toBe(true);
    for (const { p, likes, worries, chars } of sample()) {
      const shown = [...likes, ...worries, ...chars];
      for (const [a, b] of pairs) expect(shown.includes(a) && shown.includes(b), `${p.id}: ${a} with ${b}`).toBe(false);
    }
  });

  it('C5: "even" and the character notes are what a scout would say (nothing about a report, a flag, a file or a screen)', () => {
    for (const k of ['even', 'work+', 'work-', 'lazy', 'early', 'late', 'bloom', 'lead', 'loyal', 'disloyal', 'ego', 'humble', 'room', 'trouble', 'heart', 'keel', 'quiet', 'vocal', 'dog'])
      for (const w of WORDINGS[k]!) expect(w.text, `${k}: ${w.text}`).not.toMatch(/report|\bflags?\b|\bfile\b|\bnotes?\b|screen|the data|nothing to say/i);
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
describe('fix 2: wordings', () => {
  /** A man's character praised: said only where the report shows a positive character finding (`char:work+`, `char:lead`, the personality keys). */
  const KID = /\b(nice|lovely|good|great|sweet|fine|bright|calm|unflappable|sensitive|decent|polite|humble|smart|bright|calm) kid\b|\bpolite\b/i;
  const PRAISE = /trust|gentle|nice kid|lovely kid|good kid|great kid|sweet kid|polite|good family|great teammate|glue|captain|leader|loves him|room listens|works harder|nobody works|lives in the gym|never saw a man want it more|no one trains|first on the ice|real thing|I would sign him/i;
  /** Keys and occasions where a positive character finding is what is told (so a word of the man's character may be kind there). */
  const KIND = new Set(['work+', 'lead', 'loyal', 'humble', 'room', 'keel', 'even', 'dog', 'lovedInRoom', 'sticksUp', 'char:work+', 'char:lead', 'WORD.work+']);
  const worryKeys = (): string[] => CATALOGUE.filter((e) => e.kind === 'worry').map((e) => e.key);
  const textsOf = (key: string): string[] => [...WORDINGS[key]!.map((w) => w.text), ...Object.values(TEMPLATES[OCCASION_OF[key]!]!).flat().map((raw) => parseWording(raw as string).text)];

  it('1: no "nice kid", "lovely kid", "good kid", "great kid", "sweet kid", "polite" (or any kid with a praising adjective) outside the positive character wordings: every table, every voice', () => {
    let n = 0;
    for (const { key, w } of allWordings()) {
      if (KIND.has(key)) continue;
      n++;
      expect(w.text, `${key}: ${w.text}`).not.toMatch(KID);
    }
    expect(n).toBeGreaterThan(900);
  });

  it('1: a man shown with a negative character word (Trouble in the room, Egotistical, Looks out for himself, Lazy, Casual) hears no praise of his character from any occasion his word can come from: every template of every voice, statically', () => {
    const OUT = new Set(['char:work+', 'char:lead']);   // the only occasions gated on a positive character finding (`wordOf` leaves them out when a bad word is shown)
    let n = 0;
    for (const [occ, by] of Object.entries(TEMPLATES)) {
      if (OUT.has(occ)) continue;
      for (const [voice, list] of Object.entries(by)) for (const raw of list as readonly string[]) { n++; expect(raw, `${occ} (${voice})`).not.toMatch(PRAISE); }
    }
    for (const [k, list] of Object.entries(WORD)) { if (k === 'work+') continue; for (const raw of list) { n++; expect(raw, `WORD.${k}`).not.toMatch(PRAISE); } }
    expect(n).toBeGreaterThan(400);
  });

  it('1: a warm scout (and every other voice) never praises the character of a man shown with a negative character word, over seven classes (the case is built: the men are counted)', () => {
    const NEG = new Set(['Trouble in the room', 'Egotistical', 'Looks out for himself', 'Lazy', 'Casual']);
    let neg = 0, words = 0;
    for (const s of scoutsByVoice('none', 0.55)) for (const seed of SEEDS) {
      const st = classState(seed, 7, s);
      for (const p of st.prospects!) {
        const r = report(st, p, past)!;
        if (r.character === null || !r.character.words.some((x) => NEG.has(x))) continue;
        neg++;
        if (r.word === null) continue;
        words++;
        expect(r.word.text, `${voiceOf(s)} ${p.id}: ${r.character.words.join(', ')}`).not.toMatch(PRAISE);
      }
    }
    expect(neg).toBeGreaterThan(300); expect(words).toBeGreaterThan(100);
  });

  it('2: no effort praise under a negative key: no worry wording and no worry template says works at, working on, tries hard, wants to do, gentle, will improve, will come with work, puts in the work', () => {
    const EFFORT = /works? at\b|working (on|at)|tries hard|trying hard|wants? to do|gentle|will improve|will come with work|puts? in the work/i;
    let n = 0;
    for (const k of worryKeys()) for (const w of WORDINGS[k]!) { n++; expect(w.text, `${k}: ${w.text}`).not.toMatch(EFFORT); }
    for (const [occ, by] of Object.entries(TEMPLATES)) {
      if (!occ.startsWith('worry:')) continue;
      for (const raw of Object.values(by).flat()) { n++; expect(raw as string, occ).not.toMatch(EFFORT); }
    }
    expect(n).toBeGreaterThan(300);
  });

  it('3: a word is true of every key of its occasion: blocking and sticks, power and finishing are told apart', () => {
    const NOT: [string, RegExp][] = [
      ['bodyOnLine', /stick|poke/i], ['stick', /block/i], ['weakShot', /finish/i], ['noFinish', /power|heavy|weight|pace|zip|heat|velocity|scare|soft shot/i],
      ['wildSlap', /finish/i], ['noBlocks', /stick/i], ['poorStick', /block|pay the price/i],
    ];
    for (const [k, rx] of NOT) for (const t of textsOf(k)) expect(t, `${k}: ${t}`).not.toMatch(rx);
    for (const [a, b] of [['bodyOnLine', 'stick'], ['weakShot', 'noFinish'], ['weakShot', 'wildSlap'], ['noFinish', 'wildSlap'], ['noBlocks', 'poorStick']]) expect(OCCASION_OF[a!], `${a} / ${b}`).not.toBe(OCCASION_OF[b!]);
    for (const [k] of NOT) {
      const occ = OCCASION_OF[k]!, n = Object.values(TEMPLATES[occ]!).reduce((s, l) => s + l.length, 0);
      expect(n, occ).toBeGreaterThanOrEqual(occ.startsWith('worry:') ? 8 : 6);
    }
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

  it('5: the +mind wordings of every voice speak of the mind only: no tough, fight, battle, never quits, heart', () => {
    const voices = new Set<string>();
    for (const w of WORDINGS['+mind']!) { expect(w.text, w.text).not.toMatch(/tough|fight|battl|never quits|heart/i); voices.add(w.voice ?? 'plain'); }
    expect(voices.size).toBe(5);
  });

  it('6: a wording with "wing" is for wingers: a centre or a defenceman never gets one (traits, likes, worries, note, word)', () => {
    const WING = /\bwing(er)?s?\b/i;
    for (const { key, w } of allWordings()) if (WING.test(w.text)) expect(w.need.includes('W') || ENTRY[key]?.cond?.includes('W'), `${key}: ${w.text}`).toBe(true);
    let seen = 0;
    for (const { p, r } of sample()) {
      const lines = [...r.traits, ...r.likes, ...r.worries, ...(r.character === null ? [] : [r.character.note]), ...(r.word === null ? [] : [r.word.text])];
      if (p.position === 'C' || p.position === 'LD' || p.position === 'RD') for (const l of lines) expect(l, `${p.position}: ${l}`).not.toMatch(WING);
      else if (p.position === 'LW' || p.position === 'RW') seen += lines.filter((l) => WING.test(l)).length;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('7: "Among the tallest in the class" is for men of 77 in or more; under that the numbers voice says taller than most', () => {
    for (const { key, w } of allWordings()) if (/tallest/i.test(w.text)) expect(w.need.includes('tallest' as never), `${key}: ${w.text}`).toBe(true);
    expect(fits(['tallest'], { height: 76, weight: 200, position: 'LD' })).toBe(false);
    expect(fits(['tallest'], { height: 77, weight: 200, position: 'LD' })).toBe(true);
    let tallest = 0, taller = 0;
    for (const { p, r } of sample()) {
      for (const l of [...r.traits, ...r.likes, ...r.worries, ...(r.word === null ? [] : [r.word.text])]) {
        if (/tallest/i.test(l)) { tallest++; expect(p.height, l).toBeGreaterThanOrEqual(77); }
        if (/taller than most/i.test(l)) { taller++; expect(p.height, l).toBeGreaterThanOrEqual(74); }
      }
    }
    expect(tallest + taller).toBeGreaterThan(0);
  });
});

describe('final fixes: comps, clashes, work words', () => {
  it('1: every comp template of every voice is a plain likeness: no opinion of the real man, no past tense about him (counted so an empty loop cannot pass)', () => {
    const BAD = /\b(loved?|joy|good thing|I like|favou?rite|great|fan of|was|did|played|used to|His name was)\b/i;
    let n = 0;
    for (const voice of VOICES) {
      const list = (TEMPLATES.comp as Partial<Record<Voice, readonly string[]>>)[voice] ?? [];
      expect(list.length, voice).toBeGreaterThanOrEqual(8);
      for (const raw of list) { n++; expect(raw, `${voice}: ${raw}`).not.toMatch(BAD); expect(raw, raw).toContain('{comp}'); }
    }
    expect(n).toBeGreaterThanOrEqual(40);
  });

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

  it('3: bigAndMoves is not a gentle giant', () => {
    for (const w of WORDINGS.bigAndMoves!) expect(w.text).not.toMatch(/gentle/i);
    expect(WORDINGS.bigAndMoves!.some((w) => w.text === 'Big man who moves beautifully on skates')).toBe(true);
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
