/** A scout's letters after a month of viewings, a second letter when he has seen more, asking a scout, answering a letter (`scout-letters.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { movedSince, thinLine } from '../src/scout-letters';
import { answerLetter, askScoutAbout, newLeague, sendScout, simUntil, tripScout, type LeagueState, type Message, type ProspectsFile } from '../src/index';
import { noteInput } from '../src/report';
import { BITS, type Feeling } from '../src/scout-bits';
import { note, noteParts, sharesFamily, type NoteInput } from '../src/scout-note';
import { draftYear } from '../src/draft';
import { isRealProspect } from '../src/prospects';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const FIRSTS = ['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01'];
const SEEDS = [5, 9];
/** More seeds, for the must share only (fix round 2: at least 12 must cases). */
const EXTRA = [3, 7, 11, 13, 17, 21, 23, 29];
/** Each seed's league with talk on the first of each month from November to April (just after that month's step). */
const months = new Map<number, LeagueState[]>();
let plainFeb: LeagueState;

beforeAll(() => {
  for (const seed of [...SEEDS, ...EXTRA]) {
    let st = newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true });
    const list: LeagueState[] = [];
    for (const d of FIRSTS) { st = simUntil(st, fakeSim(), { date: d }); list.push(st); }
    months.set(seed, list);
  }
  let plain = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  for (const d of FIRSTS.slice(0, 4)) plain = simUntil(plain, fakeSim(), { date: d });
  plainFeb = plain;
}, 600000);

const letters = (st: LeagueState): Message[] => (st.talk?.messages ?? []).filter((m) => m.from === 'them' && (m.kind === 'trip' || m.kind === 'again'));
const dated = (st: LeagueState, date: string): Message[] => letters(st).filter((m) => m.date === date);
const FEELINGS: readonly Feeling[] = ['bust', 'against', 'fine', 'for', 'must'];
const SURE = { low: 0, medium: 1, high: 2 };
const MORE = '(once more|twice more|\\w+ more times|a lot more)';
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** An `again` bank sentence, its prefix off and `{more}` read as any count. */
const AGAIN_OPEN = Object.values(BITS.again).flat().map((raw) => { const t = raw.includes('|') ? raw.slice(raw.indexOf('|') + 1) : raw; return new RegExp(`^${esc(t).replace(esc('{more}'), MORE)}`); });
const openingOf = (text: string): string | null => { for (const r of AGAIN_OPEN) { const m = r.exec(text); if (m !== null) return m[0]; } return null; };
const THIN = BITS.asked.thin.map((raw) => (raw.includes('|') ? raw.slice(raw.indexOf('|') + 1) : raw));
const isThin = (text: string): boolean => THIN.some((t) => new RegExp(`^${esc(t).replace(/\\\{\w+\\\}/g, '.+')}$`).test(text));
/** The words of a letter or reply after its opening, counted. */
const wordsOf = (t: string): number => t.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;
/** The note input a letter is built from: at most two findings; an `again` letter one new finding, a new night and his push (T.6), and what moved since his last letter (final fix wave). */
const letterInput = (st: LeagueState, m: Message, input: NoteInput): NoteInput =>
  m.kind === 'again' ? { ...input, cap: 2, again: true, heard: before(st, m).map((x) => x.text.toLowerCase()), moved: movedSince(before(st, m).pop()!, m.feeling!, m.knew!)?.moved ?? 'same' } : { ...input, cap: 2 };
/** What he wrote or said about the man before this message (his letters and answers), newest last. */
const before = (st: LeagueState, m: Message): Message[] => (st.talk?.messages ?? []).filter((x) => x.id < m.id && x.who === m.who && x.from === 'them' && x.prospect?.id === m.prospect?.id && ['trip', 'again', 'reply'].includes(x.kind));

