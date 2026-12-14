/** Personas, tags, the paragraph engine and the new report fields. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { loadFromJson, newLeague, saveToJson, TUNING, type LeagueState, type Prospect, type ProspectsFile, type Scout } from '../src/index';
import { join, paragraph, personasOf, pickPart, pieces, standingOf, tagsOf, type Persona, type SaidInput } from '../src/scout-voice';
import { BANKS, parsePart, type Standing } from '../src/voices/bank';
import { report, type Finding } from '../src/report';
import { makeStaff } from '../src/scouting';
import { leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const past = (compsJson as unknown as CompsFile).players;
const HEDGE = /\b(might|maybe|perhaps|probably|could be|not sure|I think|I guess)\b/i;
const plain = BANKS.plain!;

const classOf = (st: LeagueState): Prospect[] => st.prospects!.filter((p) => p.club === null && p.year === 2027);
/** Every class member watched `views` times, each by one scout in turn. */
function watched(st: LeagueState, views: number, scouts: Scout[] = st.scouts!): LeagueState {
  const viewings: Record<string, number[]> = {};
  classOf(st).forEach((p, i) => { const v = scouts.map(() => 0); v[i % scouts.length] = views; viewings[p.id] = v; });
  return { ...st, scouts, viewings };
}
/** One man watched `views` times by his one scout (index `who`). */
const one = (st: LeagueState, p: Prospect, views: number, who = 1): LeagueState => ({ ...st, viewings: { [p.id]: st.scouts!.map((_, i) => (i === who ? views : 0)) } });
const fill = (text: string, slots: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => slots[k]!);

let base: LeagueState;
let five: LeagueState;
beforeAll(() => {
  base = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  five = watched(base, 5);
}, 240000);

const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
const staffOf = (seed: number): Scout[] => makeStaff(seed, new Set());

describe('personasOf', () => {
  it('gives the seven scouts of a game seven different voices, a numbers scout the numbers voice, and is the same every time', () => {
    for (const seed of seeds) {
      const scouts = staffOf(seed), a = personasOf(seed, scouts);
      expect(new Set([...a.values()].map((x) => x.voice)).size, `seed ${seed}`).toBe(7);
      const numbersScout = scouts.find((s) => s.leaning === 'numbers');      // the first of them: a second one finds the voice taken
      if (numbersScout !== undefined) expect(a.get(numbersScout.id)!.voice).toBe('numbers');
      expect(personasOf(seed, scouts)).toEqual(a);
    }
  });

  it('draws every talk length and every tone across seeds, and a pair of pet openings that differ', () => {
    const talks = new Set<number>(), tones = new Set<string>();
    for (const seed of seeds) for (const p of personasOf(seed, staffOf(seed)).values()) {
      talks.add(p.talk); tones.add(p.tone);
      expect(p.pet.open[0]).not.toBe(p.pet.open[1]);
      expect(p.pet.open.every((i) => i >= 0 && i < 12)).toBe(true);
      expect(p.pet.signoff).toBeGreaterThanOrEqual(0); expect(p.pet.signoff).toBeLessThan(6);
    }
    expect([...talks].sort()).toEqual([1, 2, 3]);
    expect([...tones].sort()).toEqual(['even', 'hedge', 'sure']);
  });

  it('reads tone from the scout\'s sureness against the mean and spread of the staff', () => {
    const M = TUNING.scouting.sure;
    const mk = (sure: number): Scout => ({ id: 'x', name: 'X', region: 'any', ability: 0.5, leaning: 'none', sure });
    expect(personasOf(1, [mk(M.mean - M.sd / 2)]).get('x')!.tone).toBe('sure');
    expect(personasOf(1, [mk(M.mean + M.sd / 2)]).get('x')!.tone).toBe('hedge');
    expect(personasOf(1, [mk(M.mean)]).get('x')!.tone).toBe('even');
  });

  it('starts the walk over past eleven scouts', () => {
    const many = Array.from({ length: 13 }, (_, i): Scout => ({ id: `s${i}`, name: `S${i}`, region: 'any', ability: 0.5, leaning: 'none', sure: 1 }));
    const m = personasOf(3, many);
    expect(m.size).toBe(13);
    expect(new Set([...m.values()].slice(0, 11).map((x) => x.voice)).size).toBe(11);
  });
});

describe('standingOf', () => {
  const G = TUNING.scouting.gem, gap = (c: number): number => Math.max(G.min, c * G.share);
  it('names where the staff has a man against the board', () => {
    expect(standingOf(3, 5)).toBe('top');
    expect(standingOf(20 - gap(20), 20)).toBe('up');
    expect(standingOf(60 - gap(60), 60)).toBe('sleeper');
    expect(standingOf(20 + gap(20), 20)).toBe('down');
    expect(standingOf(60 + gap(60), 60)).toBe('down');
    expect(standingOf(40, 41)).toBe('agree');
  });
});

