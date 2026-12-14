/** A scout's note: personas, how he feels, who he speaks up about, which pieces he says and how they are joined, over whole classes. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { loadFromJson, newLeague, saidFor, saidKey, saveToJson, staffView, TUNING, type LeagueState, type Prospect, type ProspectsFile, type Scout } from '../src/index';
import { feelingOf, isBust, note, noteParts, orderOf, personasOf, piecesOf, speaks, standingOf, standoutOf, type NoteInput, type Persona } from '../src/scout-note';
import { BITS, type Feeling } from '../src/scout-bits';
import { parsePart } from '../src/scout-tags';
import { didOf, findingsOf, foundOf, groupValues, knownOf, noteInput, report, writtenOf, type Report } from '../src/report';
import { lastGames, type GameLine } from '../src/games';
import { fakeSim } from './helpers';
import { simUntil } from '../src/index';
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

  it('no top piece on a man whose range tops out under the line, nor for a finding under the strong line (but the strong praise a top man he likes opens on, never a class-wide one)', () => {
    let tops = 0;
    for (const x of sample) {
      for (const [i, pc] of piecesOf(x.input).entries()) {
        if (!PART.get(pc.text)!.top) continue;
        // A man at the top he likes opens on his best trait said as strong praise (final fix A2): a piece with no class-wide claim needs no strong line.
        if (i === 0 && x.input.standing === 'top' && ['must', 'for', 'fine'].includes(x.input.feeling) && pc.key === standoutOf(x.input) && PART.get(pc.text)!.wide !== true) continue;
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
  const all = (Object.entries(BITS.push) as [string, readonly string[]][]).flatMap(([k, l]) => l.map((r) => [k, parsePart(r).text] as const));
  const pushOf = (text: string, slots: Record<string, string>): string | null => {
    for (const [k, t] of all) if (text.endsWith(` ${fill(t, slots)}`) || text === fill(t, slots)) return k;
    return null;
  };
  it('every push on a top man he is fine with comes from push.top; no top man ever gets a fine push', () => {
    const top = noted().filter((x) => x.rep.standing === 'top');
    expect(top.length).toBeGreaterThan(20);
    let pushes = 0;
    for (const x of top) {
      const text = x.rep.said!.text, k = pushOf(text, x.input.slots);
      expect(k, `${x.p.id}: ${text}`).not.toBe('fine');
      if (x.input.feeling === 'fine' && k !== null) { expect(k, `${x.p.id}: ${text}`).toBe('top'); pushes++; }
    }
    expect(pushes).toBeGreaterThan(5);
  });
  it('a top man he feels must or for about keeps the must or for pushes (the urgency is the point)', () => {
    let seen = { must: 0, for: 0 };
    for (const x of sample.filter((y) => y.views === 5).slice(0, 400)) for (const feeling of ['must', 'for'] as const) {
      const input = { ...x.input, feeling, standing: 'top' as const }, t = note(input);
      if (t === null) continue;
      const k = pushOf(t, input.slots);
      if (k === null) continue;
      expect(['top', 'fine'], `${x.p.id}: ${t}`).not.toContain(k);
      if (!noteParts(input).flipped) { expect(k, `${x.p.id}: ${t}`).toBe(feeling); seen[feeling]++; }
    }
    expect(seen.must).toBeGreaterThan(20); expect(seen.for).toBeGreaterThan(20);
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

// ---------------------------------------------------------------------------------------------------------------------
// Task 2: what he saw and what he thinks

/** The 2027 class of two seeds, half a season played (to January 20), each scout alone at 5 viewings, with three games of each man watched (one in each of the first three months). */
const played: Seen[] = [];
beforeAll(() => {
  for (const seed of SEEDS) {
    const st = simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), { date: '2027-01-20' });
    for (const s of st.scouts!) {
      const w = alone(st, s, 5), seenIn: Record<string, number[]> = {};
      for (const p of classOf(w)) seenIn[p.id] = [1, 1, 1];
      const ws = { ...w, seenIn };
      for (const p of classOf(ws)) played.push({ st: ws, p, views: 5, scout: s, rep: report(ws, p, past)!, input: noteInput(ws, p, past)!, view: staffView(ws, p) as Seen['view'] });
    }
  }
}, 900000);

