/** A scout's note: personas, how he feels, who he speaks up about, which pieces he says and how they are joined, over whole classes. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { loadFromJson, newLeague, saidFor, saidKey, saveToJson, staffView, TUNING, type LeagueState, type Prospect, type ProspectsFile, type Scout } from '../src/index';
import { feelingOf, isBust, note, personasOf, piecesOf, speaks, standingOf, type NoteInput, type Persona } from '../src/scout-note';
import { BITS, type Feeling } from '../src/scout-bits';
import { parsePart } from '../src/scout-tags';
import { findingsOf, foundOf, groupValues, knownOf, noteInput, report, writtenOf, type Report } from '../src/report';
import { CATALOGUE, ENTRY, profileOf } from '../src/report-findings';
import { isRealProspect } from '../src/prospects';
import { makeStaff, readOf } from '../src/scouting';
import { leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const past = (compsJson as unknown as CompsFile).players;
const F = TUNING.scouting.findings, N = TUNING.scouting.note;
const SEEDS = [5, 9];
const VIEWS = [2, 3, 5];

const classOf = (st: LeagueState): Prospect[] => st.prospects!.filter((p) => p.club === null && p.year === 2027 && !isRealProspect(p));
/** Every invented member of the 2027 class watched `views` times by `s` alone. */
function alone(st: LeagueState, s: Scout, views: number): LeagueState {
  const viewings: Record<string, number[]> = {};
  for (const p of classOf(st)) viewings[p.id] = [views];
  return { ...st, scouts: [s], viewings };
}

type Seen = { st: LeagueState; p: Prospect; views: number; scout: Scout; rep: Report; input: NoteInput; view: ReturnType<typeof staffView> & { scouted: true } };
const leagues: LeagueState[] = [];
const sample: Seen[] = [];
/** Every part of the bank by its text, to know a chosen piece's prefix. */
const PART = new Map<string, ReturnType<typeof parsePart>>();
for (const side of ['plus', 'minus'] as const) for (const list of Object.values(BITS[side])) for (const raw of list) { const pt = parsePart(raw); PART.set(pt.text, pt); }
const fill = (t: string, slots: Record<string, string>): string => t.replace(/\{(\w+)\}/g, (_, k: string) => slots[k]!);

beforeAll(() => {
  for (const seed of SEEDS) {
    const st = newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file });
    leagues.push(st);
    for (const s of st.scouts!) for (const views of VIEWS) {
      const w = alone(st, s, views);
      for (const p of classOf(w)) {
        const rep = report(w, p, past)!, input = noteInput(w, p, past)!, view = staffView(w, p) as Seen['view'];
        sample.push({ st: w, p, views, scout: s, rep, input, view });
      }
    }
  }
}, 600000);

const noted = (): Seen[] => sample.filter((x) => x.rep.said !== null);
const goalieKey = (k: string): boolean => ['+reflex', '+position', '+glove', '+poise'].includes(k) || ENTRY[k]?.for === 'G';
const skaterKey = (k: string): boolean => (k.startsWith('+') && !goalieKey(k)) || ENTRY[k]?.for === 'S';

describe('personasOf', () => {
  const staffs = Array.from({ length: 30 }, (_, i) => i + 1).map((seed) => [seed, makeStaff(seed, new Set())] as const);
  it('is pure, from the seed and the id only: talk, tone and attitude, every value drawn', () => {
    const talks = new Set<number>(), tones = new Set<string>(), atts = new Set<string>();
    for (const [seed, scouts] of staffs) {
      const a = personasOf(seed, scouts);
      expect(personasOf(seed, scouts)).toEqual(a);
      for (const s of scouts) {
        const p = a.get(s.id)!;
        expect(Object.keys(p).sort()).toEqual(['attitude', 'talk', 'tone']);
        expect(personasOf(seed, [s]).get(s.id)).toEqual(p);                 // the same alone as in a staff
        talks.add(p.talk); tones.add(p.tone); atts.add(p.attitude);
      }
    }
    expect([...talks].sort()).toEqual([1, 2, 3]); expect([...tones].sort()).toEqual(['even', 'hedge', 'sure']); expect([...atts].sort()).toEqual(['hard', 'none', 'soft']);
    const s = staffs[0]![1][0]!;
    expect(Array.from({ length: 20 }, (_, i) => JSON.stringify(personasOf(i, [s]).get(s.id))).filter((x, i, l) => l.indexOf(x) === i).length).toBeGreaterThan(1);
  });
  it('reads tone from the scout\'s sureness', () => {
    const M = TUNING.scouting.sure, mk = (sure: number): Scout => ({ id: 'x', name: 'X', region: 'any', ability: 0.5, leaning: 'none', sure });
    expect(personasOf(1, [mk(M.mean - M.sd / 2)]).get('x')!.tone).toBe('sure');
    expect(personasOf(1, [mk(M.mean + M.sd / 2)]).get('x')!.tone).toBe('hedge');
    expect(personasOf(1, [mk(M.mean)]).get('x')!.tone).toBe('even');
  });
});

