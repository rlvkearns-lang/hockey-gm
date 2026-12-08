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
import { findingsOf, groupValues, report, writtenOf } from '../src/report';
import { CATALOGUE, ENTRY, WORDINGS, fits, profileOf, type Body } from '../src/report-findings';
import { TEMPLATES, VOICES, voiceOf, type Voice } from '../src/report-words';
import { readOf, staffView } from '../src/scouting';
import { WORD } from '../src/report-words';
import { fakeSim, leagueFile } from './helpers';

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
const bodyOf = (p: Prospect): Body => ({ height: p.height, position: p.position });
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
    for (const e of CATALOGUE) for (const height of [66, 69, 71, 72, 73, 74, 75, 78]) for (const position of ['C', 'LW', 'RD', 'G']) {
      const body = { height, position };
      if (!fits(e.cond ?? [], body) || (e.for === 'G') !== (position === 'G') && e.for !== undefined) continue;
      expect(WORDINGS[e.key]!.some((w) => fits(w.need, body)), `${e.key} ${height} ${position}`).toBe(true);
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