describe('join', () => {
  it('lower-cases the clause unless it starts with I or a slot', () => {
    expect(join('My one worry:', 'His feet are slow.')).toBe('My one worry: his feet are slow.');
    expect(join('I will say this,', "I'd take him.")).toBe("I will say this, I'd take him.");
    expect(join('I will say this,', 'I like him.')).toBe('I will say this, I like him.');
    expect(join('Look:', '{last} can skate.')).toBe('Look: {last} can skate.');
  });
});

describe('pickPart', () => {
  it('returns every part once over consecutive places', () => {
    const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (const offset of [0, 5, 123456789]) expect(Array.from({ length: pool.length }, (_, i) => pickPart(pool, 40 + i, offset)).sort()).toEqual(pool);
  });
});

describe('tagsOf', () => {
  const known = { type: true, traits: true, likes: true, worries: true, comp: true, character: true };
  const f = (key: string, kind: Finding['kind'], strength = 5): Finding => ({ key, kind, strength });
  it('makes one tag of a trait and a like of one group carrying both keys, none of a character like, and a concern from a fact', () => {
    const t = tagsOf([f('+shot', 'trait', 6), f('+hands', 'trait', 4)], { likes: ['quickRelease', 'lovedInRoom', 'big'], worries: ['thin'] }, known);
    expect(t.strengths).toEqual([{ tag: 'shot', keys: ['+shot', 'quickRelease'] }, { tag: 'hands', keys: ['+hands'] }, { tag: 'size', keys: ['big'] }]);
    expect(t.concerns).toEqual([{ tag: 'thin', keys: ['thin'] }]);
  });
  it('adds a like\'s key to a tag already held even when three tags are full, and two character worries to one attitude concern', () => {
    const t = tagsOf([f('+shot', 'trait', 9), f('+hands', 'trait', 8)], { likes: ['big', 'passer'], worries: ['hotHead', 'selfFirst', 'thin'] }, known);
    expect(t.strengths).toEqual([{ tag: 'shot', keys: ['+shot'] }, { tag: 'hands', keys: ['+hands', 'passer'] }, { tag: 'size', keys: ['big'] }]);
    expect(t.concerns).toEqual([{ tag: 'attitude', keys: ['hotHead', 'selfFirst'] }, { tag: 'thin', keys: ['thin'] }]);
  });
  it('maps a character worry to attitude and facts to their tags', () => {
    const t = tagsOf([], { likes: ['young', 'strongLeague', 'producer', 'motor'], worries: ['hotHead', 'old', 'weakLeague', 'thin'] }, known);
    expect(t.strengths.map((x) => x.tag)).toEqual(['age', 'league', 'numbers']);
    expect(t.concerns.map((x) => x.tag)).toEqual(['attitude', 'thin']);       // age and league are praised already
  });
  it('never shows a tag on both sides: the worry is skipped and the next takes its place', () => {
    const t = tagsOf([], { likes: ['quickRelease'], worries: ['weakShot', 'thin', 'old'] }, known);
    expect(t.strengths).toEqual([{ tag: 'shot', keys: ['quickRelease'] }]);
    expect(t.concerns).toEqual([{ tag: 'thin', keys: ['thin'] }, { tag: 'age', keys: ['old'] }]);
    expect(tagsOf([], { likes: ['quickRelease'], worries: ['weakShot'] }, known).concerns).toEqual([]);
  });
  it('gives two empty lists when nothing is known, and never too many', () => {
    const none = { type: false, traits: false, likes: false, worries: false, comp: false, character: false };
    expect(tagsOf([f('+shot', 'trait')], { likes: ['big'], worries: ['thin'] }, none)).toEqual({ strengths: [], concerns: [] });
    const t = tagsOf([f('+shot', 'trait', 9), f('+hands', 'trait', 8), f('+skating', 'trait', 7), f('+mind', 'trait', 6)], { likes: ['big', 'young'], worries: ['thin', 'old', 'small'] }, known);
    expect(t.strengths.length).toBeLessThanOrEqual(3); expect(t.concerns.length).toBeLessThanOrEqual(2);
  });
});