const playedNoted = (): Seen[] => played.filter((x) => x.rep.said !== null);
const SAW_RE = (['good', 'bad'] as const).flatMap((k) => BITS.saw[k].map((raw) => {
  const esc = raw.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace('{did}', '(?<did>[a-z0-9 ]+?)').replace('{opp}', '(?<opp>.+?)');
  return { k, raw, re: new RegExp(`(?:^|\\s)${esc}(?=\\s|$)`, 'i') };
}));
/** The night sentence of a note, with what it says, or null. */
function sawIn(text: string): { k: 'good' | 'bad'; did: string; opp: string } | null {
  for (const r of SAW_RE) { const m = r.re.exec(text); if (m !== null) return { k: r.k, did: m.groups!.did!, opp: m.groups!.opp! }; }
  return null;
}
const PLUS_FEEL = ['must', 'for', 'fine'];
const pts = (g: GameLine): number => g.g + g.a;

describe('facts: what the page hands the AI', () => {
  it('is null exactly when there is no note, over both samples', () => {
    for (const x of [...sample, ...played]) expect(x.rep.facts === null, x.p.id).toBe(x.rep.said === null);
  });

  it('decides and other: known findings on the right sides, each the first plain piece of its finding, in piecesOf\'s order, at most 3 and 2', () => {
    let n = 0;
    for (const x of [...noted(), ...playedNoted()]) {
      const f = x.rep.facts!, side = PLUS_FEEL.includes(x.input.feeling) ? 'plus' : 'minus', otherSide = side === 'plus' ? 'minus' : 'plus';
      expect(f.decides.length).toBeLessThanOrEqual(3); expect(f.other.length).toBeLessThanOrEqual(2);
      const keyOf = (s: 'plus' | 'minus', t: string): string => Object.entries(BITS[s]).find(([, l]) => l.includes(t))![0];
      for (const [list, sd] of [[f.decides, side], [f.other, otherSide]] as const) {
        const keys = list.map((t) => keyOf(sd, t));
        for (const [i, t] of list.entries()) {
          expect(t.includes('|') || t.includes('{'), t).toBe(false);
          expect(BITS[sd][keys[i]!]!.find((r) => !r.includes('|') && !r.includes('{')), t).toBe(t);
          expect(x.input.found.some((g) => g.key === keys[i] && g.side === sd), `${x.p.id} ${keys[i]}`).toBe(true);
        }
        const order = orderOf(x.input)[sd];
        expect(keys, x.p.id).toEqual(order.slice(0, keys.length));
        const said = [...new Set(piecesOf(x.input).filter((pc) => pc.side === sd).map((pc) => pc.key).filter((k) => keys.includes(k)))];
        expect(said, x.p.id).toEqual(keys.filter((k) => said.includes(k)));
      }
      if (f.decides.length > 0) n++;
    }
    expect(n).toBeGreaterThan(300);
  });

  it('saw: only watched games of his, in the order his feeling asks for, did read off the game\'s line', () => {
    let n = 0;
    for (const x of playedNoted()) {
      const seen = lastGames(x.st, x.p, 40).filter((g) => g.seen), f = x.rep.facts!, goalie = x.p.position === 'G';
      expect(f.saw.length).toBeLessThanOrEqual(2);
      const games = f.saw.map((s) => seen.find((g) => g.date === s.date && g.opponent === s.opponent && g.away === s.away)!);
      for (const [i, s] of f.saw.entries()) { expect(games[i], `${x.p.id} ${s.date}`).toBeDefined(); expect(s.did).toBe(didOf(games[i]!, goalie)); }
      if (seen.length === 0) { expect(f.saw).toEqual([]); continue; }
      n++;
      const score = (g: GameLine): number => (goalie ? (g.sa - g.ga) / g.sa : pts(g) * 1e4 + g.g * 100 + g.s);
      const best = Math.max(...seen.map(score)), worst = Math.min(...seen.map(score));
      if (x.input.feeling === 'must' || x.input.feeling === 'for') expect(score(games[0]!)).toBe(best);
      else if (x.input.feeling === 'fine') { expect(score(games[0]!)).toBe(best); if (seen.length > 1) expect(score(games[1]!)).toBe(worst); }
      else expect(score(games[0]!)).toBe(worst);
      expect(f.seen).toBe(5);
      expect(['low', 'medium', 'high']).toContain(f.sure);
    }
    expect(n).toBeGreaterThan(100);
  });

  it('season, rounds, comp and type read off the report and the line', () => {
    for (const x of playedNoted()) {
      const f = x.rep.facts!, line = x.p.lines[x.p.lines.length - 1]!;
      if (x.p.position === 'G') expect(f.season).toMatch(/^\d+ games?, (\.\d{3}|1\.000)$/);
      else expect(f.season).toBe(`${line[2]} game${line[2] === 1 ? '' : 's'}, ${line[3]} goal${line[3] === 1 ? '' : 's'}, ${line[4]} assist${line[4] === 1 ? '' : 's'}`);
      expect(f.rounds).toEqual({ ours: Math.min(7, Math.ceil(x.view.ourRank / 32)), board: Math.min(7, Math.ceil(x.view.consensus / 32)) });
      expect(f.comp).toBe(x.rep.comp?.name ?? null);
      expect(f.becomes).toBe(x.rep.type);
    }
    for (const x of noted()) expect(x.rep.facts!.season).toBeNull();          // the season has not started
  });

  it('saidKey changes when the nights he would tell change', () => {
    let changed = 0;
    for (const x of playedNoted().slice(0, 200)) {
      const more = { ...x.st, seenIn: { ...x.st.seenIn, [x.p.id]: [2, 2, 2, 1] } };
      const r = report(more, more.prospects!.find((q) => q.id === x.p.id)!, past)!;
      if (r.facts === null || r.said?.by !== x.rep.said!.by || r.said.feeling !== x.rep.said!.feeling) continue;
      const a = x.rep.facts!.saw.map((s) => s.date).join(), b = r.facts.saw.map((s) => s.date).join();
      if (a !== b) { changed++; expect(saidKey(r)).not.toBe(saidKey(x.rep)); } else expect(saidKey(r)).toBe(saidKey(x.rep));
    }
    expect(changed).toBeGreaterThan(5);
  });
});