describe('a scout writes after a month', () => {
  it('every letter\'s words are his note on that man that day (after the opening of an `again` letter)', () => {
    let checked = 0;
    for (const seed of SEEDS) months.get(seed)!.forEach((st, i) => {
      for (const m of dated(st, FIRSTS[i]!)) {
        if (isThin(m.text)) continue;
        const p = st.prospects!.find((q) => q.id === m.prospect!.id)!;
        const input = noteInput(st, p)!;
        expect(input.scout.id, m.text).toBe(m.who);
        const want = note(letterInput(st, m, input));
        if (m.kind === 'again') {
          const open = openingOf(m.text);
          expect(open, m.text).not.toBeNull();
          expect(m.text.slice(open!.length + 1), m.text).toBe(want);
        } else expect(m.text).toBe(want);
        expect(m.feeling).toBe(input.feeling);
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(10);
  });

  it('over the season no scout writes more than 14 letters, the staff 8 to 30, and some scout wrote none in some month (T.3)', () => {
    let quietMonth = false;
    for (const seed of SEEDS) {
      const list = months.get(seed)!, last = list[list.length - 1]!;
      const total = letters(last).length;
      expect(total, `${seed}`).toBeGreaterThanOrEqual(8);
      expect(total, `${seed}`).toBeLessThanOrEqual(30);
      // Mostly the kids he likes (T.8): against and bust at most half, must and for at least 40%.
      const share = (fs: Feeling[]): number => letters(last).filter((m) => m.feeling !== undefined && fs.includes(m.feeling)).length / total;
      console.log(`seed ${seed}: ${total} letters, against+bust ${share(['against', 'bust']).toFixed(2)}, must+for ${share(['must', 'for']).toFixed(2)}`);
      expect(share(['against', 'bust']), `${seed}`).toBeLessThanOrEqual(0.5);
      expect(share(['must', 'for']), `${seed}`).toBeGreaterThanOrEqual(0.4);
      for (const s of last.scouts!) {
        const n = letters(last).filter((m) => m.who === s.id).length;
        expect(n, `${seed} ${s.id}`).toBeLessThanOrEqual(14);
        if (FIRSTS.some((d) => !letters(last).some((m) => m.who === s.id && m.date === d))) quietMonth = true;
      }
    }
    expect(quietMonth).toBe(true);
  });

  it('a must man he saw that month is written about at least 70% of the time (at least 12 cases, more seeds pooled), a fine man under 25%', () => {
    const count: Record<'must' | 'fine', [number, number]> = { must: [0, 0], fine: [0, 0] };
    for (const seed of [...SEEDS, ...EXTRA]) {
      const list = months.get(seed)!;
      list.forEach((st, i) => {
        const prev = i === 0 ? undefined : list[i - 1]!;
        const year = draftYear(st);
        for (const p of st.prospects!.filter((q) => q.club === null && q.year === year && !isRealProspect(q))) {
          const input = noteInput(st, p);
          if (input === null || (input.feeling !== 'must' && input.feeling !== 'fine')) continue;
          const k = st.scouts!.findIndex((s) => s.id === input.scout.id);
          if ((st.viewings?.[p.id]?.[k] ?? 0) <= (prev?.viewings?.[p.id]?.[k] ?? 0)) continue;
          // A man he wrote about earlier with nothing moved is the `repeat` case, not this one.
          const earlier = (prev?.talk?.messages ?? []).filter((x) => x.who === input.scout.id && x.from === 'them' && x.prospect?.id === p.id);
          if (earlier.length > 0) continue;
          const c = count[input.feeling];
          c[1]++;
          if (dated(st, FIRSTS[i]!).some((m) => m.prospect?.id === p.id)) c[0]++;
        }
      });
    }
    console.log(`must cases: ${count.must[0]} of ${count.must[1]}; fine cases: ${count.fine[0]} of ${count.fine[1]}`);
    expect(count.must[1]).toBeGreaterThanOrEqual(12);
    expect(count.must[0] / count.must[1]).toBeGreaterThanOrEqual(0.7);
    expect(count.fine[1]).toBeGreaterThan(20);
    expect(count.fine[0] / count.fine[1]).toBeLessThan(0.25);
  });

  it('no scout writes about more than two men in a month; no letter is about a picked man or one out of the class', () => {
    for (const seed of SEEDS) months.get(seed)!.forEach((st, i) => {
      const today = dated(st, FIRSTS[i]!);
      for (const s of st.scouts!) expect(new Set(today.filter((m) => m.who === s.id).map((m) => m.prospect!.id)).size).toBeLessThanOrEqual(2);
      for (const m of today) {
        const p = st.prospects!.find((q) => q.id === m.prospect!.id)!;
        expect(p.club).toBeNull();
        expect(p.year).toBe(draftYear(st));
        expect(isRealProspect(p)).toBe(false);
        expect(m.prospect!.name).toBe(p.name);
        expect(m.k).toBeDefined();
      }
    });
  });

  it('an `again` letter comes only when his feeling, the staff\'s sureness or three more games moved, and opens with a sentence of the again bank', () => {
    let n = 0;
    for (const seed of SEEDS) {
      const last = months.get(seed)!.at(-1)!;
      for (const m of letters(last)) {
        const prev = before(last, m).pop();
        if (m.kind === 'trip') continue;
        n++;
        expect(prev, m.text).toBeDefined();
        expect(openingOf(m.text), m.text).not.toBeNull();
        const moved = prev!.feeling !== m.feeling || SURE[m.knew!.sure] > SURE[prev!.knew!.sure] || m.knew!.seen - prev!.knew!.seen >= 3;
        expect(moved, m.text).toBe(true);
        if (FEELINGS.indexOf(m.feeling!) < FEELINGS.indexOf(prev!.feeling!)) expect(BITS.again.cooler.some((r) => m.text.startsWith((r.includes('|') ? r.slice(r.indexOf('|') + 1) : r).split('{')[0]!))).toBe(true);
      }
    }
    expect(n).toBeGreaterThan(0);
  });

  it('the same seed writes the same letters; a league without talk plays exactly as the same league with talk taken off', () => {
    let st = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file, talk: true });
    for (const d of FIRSTS.slice(0, 4)) st = simUntil(st, fakeSim(), { date: d });
    expect(st.talk).toEqual(months.get(5)![3]!.talk);
    expect('talk' in plainFeb).toBe(false);
    const off = { ...st }; delete off.talk;
    expect(JSON.stringify(off)).toBe(JSON.stringify(plainFeb));
  });
});

describe('a letter is a man talking, not the card (round 2)', () => {
  /** Every letter of both seeds with the state of its day and its man's note input (thin letters aside). */
  const all = (): { st: LeagueState; m: Message; input: NoteInput }[] => {
    const out: { st: LeagueState; m: Message; input: NoteInput }[] = [];
    for (const seed of SEEDS) months.get(seed)!.forEach((st, i) => {
      for (const m of dated(st, FIRSTS[i]!)) {
        if (isThin(m.text)) continue;
        out.push({ st, m, input: noteInput(st, st.prospects!.find((q) => q.id === m.prospect!.id)!)! });
      }
    });
    return out;
  };

  it('a fine letter tells a night worth telling (two points or more, a goalie\'s good night), and fine letters are under 15% of a season\'s letters (T.4)', () => {
    let fine = 0, total = 0;
    for (const { st, m, input } of all()) {
      total++;
      if (m.feeling !== 'fine') continue;
      fine++;
      expect(input.night?.big, m.text).toBe(true);
      expect(noteParts(letterInput(st, m, input)).saw, m.text).not.toBeNull();
    }
    expect(total).toBeGreaterThan(0);
    expect(fine / total).toBeLessThan(0.15);
  });

  it('an against or bust letter comes only once he knows a worry about the man (T.5)', () => {
    for (const { st, m, input } of all()) {
      if (m.feeling !== 'against' && m.feeling !== 'bust') continue;
      // His age is no reason on its own (T.10): a worry besides 'old'.
      expect(input.found.some((f) => f.side === 'minus' && f.key !== 'old'), m.text).toBe(true);
      // He says why: the letter is not a turn from praise, and a first letter's words hold a worry piece (not his age).
      const parts = noteParts(letterInput(st, m, input));
      expect(parts.flipped, m.text).toBe(false);
      if (m.kind === 'trip') expect(parts.pieces.some((x) => x.side === 'minus' && x.key !== 'old'), m.text).toBe(true);
    }
  });

  it('a kid\'s age alone lets no against or bust letter out: seed 5, Colby Porter on Brayden Dion in April (T.10)', () => {
    const st = months.get(5)![5]!;
    const porter = st.scouts!.find((x) => x.name === 'Colby Porter')!;
    const m = dated(st, '2027-04-01').find((x) => x.who === porter.id && x.prospect?.name === 'Brayden Dion');
    expect(m?.text ?? null).not.toBe('Quiet in his own end, which is what you want. Older than most of them. We\'d be making a mistake.');
  });

  /** Sentences of a letter that say "liked" and "like" one after the other. */
  const likePair = (text: string): boolean => {
    const ss = text.split(/(?<=[.!?])\s+/);
    return ss.some((x, i) => i > 0 && ((/\bliked\b/i.test(ss[i - 1]!) && /\blike\b/i.test(x)) || (/\blike\b/i.test(ss[i - 1]!) && /\bliked\b/i.test(x))));
  };
  it('"liked" and "like" are the same word family', () => {
    expect(sharesFamily('I liked it.', "I wouldn't fight anybody over him, but I like him.")).toBe(true);
    expect(sharesFamily('He passed it.', 'Can pass the puck.')).toBe(true);
  });
  it('no letter says "liked" and then "like" (or the other way) in neighbouring sentences: seed 5, Colby Porter on Shane MacKay in December, and both seasons', () => {
    const st = months.get(5)![1]!;
    const porter = st.scouts!.find((x) => x.name === 'Colby Porter')!;
    const m = dated(st, '2026-12-01').find((x) => x.who === porter.id && x.prospect?.name === 'Shane MacKay');
    expect(m).toBeDefined();
    expect(likePair(m!.text), m!.text).toBe(false);
    let n = 0;
    for (const seed of SEEDS) for (const s of months.get(seed)!) for (const x of letters(s)) { n++; expect(likePair(x.text), x.text).toBe(false); }
    expect(n).toBeGreaterThan(10);
  });

  it('a letter names at most two findings; an `again` letter no lead and at most one finding he had not told before (T.6)', () => {
    let agains = 0;
    for (const { st, m, input } of all()) {
      const parts = noteParts(letterInput(st, m, input));
      expect(parts.pieces.length, m.text).toBeLessThanOrEqual(2);
      if (m.kind !== 'again') continue;
      agains++;
      expect(parts.lead, m.text).toBeNull();
      expect(parts.pieces.length, m.text).toBeLessThanOrEqual(1);
      const heard = before(st, m).map((x) => x.text.toLowerCase());
      for (const p of parts.pieces) {
        const raws = (BITS as unknown as Record<string, Record<string, string[]>>)[p.side]![p.key]!;
        const said = raws.some((r) => { const t = (r.includes('|') ? r.slice(r.indexOf('|') + 1) : r).toLowerCase(); return !t.includes('{') && heard.some((h) => h.includes(t)); });
        expect(said, m.text).toBe(false);
      }
    }
    expect(agains).toBeGreaterThan(0);
  });

  it('an answer when asked names at most three findings', () => {
    const st = months.get(5)![3]!, year = draftYear(st);
    let n = 0;
    for (const p of st.prospects!.filter((q) => q.club === null && q.year === year && !isRealProspect(q))) {
      const input = noteInput(st, p);
      if (input === null) continue;
      n++;
      expect(noteParts({ ...input, persona: { ...input.persona, talk: 3 }, more: 1, cap: 3 }).pieces.length).toBeLessThanOrEqual(3);
    }
    expect(n).toBeGreaterThan(20);
  });

  it('no letter or answer is under four words after its opening (T.7)', () => {
    for (const { m } of all()) {
      const open = m.kind === 'again' ? openingOf(m.text) : null;
      expect(wordsOf(open === null ? m.text : m.text.slice(open.length)), m.text).toBeGreaterThanOrEqual(4);
    }
    const st = months.get(5)![3]!, year = draftYear(st);
    let asked = st, n = 0;
    for (const p of st.prospects!.filter((q) => q.club === null && q.year === year && !isRealProspect(q) && (st.viewings?.[q.id] ?? []).length > 0)) {
      asked = askScoutAbout(asked, p.id); n++;
      const a = asked.talk!.messages.at(-1)!;
      expect(isThin(a.text) || wordsOf(a.text) >= 4, a.text).toBe(true);
    }
    expect(n).toBeGreaterThan(20);
  });
});

describe('he does not say it the same way twice', () => {
  it('a later letter on a man tells no night he told before, and no `again` letter opens as his last one did', () => {
    let nights = 0;
    for (const seed of SEEDS) {
      const last = months.get(seed)!.at(-1)!;
      for (const m of letters(last)) {
        const told = before(last, m).map((x) => x.text);
        const night = /against (.+?)(,| when| the night| with me| and he)/.exec(m.text);
        if (night !== null && told.length > 0) { nights++; expect(told.some((t) => t.includes(`against ${night[1]}`)), m.text).toBe(false); }
      }
      for (const s of last.scouts!) {
        const opens = letters(last).filter((m) => m.who === s.id && m.kind === 'again').map((m) => AGAIN_OPEN.findIndex((r) => r.test(m.text)));
        for (let i = 1; i < opens.length; i++) expect(opens[i], s.id).not.toBe(opens[i - 1]);
      }
    }
    expect(nights).toBeGreaterThan(0);
  });
});

describe('the new banks', () => {
  const SELF = /\bI('ve| have)? always\b|\bmy (kind|type) of\b|\bin my (day|years)\b|\bold[- ]school\b|\bcall me\b|\bI'?m a (guy|man|scout)\b|\bI (value|prefer|tend to)\b|\bgrain of salt\b|\bweigh that\b/i;
  const all = [...Object.values(BITS.again).flat(), ...Object.values(BITS.asked).flat(), ...Object.values(BITS.gm).flat()];
  it('has four again sentences for each of surer, cooler and same, eight thin lines, and a few lines each for a colleague higher or lower', () => {
    for (const k of ['surer', 'cooler', 'same'] as const) expect(BITS.again[k].length, k).toBeGreaterThanOrEqual(4);
    expect(BITS.asked.thin.length).toBeGreaterThanOrEqual(8);
    for (const k of ['higher', 'lower'] as const) expect(BITS.asked[k].length, k).toBeGreaterThanOrEqual(3);
  });
  it('every line is a whole short sentence with known slots and prefixes; no club, nobody describes himself, no line twice', () => {
    const TOKENS = new Set(['must', 'for', 'fine', 'against', 'bust', 'up', 'still', 'once', 'lot']);
    for (const raw of all) {
      const bar = raw.indexOf('|'), t = bar < 0 ? raw : raw.slice(bar + 1);
      if (bar >= 0) for (const tok of raw.slice(0, bar).split(' ')) expect(TOKENS.has(tok), raw).toBe(true);
      expect(/^[A-Z{]/.test(t) && /[.!?]$/.test(t), raw).toBe(true);
      expect(t.length, raw).toBeLessThanOrEqual(90);
      for (const m of t.matchAll(/\{(\w+)\}/g)) expect(['more', 'seen', 'other', 'last'], raw).toContain(m[1]);
      expect(/\bclubs?\b/i.test(t), raw).toBe(false);
      expect(SELF.test(t), raw).toBe(false);
    }
    expect(new Set(all.map((r) => r.toLowerCase())).size).toBe(all.length);
  });
  it('has four `still` openings for any feeling and three for a man he is against (round 2)', () => {
    expect(BITS.again.surer.filter((r) => r.startsWith('still|')).length).toBeGreaterThanOrEqual(4);
    expect(BITS.again.surer.filter((r) => r.startsWith('still against bust|')).length).toBeGreaterThanOrEqual(3);
  });
  it('no thin line promises a trip or a look the game does not make; nothing reads "past liking" (fix round 2)', () => {
    for (const raw of BITS.asked.thin) expect(/\b(I'll|ask me again|keep an eye|go back|be back|after I've been)\b/i.test(raw), raw).toBe(false);
    for (const raw of Object.values(BITS.again).flat()) expect(/past liking/i.test(raw), raw).toBe(false);
  });
  it('"a lot more" only when the other scout has seen him three more games; no thin line from a scout who has seen him nine or more', () => {
    for (let k = 0; k < 40; k++) {
      expect(thinLine(4, { name: 'Ann Other', more: 2 }, `t${k}`), `${k}`).not.toMatch(/a lot more/);
      expect(thinLine(8, null, `t${k}`)).not.toMatch(/a lot/);
    }
    expect([...Array(40).keys()].some((k) => /a lot more/.test(thinLine(2, { name: 'Ann Other', more: 3 }, `t${k}`)))).toBe(true);
    expect(() => thinLine(9, null, 'x')).toThrow();
  });
  it('a piece of a note is never one or two words: a chip is said as speech (T.9)', () => {
    for (const side of ['plus', 'minus'] as const) for (const [k, list] of Object.entries(BITS[side])) for (const raw of list) {
      const t = raw.includes('|') ? raw.slice(raw.indexOf('|') + 1) : raw;
      expect(t.split(/\s+/).length, `${side}.${k}: ${raw}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('a sentence and the push after it do not share a word family ("I liked it." then "... I like him.") in any letter or note of the class (T.9)', () => {
    let checked = 0;
    for (const seed of SEEDS) for (const st of months.get(seed)!) {
      const year = draftYear(st);
      for (const p of st.prospects!.filter((q) => q.club === null && q.year === year && !isRealProspect(q))) {
        const input = noteInput(st, p);
        if (input === null) continue;
        const parts = noteParts(input);
        if (parts.push === null) continue;
        const sentences = (note(input) ?? '').split(/(?<=[.!?])\s+/);
        const pushAt = sentences.findIndex((x, i) => i > 0 && parts.push !== null && x.startsWith(parts.push.split(' ')[0]!) && i === sentences.length - (parts.push.split(/(?<=[.!?])\s+/).length));
        if (pushAt <= 0) continue;
        checked++;
        expect(sharesFamily(sentences[pushAt - 1]!, sentences.slice(pushAt).join(' ')), note(input)!).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
  it('a "same" sentence claims no count under three, and "once" lines are the only ones that say he saw him one game', () => {
    for (const raw of BITS.again.same) expect(/\b(once|twice|a couple)\b/i.test(raw), raw).toBe(false);
    for (const raw of BITS.asked.thin) if (/\b(once|one game|one night)\b/i.test(raw)) expect(raw.startsWith('once|'), raw).toBe(true);
  });
});

describe('a man the GM sent a scout to see', () => {
  it('gets a trip letter from that scout the month the games are seen', () => {
    const dec = months.get(5)![1]!;
    const year = draftYear(dec);
    const written = new Set(letters(months.get(5)!.at(-1)!).map((m) => m.prospect!.id));
    const p = dec.prospects!.find((q) => q.club === null && q.year === year && !isRealProspect(q) && !written.has(q.id) && (dec.viewings?.[q.id] ?? []).length === 0)!;
    const jan = simUntil(sendScout(dec, p.id), fakeSim(), { date: '2027-01-01' });
    const who = tripScout(dec, p.id)!;
    const got = dated(jan, '2027-01-01').filter((m) => m.prospect?.id === p.id);
    expect(got).toHaveLength(1);
    expect(got[0]!.who).toBe(who);
    expect(got[0]!.kind).toBe('trip');
    expect(got[0]!.choices!.map((c) => c.key)).toEqual(['again', 'noted']);
  });
});

describe('asking a scout', () => {
  it('gives the GM\'s question and the answer of the scout who knows him best; one ask a man a day; nobody has seen him', () => {
    const st = months.get(5)![3]!;
    const year = draftYear(st);
    const seen = st.prospects!.find((q) => q.club === null && q.year === year && !isRealProspect(q) && noteInput(st, q) !== null)!;
    const asked = askScoutAbout(st, seen.id);
    const [q, a] = asked.talk!.messages.slice(-2);
    expect(q!.from).toBe('me');
    expect(q!.kind).toBe('asked');
    expect(q!.text).toContain(seen.name.slice(seen.name.indexOf(' ') + 1));
    expect(a!.from).toBe('them');
    expect(a!.kind).toBe('reply');
    expect(a!.who).toBe(noteInput(st, seen)!.scout.id);
    expect(a!.text.length).toBeGreaterThan(10);
    expect(asked.talk!.memory[a!.who]!.at(-1)!.what).toBe('asked');
    expect(() => askScoutAbout(asked, seen.id)).toThrow('Already asked');
    expect(askScoutAbout({ ...asked, day: asked.day + 1 }, seen.id).talk!.messages.length).toBe(asked.talk!.messages.length + 2);
    const unseen = st.prospects!.find((q) => q.club === null && q.year === year && (st.viewings?.[q.id] ?? []).length === 0)!;
    expect(() => askScoutAbout(st, unseen.id)).toThrow('Nobody has seen him');
  });

  it('a man he has seen once gets a short "not much to tell you"', () => {
    const st = months.get(5)![0]!;
    const once = st.prospects!.find((q) => q.club === null && !isRealProspect(q) && Math.max(...(st.viewings?.[q.id] ?? [0])) === 1)!;
    const a = askScoutAbout(st, once.id).talk!.messages.at(-1)!;
    expect(isThin(a.text), a.text).toBe(true);
    // He leaves it with the GM: the answer can be answered.
    expect(a.choices!.map((c) => c.key)).toEqual(['again', 'noted']);
    const back = answerLetter(askScoutAbout(st, once.id), a.id, 'again');
    expect(back.sent).toContain(once.id);
  });

  it('asks once a man until something moved: in the summer the date does not move, so a second ask is refused (Already asked)', () => {
    const st = { ...months.get(5)![3]!, offseason: { season: '2026-27' } as never };
    const year = draftYear(st);
    const p = st.prospects!.find((q) => q.club === null && q.year === year && !isRealProspect(q) && noteInput(st, q) !== null)!;
    const once = askScoutAbout(st, p.id);
    expect(once.talk!.messages.at(-1)!.off).toBe(true);
    expect(() => askScoutAbout(once, p.id)).toThrow('Already asked');
  });

  it('refuses a man not of the coming class, and a league without talk', () => {
    const st = months.get(5)![3]!;
    const year = draftYear(st);
    const p = st.prospects!.find((q) => q.club === null && q.year === year && !isRealProspect(q) && noteInput(st, q) !== null)!;
    const moved = { ...st, prospects: st.prospects!.map((q) => (q.id === p.id ? { ...q, year: year + 1 } : q)) };
    expect(() => askScoutAbout(moved, p.id)).toThrow('Not in this class');
    expect(() => askScoutAbout({ ...st, talk: undefined }, p.id)).toThrow('No talk');
    expect(() => answerLetter({ ...st, talk: undefined }, 1, 'noted')).toThrow('No talk');
  });
});

describe('answering a letter', () => {
  it('again sends the scout back and says so; noted is heard; a second answer throws', () => {
    // March 1: a month step (April) is still to come (on April 1 "See him again" is too late: final fix wave).
    const st = months.get(5)![4]!;
    const m = letters(st).find((x) => x.choices?.some((c) => c.key === 'again'))!;
    const back = answerLetter(st, m.id, 'again');
    expect(back.sent).toContain(m.prospect!.id);
    expect(back.talk!.messages.find((x) => x.id === m.id)!.picked).toBe('again');
    const me = back.talk!.messages.at(-1)!;
    expect([me.from, me.kind, me.who]).toEqual(['me', 'me', m.who]);
    expect(back.talk!.memory[m.who]!.at(-1)!.what).toBe('sentBack');
    expect(() => answerLetter(back, m.id, 'noted')).toThrow('Already answered');
    const heard = answerLetter(st, m.id, 'noted');
    expect(heard.sent ?? []).not.toContain(m.prospect!.id);
    expect(heard.talk!.memory[m.who]!.at(-1)!.what).toBe('heard');
    expect(() => answerLetter(st, 99999, 'noted')).toThrow('No such message');
    expect(st.talk!.messages.find((x) => x.id === m.id)!.picked).toBeUndefined();
  });

  it('again on a man already sent: the answer is kept, no second trip', () => {
    const st = months.get(5)![4]!;
    const m = letters(st).find((x) => x.choices?.some((c) => c.key === 'again'))!;
    const sent = sendScout(st, m.prospect!.id);
    const back = answerLetter(sent, m.id, 'again');
    expect(back.sent!.filter((id) => id === m.prospect!.id)).toHaveLength(1);
    expect(back.talk!.messages.find((x) => x.id === m.id)!.picked).toBe('again');
    expect(back.talk!.messages.at(-1)!.from).toBe('me');
    expect(back.talk!.memory[m.who]!.at(-1)!.what).toBe('sentBack');
  });

  it('again on a man picked or out of the class since the letter: He is gone / Not in this class, the letter stays open and Noted still works', () => {
    const st = months.get(5)![4]!;
    const m = letters(st).find((x) => x.choices?.some((c) => c.key === 'again'))!;
    const picked = { ...st, prospects: st.prospects!.map((q) => (q.id === m.prospect!.id ? { ...q, club: 'OTT' } : q)) };
    expect(() => answerLetter(picked, m.id, 'again')).toThrow('He is gone');
    expect(picked.talk!.messages.find((x) => x.id === m.id)!.picked).toBeUndefined();
    expect(answerLetter(picked, m.id, 'noted').talk!.messages.find((x) => x.id === m.id)!.picked).toBe('noted');
    const gone = { ...st, prospects: st.prospects!.filter((q) => q.id !== m.prospect!.id) };
    expect(() => answerLetter(gone, m.id, 'again')).toThrow('He is gone');
    const later = { ...st, prospects: st.prospects!.map((q) => (q.id === m.prospect!.id ? { ...q, year: q.year + 1 } : q)) };
    expect(() => answerLetter(later, m.id, 'again')).toThrow('Not in this class');
  });

  it('a man the GM did not send never gets a thin letter (T.7)', () => {
    for (const seed of [...SEEDS, ...EXTRA]) for (const m of letters(months.get(seed)!.at(-1)!)) expect(isThin(m.text), m.text).toBe(false);
  });
});