describe('pieces and paragraph', () => {
  const slots = { last: 'Smith', height: "6'0\"", team: 'Reds', league: 'WHL' };
  const body = { height: 72, weight: 190, position: 'C' };
  const persona = (talk: 1 | 2 | 3, over: Partial<Persona> = {}): Persona => ({ voice: 'plain', talk, tone: 'even', comps: false, pet: { open: [0, 1], signoff: 0 }, ...over });
  const input = (talk: 1 | 2 | 3, over: Partial<SaidInput> = {}, p: Partial<Persona> = {}): SaidInput => ({
    scoutId: 'scout2', persona: persona(talk, p), prospectId: 'p2027-14', body,
    strength: { tag: 'shot', keys: ['+shot'] }, concern: { tag: 'skating', keys: ['slowFeet'] }, standing: 'agree', lean: null, slots, ...over,
  });

  it('talk 1 on an agreeing man prints only the strength', () => {
    const i = input(1), pc = pieces(i);
    expect(pc.first).not.toBeNull();
    expect(paragraph(i)).toBe(fill(pc.first!, slots));
  });

  it('talk 1 on a man we rate clearly lower prints only the verdict', () => {
    const i = input(1, { standing: 'down' }), text = paragraph(i)!;
    expect(plain.verdict.down.map((v) => fill(parsePart(v).text, slots))).toContain(text);
  });

  it('talk 2 prints the strength then the worry with a turn between', () => {
    const i = input(2), pc = pieces(i), text = paragraph(i)!;
    const turns = plain.turn.map((t) => `${pc.first} ${join(t, pc.worry!)}`.replace(/\{(\w+)\}/g, (_, k: string) => slots[k as keyof typeof slots]!));
    expect(turns).toContain(text);
  });

  it('a worry with no strength before it has no turn', () => {
    const i = input(2, { strength: null, standing: null }), text = paragraph(i)!;
    expect(text).toBe(fill(pieces(i).worry!, slots));
    expect(text[0]).toMatch(/[A-Z]/);
    for (const t of plain.turn) expect(text.startsWith(t)).toBe(false);
  });

  it('talk 3 prints all three', () => {
    const i = input(3), pc = pieces(i), text = paragraph(i)!;
    expect(pc.first && pc.worry && pc.last).toBeTruthy();
    expect(text.startsWith(fill(pc.first!, slots))).toBe(true);
    expect(text.endsWith(fill(pc.last!, slots))).toBe(true);
    expect(text.length).toBeGreaterThan(fill(pc.first!, slots).length + fill(pc.last!, slots).length + 10);
  });

  it('when we are far from the board the verdict is kept first, then the strength', () => {
    const i = input(2, { standing: 'up' }), text = paragraph(i)!, pc = pieces(i);
    expect(text).toBe(fill(`${pc.first!} ${pc.last!}`, slots));
    expect(pc.worry).not.toBeNull();
  });

  it('says a comp when the persona does and there is one, and fills it', () => {
    const i = input(3, { standing: 'top', slots: { ...slots, comp: 'Ray Quill' } }, { comps: true }), text = paragraph(i)!;
    expect(text).toContain('Ray Quill'); expect(text).not.toContain('{');
  });

  it('never carries a hedge from a sure persona, over every tag, standing and place', () => {
    const tags = [...Object.keys(plain.strength)];
    for (const tag of tags) for (const standing of ['top', 'up', 'sleeper', 'down', 'agree'] as Standing[]) for (let n = 0; n < 24; n++) {
      const text = paragraph(input(3, { strength: { tag: tag as never, keys: [] }, standing, prospectId: `p2027-${n}`, slots: { ...slots, comp: 'Ray Quill' } }, { tone: 'sure', comps: n % 2 === 0 }))!;
      expect(HEDGE.test(text), text).toBe(false);
    }
  });

  it('with a size scout on a short man, falls through to parts said of anyone and never throws', () => {
    const i = input(3, { body: { height: 69, weight: 170, position: 'C' }, lean: 'size' });
    const pc = pieces(i);
    expect(pc.first).not.toBeNull();
    for (const l of plain.lean.size) expect(pc.first).not.toBe(parsePart(l).text);
    expect(() => paragraph(i)).not.toThrow();
    expect(paragraph(i)).not.toContain('{');
  });

  it('says a clause keyed to a finding only when that key is among the tag\'s keys', () => {
    const keyedOf = (key: string): string[] => plain.strength.shot.map(parsePart).filter((x) => x.keys.includes(key)).map((x) => x.text);
    const quick = keyedOf('quickRelease');
    expect(quick.length).toBeGreaterThan(0);
    const firsts = (keys: string[]): string[] => Array.from({ length: 30 }, (_, n) => pieces(input(1, { strength: { tag: 'shot', keys }, prospectId: `p2027-${n}` })).first!);
    expect(firsts(['+shot', 'quickRelease']).some((t) => quick.some((q) => t.endsWith(q.slice(1))))).toBe(true);
    expect(firsts(['+shot']).some((t) => quick.some((q) => t.endsWith(q.slice(1))))).toBe(false);
  });

  it('with nothing to say gives three nulls and no paragraph', () => {
    const i = input(3, { strength: null, concern: null, standing: null, lean: null });
    expect(pieces(i)).toEqual({ first: null, worry: null, last: null });
    expect(paragraph(i)).toBeNull();
  });
});