describe('a night he watched, in the note', () => {
  it('between 30% and 70% of notes of men with a watched game carry a night sentence', () => {
    const withGame = playedNoted().filter((x) => x.rep.facts!.saw.length > 0);
    expect(withGame.length).toBeGreaterThan(200);
    const share = withGame.filter((x) => sawIn(x.rep.said!.text) !== null).length / withGame.length;
    console.log(`night share ${share.toFixed(3)} of ${withGame.length}`);
    expect(share).toBeGreaterThanOrEqual(0.3); expect(share).toBeLessThanOrEqual(0.7);
  });

  it('every note stays under 260 characters with no slot left and joins as speech; a night sentence names only a game of his, its team and its line, good for his best and bad for his worst', () => {
    let nights = 0;
    for (const x of playedNoted()) {
      const text = x.rep.said!.text;
      // A team's name may hold a full stop ("Skelleftea Jr."): the joining bars read the note with the team named plainly.
      let plainText = text;
      for (const g of x.rep.facts!.saw) {
        const bare = g.opponent.replace(/\.$/, '');                 // "Skelleftea Jr." ends a sentence with its own stop, or is followed by a comma
        const esc = bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        plainText = plainText.replace(new RegExp(`${esc}\\.(?=,| [a-z])`, 'g'), 'Them').split(bare).join('Them');
      }
      expect(text.length).toBeLessThanOrEqual(260);
      expect(text, `${x.p.id}: ${text}`).not.toMatch(/\.\.|\s[,.]/);          // a team ending in a stop ("Jr.") keeps one stop; "Jr., 19 saves" is right
      grammar(plainText, x);
      const s = sawIn(text);
      if (s === null) { expect(noteParts(x.input).saw).toBeNull(); continue; }
      nights++;
      // The sentence told is a sentence of the bank filled with a game of his (the first night of his facts): its team and its line, nothing else.
      const seen = lastGames(x.st, x.p, 40).filter((g) => g.seen), goalie = x.p.position === 'G', first = x.rep.facts!.saw[0]!;
      const game = seen.find((g) => g.date === first.date && g.opponent === first.opponent)!;
      expect(game, x.p.id).toBeDefined();
      const k = PLUS_FEEL.includes(x.input.feeling) ? 'good' : 'bad';
      const told = BITS.saw[k].map((r) => { const f = r.replace('{did}', didOf(game, goalie)).replace('{opp}', game.opponent).replace(/\.\./g, '.'); return f.charAt(0).toUpperCase() + f.slice(1); });
      expect(told.some((t) => text.includes(t)), `${x.p.id}: ${text}`).toBe(true);
      expect(told, x.p.id).toContain(noteParts(x.input).saw);
      expect(s.k, `${x.p.id}: ${text}`).toBe(k);
      expect(s.did.toLowerCase(), `${x.p.id}: ${text}`).toBe(first.did.toLowerCase());
    }
    expect(nights).toBeGreaterThan(100);
  });
});