describe('feelingOf and isBust', () => {
  const v = (ourRank: number, consensus: number, gem: string | null = null) => {
    const G = TUNING.scouting.gem, gap = Math.max(G.min, consensus * G.share);
    return { gem, flag: (gem === null && ourRank >= consensus + gap ? 'overrated' : null) as 'overrated' | null, ourRank, consensus };
  };
  it('a 30 against 18 is a bust; a 230 against 180 is against, not a bust', () => {
    expect(isBust(v(30, 18))).toBe(true);
    expect(feelingOf(standingOf(30, 18), v(30, 18))).toBe('bust');
    const far = { gem: null, flag: 'overrated' as const, ourRank: 230, consensus: 180 };
    expect(isBust(far)).toBe(false);
    expect(feelingOf('down', far)).toBe('against');
    expect(isBust({ flag: 'overrated', consensus: N.bustBoard })).toBe(true);
    expect(isBust({ flag: 'overrated', consensus: N.bustBoard + 1 })).toBe(false);
    expect(isBust({ flag: 'safe', consensus: 5 })).toBe(false);
  });
  it('must for a gem far above the board, for for a gem or a man we have up, fine otherwise', () => {
    expect(feelingOf(standingOf(20, 60), v(20, 60, 'sleeper'))).toBe('must');
    expect(feelingOf(standingOf(35, 60), v(35, 60, 'sleeper'))).toBe('for');
    expect(feelingOf('top', v(2, 9, 'ready'))).toBe('for');
    expect(feelingOf(standingOf(40, 41), v(40, 41))).toBe('fine');
    expect(feelingOf('top', v(3, 5))).toBe('fine');
    expect(feelingOf(null, v(40, 41))).toBe('fine');
  });
});

describe('speaks', () => {
  it('never before the lead scout has seen him minViews times', () => {
    const persona: Persona = { talk: 3, tone: 'even', attitude: 'none' };
    for (let i = 0; i < 200; i++) for (const f of ['must', 'bust', 'for', 'against', 'fine'] as Feeling[]) for (let views = 0; views < F.word.minViews; views++) {
      expect(speaks(1, 's1', `p2027-${i}`, f, 'up', views, persona)).toBe(false);
    }
  });
  it('a report has no note and no standing under minViews', () => {
    const st = leagues[0]!, s = st.scouts![0]!, w = alone(st, s, 1);
    for (const p of classOf(w).slice(0, 80)) { const r = report(w, p, past)!; expect(r.said).toBeNull(); expect(r.standing).toBeNull(); }
  });
});