describe('what a staff says over a class', () => {
  const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+?');
  const FACT_TAGS = ['fitness', 'size', 'age', 'league', 'numbers'];
  /** Each scout of the staff alone has seen the whole class `views` times: his paragraphs, by scout id. */
  const saidBy = (views: number): Map<string, string[]> => {
    const out = new Map<string, string[]>();
    base.scouts!.forEach((s, i) => {
      const viewings: Record<string, number[]> = {};
      for (const p of classOf(base)) viewings[p.id] = base.scouts!.map((_, k) => (k === i ? views : 0));
      const st = { ...base, viewings };
      out.set(s.id, classOf(st).map((p) => report(st, p, past)?.said?.text ?? null).filter((t): t is string => t !== null));
    });
    return out;
  };
  let said: Map<number, Map<string, string[]>>;
  beforeAll(() => { said = new Map([2, 3, 5].map((v) => [v, saidBy(v)])); }, 240000);
  /** The strength clauses of a voice found in a paragraph, with their tag and keys. */
  const strengthsIn = (voice: string, text: string): { tag: string; text: string; keyed: boolean }[] =>
    Object.entries(BANKS[voice as 'plain']!.strength).flatMap(([tag, raws]) => raws.map(parsePart).filter((x) => new RegExp(esc(x.text.slice(1)), 'i').test(text)).map((x) => ({ tag, text: x.text, keyed: x.keys.length > 0 })));

  it('says a clause keyed to a finding, and leads with fact strengths too', () => {
    const personas = personasOf(base.seed, base.scouts!);
    let keyed = 0; const factLeads = new Set<string>();
    for (const byScout of said.values()) for (const [id, texts] of byScout) for (const t of texts) for (const x of strengthsIn(personas.get(id)!.voice, t)) {
      if (x.keyed) keyed++;
      if (FACT_TAGS.includes(x.tag)) factLeads.add(x.tag);
    }
    expect(keyed).toBeGreaterThan(0);
    expect(factLeads.size).toBeGreaterThanOrEqual(2);
  });

  it('every voice on the staff uses at least 12 different strength clauses over the class', () => {
    const personas = personasOf(base.seed, base.scouts!);
    for (const s of base.scouts!) {
      const voice = personas.get(s.id)!.voice, used = new Set<string>();
      for (const byScout of said.values()) for (const t of byScout.get(s.id)!) for (const x of strengthsIn(voice, t)) used.add(x.text);
      expect(used.size, `${s.id} ${voice}`).toBeGreaterThanOrEqual(12);
    }
  });

  it('no scout ends more than a third of his reports with his sign-off', () => {
    const personas = personasOf(base.seed, base.scouts!);
    for (const [views, byScout] of said) for (const s of base.scouts!) {
      const pe = personas.get(s.id)!, sign = BANKS[pe.voice]!.signoff[pe.pet.signoff]!, texts = byScout.get(s.id)!;
      expect(texts.length).toBeGreaterThan(0);
      expect(texts.filter((t) => t.endsWith(sign)).length / texts.length, `${s.id} at ${views}`).toBeLessThanOrEqual(1 / 3);
    }
  });
});