describe('fewer things, said with more weight', () => {
  const count = (input: NoteInput): { n: number; leadPush: boolean } => {
    const parts = noteParts(input);
    return { n: parts.pieces.length + (parts.saw === null ? 0 : 1), leadPush: parts.lead !== null || parts.push !== null };
  };
  it('a note names at most two findings for talk 1 and 2 and three for talk 3 (a night counting as one); none is four long; with no lead and no push, at most two', () => {
    let three = 0, bare = 0;
    for (const x of [...sample.filter((y) => y.views === 5), ...played]) for (const talk of [1, 2, 3] as const) {
      const input = { ...x.input, persona: { ...x.input.persona, talk } };
      if (note(input) === null) continue;
      const c = count(input);
      expect(c.n, `${x.p.id} talk ${talk}`).toBeLessThanOrEqual(talk === 3 ? 3 : 2);
      if (!c.leadPush) { bare++; expect(c.n, `${x.p.id} talk ${talk}`).toBeLessThanOrEqual(2); }
      if (c.n === 3) three++;
      const parts = noteParts(input);
      expect([parts.lead, parts.pieces.length > 0 ? 'x' : null, parts.saw, parts.push].some((v) => v !== null)).toBe(true);
    }
    expect(three).toBeGreaterThan(50); expect(bare).toBeGreaterThan(50);
  });

  it('a man with a standout leads with its top piece and gives it room: no night sentence, at most one other piece', () => {
    let n = 0;
    for (const x of [...noted(), ...playedNoted()]) {
      const key = standoutOf(x.input);
      expect(x.rep.facts!.standout === null).toBe(key === null);
      if (key === null) continue;
      n++;
      const parts = noteParts(x.input);
      expect(parts.pieces[0]!.key, x.p.id).toBe(key);
      expect(PART.get(parts.pieces[0]!.text)!.top, parts.pieces[0]!.text).toBe(true);
      expect(parts.saw).toBeNull();
      expect(parts.pieces.length).toBeLessThanOrEqual(2);
      const body = x.rep.said!.text.toLowerCase(), first = fill(parts.pieces[0]!.text, x.input.slots).toLowerCase();
      // Of his own side it stands in a sentence of its own; before what he holds against a man, it is the turn's first half.
      if (parts.pieces.every((pc) => pc.side === 'plus')) expect(body, x.p.id).toContain(`${first}.`);
      else expect(body, x.p.id).toContain(first);
    }
    const share = n / (noted().length + playedNoted().length);
    console.log(`standout share ${share.toFixed(3)} (${n})`);
    expect(n).toBeGreaterThan(10); expect(share).toBeLessThan(0.5);
  });

  it('a man he is against with only praise known hears the turn said: his note ends in a turn, never a bare against or bust push', () => {
    let n = 0;
    for (const x of sample.filter((y) => y.views === 5).slice(0, 600)) for (const feeling of ['against', 'bust'] as const) {
      const input = { ...x.input, feeling, found: x.input.found.filter((f) => f.side === 'plus') };
      const t = note(input);
      if (t === null) continue;
      n++;
      const parts = noteParts(input);
      expect(parts.flipped).toBe(true);
      expect(BITS.turn.against.map((r) => parsePart(r).text), t).toContain(parts.push);
    }
    expect(n).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Final fix: the top of the class talks about what puts him there; not two nights in a row

/** The claims over a whole class or everyone a scout has seen, as the bank's `class` mark covers them. */
const CLASS_WIDE = /in (this|the) class|I've seen this year|as good as I've seen|as quick as I've seen|as high as I've seen|best hands in tight I've seen|nobody's better|nobody outworks|nobody gets across|nobody in (this|the) class/i;

describe('a man at the top he likes (final fix A2)', () => {
  it('opens on strong praise of his best known trait, on his card; a class-wide claim only at the strong line; facts.standout set and decides the plus side', () => {
    let n = 0, wide = 0;
    for (const x of [...noted(), ...playedNoted()]) {
      if (x.input.standing !== 'top' || !['must', 'for', 'fine'].includes(x.input.feeling)) continue;
      const traits = x.input.found.filter((f) => f.side === 'plus' && f.key.startsWith('+')).sort((a, b) => b.strength - a.strength);
      if (traits.length === 0) continue;
      n++;
      const parts = noteParts(x.input), first = parts.pieces[0]!, part = PART.get(first.text)!, where = `${x.p.id}: ${x.rep.said!.text}`;
      expect(parts.lead, where).toBeNull();
      expect(first.side, where).toBe('plus');
      expect(first.key, where).toBe(traits[0]!.key);
      expect(x.rep.strengths[0]!.tag, where).toBe(first.key.slice(1));            // the card's first Strength
      expect(part.top, where).toBe(true);
      expect(x.rep.said!.text.startsWith(fill(first.text, x.input.slots).charAt(0).toUpperCase() + fill(first.text, x.input.slots).slice(1)), where).toBe(true);
      const strong = x.view.range[1] >= N.topCeil && traits[0]!.strength >= N.topStrength * F.show;
      if (part.wide === true || CLASS_WIDE.test(first.text)) { wide++; expect(strong, where).toBe(true); }
      expect(x.rep.facts!.standout, where).not.toBeNull();
      expect(x.rep.facts!.decides[0], where).toBe(BITS.plus[first.key]!.find((r) => !r.includes('|') && !r.includes('{')));
    }
    console.log(`top men he likes with a known trait: ${n}, class-wide openings ${wide}`);
    expect(n).toBeGreaterThan(20);
  });

  it('a top man he is against or a bust on is argued as before: no top lead', () => {
    for (const x of sample.filter((y) => y.views === 5).slice(0, 300)) for (const feeling of ['against', 'bust'] as const) {
      const input = { ...x.input, feeling, standing: 'top' as const };
      const stand = standoutOf(input);
      // Only a real standout (strong, in a man rated high) is said the strong way.
      if (stand !== null) expect(x.view.range[1]).toBeGreaterThanOrEqual(N.topCeil);
      if (stand !== null) expect(input.found.find((f) => f.key === stand)!.strength).toBeGreaterThanOrEqual(N.topStrength * F.show);
    }
  });

  it('a trait finding is weighed on a like\'s units: found holds the trait\'s strength times traitScale', () => {
    const x = sample.find((y) => y.views === 5 && y.input.found.some((f) => f.key.startsWith('+')))!;
    const by = readOf(x.st, x.p)!.reads[0]!, raw = findingsOf(x.st, x.p, by).filter((f) => f.kind === 'trait');
    for (const f of x.input.found.filter((y) => y.key.startsWith('+'))) expect(f.strength).toBeCloseTo(raw.find((r) => r.key === f.key)!.strength * N.traitScale, 6);
    expect(N.traitScale).toBe(2);
  });
});

describe('a top man\'s opening line and pushes spread (final fix, part two)', () => {
  it('among the openings on one trait (ten or more), no single strong line is more than 60% of them, over two seeds', () => {
    // Each scout and man once (the samples hold one man at several viewings and in two states).
    const by = new Map<string, Map<string, number>>(), once = new Set<string>();
    for (const x of [...sample, ...played]) {
      const who = `${x.st.seed}|${x.scout.id}|${x.p.id}`;
      if (once.has(who)) continue;
      if (x.input.standing !== 'top' || !['must', 'for', 'fine'].includes(x.input.feeling)) continue;
      const stand = standoutOf(x.input);
      if (stand === null || !stand.startsWith('+') || note(x.input) === null) continue;
      const first = noteParts(x.input).pieces[0]!;
      if (first.key !== stand) continue;
      once.add(who);
      const m = by.get(stand) ?? new Map<string, number>();
      m.set(first.text, (m.get(first.text) ?? 0) + 1); by.set(stand, m);
    }
    let checked = 0;
    for (const [key, m] of by) {
      const n = [...m.values()].reduce((a, b) => a + b, 0);
      if (n < 10) continue;
      checked++;
      console.log(`${key}: ${n} openings, ${[...m.entries()].map(([t, c]) => `${c} "${t}"`).join(', ')}`);
      expect(Math.max(...m.values()) / n, key).toBeLessThanOrEqual(0.6);
    }
    expect(checked).toBeGreaterThan(2);
  });

  it('a push with a class-wide claim is said only of a man with a real standout', () => {
    const wide = Object.values(BITS.push).flatMap((l) => [...l]).map(parsePart).filter((p) => p.wide === true).map((p) => p.text);
    expect(wide).toContain("He's as good as anybody in this class.");
    let n = 0;
    for (const x of [...sample.filter((y) => y.views === 5), ...played]) for (const feeling of ['fine'] as const) {
      const input = { ...x.input, feeling, standing: 'top' as const }, parts = noteParts(input);
      if (parts.push === null || !wide.includes(parts.push)) continue;
      n++;
      const stand = standoutOf(input)!, f = input.found.find((y) => y.key === stand)!;
      expect(x.view.range[1]).toBeGreaterThanOrEqual(N.topCeil);
      expect(f.strength).toBeGreaterThanOrEqual(N.topStrength * F.show);
    }
    console.log(`class-wide pushes said: ${n}`);
  });
});

describe('not two nights in a row (final fix A3)', () => {
  it('a note whose piece is itself a night he watched tells no other night', () => {
    let withNight = 0, both = 0;
    for (const x of played) for (const talk of [1, 2, 3] as const) for (const feeling of ['for', 'fine', 'against'] as const) {
      const input = { ...x.input, feeling, persona: { ...x.input.persona, talk } };
      const parts = noteParts(input);
      if (!parts.pieces.some((pc) => PART.get(pc.text)!.night === true)) continue;
      withNight++;
      if (parts.saw !== null) both++;
    }
    console.log(`notes with a night piece: ${withNight}`);
    expect(withNight).toBeGreaterThan(20);
    expect(both).toBe(0);
  });
});