describe('who gets a note, over the 2027 class of two seeds, each scout alone at 2, 3 and 5 viewings', () => {
  it('between 5% and 35% of the men a scout could speak of get a note; at least 85% of must and bust men do', () => {
    const all = sample.filter((x) => x.views >= F.word.minViews);
    const share = noted().length / all.length;
    expect(share).toBeGreaterThanOrEqual(0.05); expect(share).toBeLessThanOrEqual(0.35);
    const strong = all.filter((x) => x.input.feeling === 'must' || x.input.feeling === 'bust');
    expect(strong.length).toBeGreaterThan(20);
    expect(strong.filter((x) => x.rep.said !== null).length / strong.length).toBeGreaterThanOrEqual(0.85);
  });

  it('the note is the note of its input, its feeling the input\'s, signed by the lead scout; a bust is marked on the report', () => {
    for (const x of noted()) {
      expect(x.rep.said!.text).toBe(note(x.input));
      expect(x.rep.said!.feeling).toBe(x.input.feeling);
      expect(x.rep.said!.by).toBe(x.rep.by);
    }
    for (const x of sample) expect(x.rep.bust).toBe(isBust(x.view));
    expect(sample.some((x) => x.rep.bust)).toBe(true);
  });

  it('every note\'s pieces belong to findings the report knows, each said in the note', () => {
    for (const x of noted()) {
      const known = knownOf(x.st, x.p), by = readOf(x.st, x.p)!.reads[0]!, findings = findingsOf(x.st, x.p, by), written = writtenOf(x.st, x.p, by);
      const ok = new Set([...(known.traits ? findings.filter((f) => f.kind === 'trait').map((f) => f.key) : []), ...(known.likes ? written.likes : []), ...(known.worries ? written.worries : []), ...(known.character ? findings.filter((f) => f.kind === 'character').map((f) => f.key) : [])]);
      const pcs = piecesOf(x.input);
      expect(pcs.length).toBeGreaterThan(0);
      for (const pc of pcs) {
        expect(ok.has(pc.key), `${x.p.id}: ${pc.key}`).toBe(true);
        expect(BITS[pc.side][pc.key], pc.key).toContain([...BITS[pc.side][pc.key]!].find((r) => parsePart(r).text === pc.text));
        expect(x.rep.said!.text.toLowerCase()).toContain(fill(pc.text, x.input.slots).toLowerCase().slice(1));
      }
    }
  });

  it('no top piece on a man whose range tops out under the line, nor for a finding under the strong line', () => {
    let tops = 0;
    for (const x of sample) {
      for (const pc of piecesOf(x.input)) {
        if (!PART.get(pc.text)!.top) continue;
        tops++;
        expect(x.view.range[1], `${x.p.id} ${pc.text}`).toBeGreaterThanOrEqual(N.topCeil);
        expect(x.input.found.find((f) => f.key === pc.key)!.strength).toBeGreaterThanOrEqual(N.topStrength * F.show);
      }
    }
    expect(tops).toBeGreaterThan(0);
  });

  it('with an exact scout every piece\'s finding is true of the man', () => {
    let checked = 0;
    for (const x of sample.filter((y) => y.views === 5)) {
      const by = readOf(x.st, x.p)!.reads[0]!, exact = findingsOf(x.st, x.p, by, true);
      const input = { ...x.input, found: foundOf(exact, writtenOf(x.st, x.p, by, true), knownOf(x.st, x.p)) };
      const best = groupValues(x.p, x.st.seed).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([g]) => `+${g}`), pr = profileOf(x.st, x.p);
      for (const pc of piecesOf(input)) {
        checked++;
        if (pc.key.startsWith('+')) expect(best, `${x.p.id} ${pc.key}`).toContain(pc.key);
        else if (ENTRY[pc.key] !== undefined) expect(ENTRY[pc.key]!.test(pr), `${x.p.id} ${pc.key}`).toBeGreaterThanOrEqual(F.show);
        else expect(exact.some((f) => f.key === pc.key && f.kind === 'character'), `${x.p.id} ${pc.key}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(CATALOGUE.length).toBeGreaterThan(50);
  });
});

describe('review focus', () => {
  it('1: a goalie\'s note says only goalie or shared findings, never a skater piece or an unfilled slot', () => {
    let n = 0;
    for (const x of noted().filter((y) => y.p.position === 'G')) {
      n++;
      expect(x.rep.said!.text).not.toMatch(/[{}]/);
      for (const pc of piecesOf(x.input)) {
        expect(skaterKey(pc.key), `${x.p.id} ${pc.key}`).toBe(false);
        for (const c of ['F', 'D', 'C', 'W', 'S']) expect(PART.get(pc.text)!.need, pc.text).not.toContain(c);
      }
    }
    expect(n).toBeGreaterThan(5);
  });

  it('2: a man seen twice (traits only) gets a note of trait pieces alone, whole speech', () => {
    const two = noted().filter((x) => x.views === 2);
    expect(two.length).toBeGreaterThan(20);
    for (const x of two) { for (const pc of piecesOf(x.input)) expect(pc.key.startsWith('+'), `${x.p.id} ${pc.key}`).toBe(true); grammar(x.rep.said!.text, x); }
  });

  it('3: findings all on one side give a note from that side, whatever he feels, and nothing throws', () => {
    const x = sample.find((y) => y.views === 5 && y.input.found.some((f) => f.side === 'plus') && y.input.found.some((f) => f.side === 'minus'))!;
    for (const side of ['plus', 'minus'] as const) for (const feeling of ['must', 'for', 'fine', 'against', 'bust'] as Feeling[]) {
      const input = { ...x.input, feeling, found: x.input.found.filter((f) => f.side === side) };
      const pcs = piecesOf(input);
      expect(pcs.length).toBeGreaterThan(0);
      for (const pc of pcs) expect(pc.side).toBe(side);
      expect(note(input)).toMatch(/\.$/);
    }
    expect(note({ ...x.input, found: [] })).toBeNull();
    expect(piecesOf({ ...x.input, found: [{ key: 'nothing', side: 'plus', strength: 30 }] })).toEqual([]);
  });

  it('5: joining: no doubled punctuation, no lower-case sentence start, no sentence of three or more pieces, at most 260 characters, over every note', () => {
    expect(noted().length).toBeGreaterThan(500);
    for (const x of noted()) grammar(x.rep.said!.text, x);
    // and every note of every man, spoken or not, at every talk
    for (const x of sample.filter((y) => y.views === 5)) for (const talk of [1, 2, 3] as const) {
      const input = { ...x.input, persona: { ...x.input.persona, talk } }, t = note(input);
      if (t !== null) grammar(t, { ...x, input });
    }
  });
});

/** The joining bars of a note. */
function grammar(text: string, x: { p: Prospect; input: NoteInput }): void {
  const where = `${x.p.id}: ${text}`;
  expect(text.length, where).toBeLessThanOrEqual(260);
  expect(text, where).not.toMatch(/[{}]/);
  expect(text, where).not.toMatch(/[,.!?;:]\s*[,.!?;:]|\s{2}|\s[,.]|^\s|\s$/);
  expect(text, where).toMatch(/[.!?]$/);
  const sentences = text.split(/(?<=[.!?])\s+/);
  const pcs = piecesOf(x.input).map((pc) => fill(pc.text, x.input.slots).toLowerCase());
  for (const s of sentences) {
    expect(s, where).toMatch(/^([A-Z]|\d)/);
    const low = s.toLowerCase();
    expect(pcs.filter((t) => low.includes(t)).length, where).toBeLessThanOrEqual(2);
  }
}

describe('which way a note leans', () => {
  const leaning = (feelings: readonly string[], side: 'plus' | 'minus'): void => {
    {
      // Only notes whose argued side has a known finding: a man with nothing known against him (or for him) gets a note from the side there is (Review Focus 3), and the lead and push carry the lean.
      const list = noted().filter((x) => (feelings as readonly string[]).includes(x.input.feeling) && x.input.found.some((f) => f.side === side));
      expect(list.length, side).toBeGreaterThan(30);
      const good = list.filter((x) => {
        const pcs = piecesOf(x.input), mine = pcs.filter((p) => p.side === side).length;
        return mine >= pcs.length - mine && pcs[pcs.length - 1]!.side === side;
      }).length;
      expect(good / list.length, side).toBeGreaterThanOrEqual(0.85);
    }
  };
  it('in at least 85% of for and must notes the plus pieces are at least as many as the minus and the last piece is a plus one', () => leaning(['for', 'must'], 'plus'));
  it('in at least 85% of against and bust notes the minus pieces are at least as many as the plus and the last piece is a minus one', () => leaning(['against', 'bust'], 'minus'));

  it('a size-leaning scout uses a size or strength piece more often than a scout with no leaning on the same men, and in under 70% of his notes', () => {
    const SIZE = new Set(['big', 'strong', 'usesSize', 'bigAndMoves', '+physical']);
    const share = (leaning: Scout['leaning']): number => {
      let withSize = 0, n = 0;
      for (const x of sample.filter((y) => y.views === 5)) {
        const pcs = piecesOf({ ...x.input, scout: { ...x.input.scout, leaning } });
        if (pcs.length === 0) continue;
        n++;
        if (pcs.some((p) => SIZE.has(p.key))) withSize++;
      }
      return withSize / n;
    };
    const size = share('size'), none = share('none');
    expect(size).toBeGreaterThan(none);
    expect(size).toBeLessThan(0.7);
  });

  it('a talker\'s notes are longer on average than a man of few words\'', () => {
    const mean = (talk: 1 | 3): number => {
      const ls = sample.filter((y) => y.views === 5).map((x) => note({ ...x.input, persona: { ...x.input.persona, talk } })).filter((t): t is string => t !== null).map((t) => t.length);
      return ls.reduce((a, b) => a + b, 0) / ls.length;
    };
    expect(mean(3)).toBeGreaterThan(mean(1));
  });

  it('a scout\'s notes over a class use at least 40 different pieces', () => {
    for (const st of leagues) for (const s of st.scouts!) {
      const texts = new Set(noted().filter((x) => x.scout === s && x.views === 5 && x.st.seed === st.seed).flatMap((x) => piecesOf(x.input).map((p) => p.text)));
      expect(texts.size, `${st.seed} ${s.id}`).toBeGreaterThanOrEqual(40);
    }
  });
});

describe('a man at the top', () => {
  it('no top man\'s note ends in a fine push, and every push said of a top man comes from push.top', () => {
    const top = noted().filter((x) => x.rep.standing === 'top');
    expect(top.length).toBeGreaterThan(20);
    const all = (Object.entries(BITS.push) as [string, readonly string[]][]).flatMap(([k, l]) => l.map((r) => [k, parsePart(r).text] as const));
    let pushes = 0;
    for (const x of top) {
      const text = x.rep.said!.text;
      for (const r of BITS.push.fine) expect(text.endsWith(fill(parsePart(r).text, x.input.slots)), `${x.p.id}: ${text}`).toBe(false);
      for (const [k, t] of all) if (text.endsWith(` ${fill(t, x.input.slots)}`) || text === fill(t, x.input.slots)) { expect(k, `${x.p.id}: ${text}`).toBe('top'); pushes++; }
    }
    expect(pushes).toBeGreaterThan(5);
  });
});

describe('a note is fixed', () => {
  it('the same state gives the same note twice, and a save round trip gives the same notes', () => {
    const x0 = noted().find((x) => x.views === 5)!, st = x0.st, loaded = loadFromJson(saveToJson(st));
    let n = 0;
    for (const p of classOf(st)) {
      const a = report(st, p, past)!;
      expect(report(st, p, past)!.said).toEqual(a.said);
      expect(report(loaded, loaded.prospects!.find((q) => q.id === p.id)!, past)!.said).toEqual(a.said);
      if (a.said !== null) n++;
    }
    expect(n).toBeGreaterThan(5);
  });

  it('an old save with an AI text under the old key loads, still shows notes, and the old text is not shown for the new key', () => {
    const x = noted().find((y) => y.views === 5)!, rep = x.rep;
    const oldKey = [rep.said!.by, 'plain', rep.strengths.map((t) => t.tag).join(','), rep.concerns.map((t) => t.tag).join(','), rep.standing ?? '', rep.comp?.name ?? '', rep.character?.words.join(',') ?? ''].join(';');
    const old = JSON.parse(saveToJson(x.st)) as Record<string, unknown>;
    old.voice = { ai: true, said: { [x.p.id]: { k: oldKey, text: 'Old voice text.' } } };
    const loaded = loadFromJson(JSON.stringify(old));
    const r = report(loaded, loaded.prospects!.find((q) => q.id === x.p.id)!, past)!;
    expect(r.said).toEqual(rep.said);
    expect(saidKey(r)).not.toBe(oldKey);
    expect(saidFor(loaded, x.p.id, saidKey(r))).toBeNull();
    expect(saidFor(loaded, x.p.id, oldKey)).toBe('Old voice text.');
  });
});