describe('the report', () => {
  const men = (): Prospect[] => classOf(five);

  it('a man seen once has no tags, no standing and nothing said, whoever saw him', () => {
    for (const p of men()) for (let who = 0; who < 7; who++) {
      const r = report(one(base, p, 1, who), p, past)!;
      expect(r.said, `${p.id} by ${who}`).toBeNull(); expect(r.standing).toBeNull(); expect(r.strengths).toEqual([]); expect(r.concerns).toEqual([]);
    }
  });

  it('no report shows one tag on both sides', () => {
    for (const p of men()) {
      const r = report(five, p, past)!, mine = new Set(r.strengths!.map((x) => x.tag));
      for (const c of r.concerns!) expect(mine.has(c.tag as never), `${p.id} ${c.tag}`).toBe(false);
    }
  });

  it('a goalie never says a skater clause and a skater never a goalie one', () => {
    const esc = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+?');
    const all = [...Object.values(plain.strength), ...Object.values(plain.worry)].flat().map(parsePart);
    const wrongFor = (goalie: boolean) => all.filter((x) => x.need.some((c) => (goalie ? ['F', 'D', 'C', 'W', 'S'] : ['G']).includes(c)));
    for (const p of men()) {
      const r = report(five, p, past)!, bad = wrongFor(p.position === 'G');
      for (const x of bad) expect(new RegExp(esc(x.text)).test(r.said!.text), `${p.id}: ${x.text}`).toBe(false);
    }
  });

  it('the two pet openings come round twice over a full cycle of places', () => {
    const persona: Persona = { voice: 'plain', talk: 1, tone: 'even', comps: false, pet: { open: [2, 5], signoff: 0 }, };
    const opens = plain.open.map(parsePart).filter((x) => x.tone === null).map((x) => x.text);       // the eligible openings of an even scout
    const pets = [plain.open[2]!, plain.open[5]!];
    const counts = new Map<string, number>();
    for (let n = 100; n < 100 + opens.length + 2; n++) {
      const text = paragraph({ scoutId: 'scout3', persona, prospectId: `p2027-${n}`, body: { height: 72, weight: 190, position: 'C' }, strength: { tag: 'shot', keys: ['+shot'] }, concern: null, standing: null, lean: null, slots: {} })!;
      const lead = opens.find((o) => text.startsWith(o + ' '))!;
      counts.set(lead, (counts.get(lead) ?? 0) + 1);
    }
    for (const o of opens) expect(counts.get(o), o).toBe(pets.includes(o) ? 2 : 1);
  });

  it('every man seen five times has a paragraph with every slot filled, no club, at most three strengths and two concerns', () => {
    for (const p of men()) {
      const r = report(five, p, past)!;
      expect(r.said, p.id).not.toBeNull();
      expect(r.said!.text).not.toMatch(/[{}]/); expect(r.said!.text).not.toMatch(/club/i);
      expect(r.strengths!.length).toBeLessThanOrEqual(3); expect(r.concerns!.length).toBeLessThanOrEqual(2);
      expect(r.said!.by).toBe(r.by);
      expect(r.standing).not.toBeNull();
    }
  });

  it('a goalie has goalie or shared tags only and no skater clause', () => {
    const goalies = men().filter((p) => p.position === 'G');
    expect(goalies.length).toBeGreaterThan(0);
    const skaterOnly = ['shot', 'hands', 'skating', 'physical', 'defence', 'mind', 'fitness', 'thin'];
    for (const p of goalies) {
      const r = report(five, p, past)!;
      for (const t of [...r.strengths!, ...r.concerns!]) expect(skaterOnly, `${p.id} ${t.tag}`).not.toContain(t.tag);
      expect(r.said!.text).not.toContain('{');
      expect(r.said!.text).not.toMatch(/\bpoints\b/);
    }
  });

  it('paragraphs differ from man to man for a scout who says two or three sentences', () => {
    const personas = personasOf(five.seed, five.scouts!);
    const by = new Map<string, string[]>();
    for (const p of men()) { const r = report(five, p, past)!, s = five.scouts!.find((x) => x.name === r.by)!; (by.get(s.id) ?? by.set(s.id, []).get(s.id)!).push(r.said!.text); }
    let checked = 0;
    for (const [id, texts] of by) {
      if (personas.get(id)!.talk < 2) continue;
      checked++;
      expect(new Set(texts).size / texts.length, id).toBeGreaterThanOrEqual(0.9);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a sure staff never hedges', () => {
    const sure = watched(base, 5, base.scouts!.map((s) => ({ ...s, sure: 0.6 })));
    for (const p of classOf(sure)) expect(HEDGE.test(report(sure, p, past)!.said!.text), p.id).toBe(false);
  });

  it('is the same every time and the same after a save', () => {
    const loaded = loadFromJson(saveToJson(five));
    for (const p of men().slice(0, 40)) {
      const a = report(five, p, past)!, b = report(five, p, past)!;
      expect(b.said).toEqual(a.said); expect(b.strengths).toEqual(a.strengths);
      const q = loaded.prospects!.find((x) => x.id === p.id)!;
      expect(report(loaded, q, past)!.said).toEqual(a.said);
    }
  });

  it('keeps the kept fields filled', () => {
    const p = men()[3]!, r = report(five, p, past)!;
    expect(r.strengths.length).toBeGreaterThan(0); expect(r.character).not.toBeNull(); expect(r.character!.words.length).toBeGreaterThan(0); expect(r.type).not.toBeNull();
  });
});
