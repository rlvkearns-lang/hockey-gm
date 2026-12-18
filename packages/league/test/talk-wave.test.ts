/**
 * The final fix wave of the Talk plan, played: seeds 1 to 12 for a season and a draft each, the GM answering every letter (see him again half the time on a man the scout likes, else
 * noted), asking about two men in January, and picking from the top of our board. What the mail and the draft table must hold after the fixes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import {
  answerLetter, askScoutAbout, draftPick, draftSim, isThinLine, newLeague, openSummer, saveToJson, sendScout, simUntil, startNextSeason, threads, tripScout, unreadCount,
  type LeagueState, type Message, type ProspectsFile,
} from '../src/index';
import { canGoBack } from '../src/scout-letters';
import { BITS } from '../src/scout-bits';
import { parsePart } from '../src/scout-tags';
import { ourBoard } from '../src/scouting';
import { leadOf, noteInput } from '../src/report';
import { draftYear } from '../src/draft';
import { isRealProspect } from '../src/prospects';
import { TUNING } from '../src/tuning';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const h = (s: string): number => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; return x / 4294967296; };
/** Each seed: the state on each first of the month (after its step and the GM's answers), when the draft opens (`opened`), and after the draft. */
const runs = new Map<number, { months: LeagueState[]; opened: LeagueState; end: LeagueState; threw: string[] }>();

beforeAll(() => {
  for (const seed of SEEDS) {
    let st = newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true });
    const y0 = Number(st.season.slice(0, 4)), months: LeagueState[] = [], threw: string[] = [];
    for (const d of [`${y0}-11-01`, `${y0}-12-01`, `${y0 + 1}-01-01`, `${y0 + 1}-02-01`, `${y0 + 1}-03-01`, `${y0 + 1}-04-01`]) {
      st = simUntil(st, fakeSim(), { date: d });
      for (const m of st.talk!.messages) {
        if (m.choices === undefined || m.picked !== undefined) continue;
        const again = m.choices.some((c) => c.key === 'again') && (m.feeling === 'must' || m.feeling === 'for') && h(`${seed}|${m.id}`) < 0.5;
        try { st = answerLetter(st, m.id, again ? 'again' : 'noted'); } catch (e) { threw.push((e as Error).message); }
      }
      if (d.endsWith('01-01')) for (const k of [0, 5]) { const id = ourBoard(st, y0 + 1)[k]; if (id !== undefined) try { st = askScoutAbout(st, id); } catch { /* not askable */ } }
      months.push(st);
    }
    const opened = openSummer(simUntil(st, fakeSim(), 'end'));
    st = draftSim(opened, 'mine');
    while (!st.draft!.done && st.draft!.at < st.draft!.picks.length) {
      const left = ourBoard(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
      st = draftSim(draftPick(st, left[0]!), 'mine');
    }
    runs.set(seed, { months, opened, end: st, threw });
  }
}, 900000);

const said = (st: LeagueState): Message[] => st.talk!.messages.filter((m) => m.from === 'them');
const letters = (st: LeagueState): Message[] => said(st).filter((m) => m.kind === 'trip' || m.kind === 'again');
const sentences = (t: string): string[] => t.split(/(?<=[.!?])\s+/).filter((x) => x !== '');
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A bank sentence as a pattern of a whole sentence said with it (slots read as any words). */
const whole = (raw: string): RegExp => new RegExp(`^${esc(parsePart(raw).text).replace(/\\\{\w+\\\}/g, '.+')}$`, 'i');
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const AGAIN = Object.fromEntries((['surer', 'cooler', 'same'] as const).map((k) => [k, BITS.again[k].map((r) => new RegExp(`^${esc(r.includes('|') ? r.slice(r.indexOf('|') + 1) : r).replace(esc('{more}'), '.+?')}`))])) as Record<'surer' | 'cooler' | 'same', RegExp[]>;
const opening = (t: string): 'surer' | 'cooler' | 'same' | null => (['surer', 'cooler', 'same'] as const).find((k) => AGAIN[k].some((r) => r.test(t))) ?? null;
const PUSHES = (['must', 'for', 'fine', 'against', 'bust', 'top'] as const).flatMap((f) => BITS.push[f].map((raw) => ({ f, raw, re: whole(raw), strong: parsePart(raw).strong === true })));
const TURNS = [...BITS.turn.for, ...BITS.turn.against].map(whole);
const pushOf = (t: string): (typeof PUSHES)[number] | undefined => { const last = sentences(t).at(-1) ?? ''; return PUSHES.find((p) => p.re.test(last)); };
const PERSONAL = /\b(I|me|my|we|us|our|you|your)\b/i;
/** What he wrote or said about the man before this message, newest last. */
const before = (st: LeagueState, m: Message): Message[] => said(st).filter((x) => x.id < m.id && x.who === m.who && x.prospect?.id === m.prospect?.id && ['trip', 'again', 'reply'].includes(x.kind));

describe('no dead "See him again" (item 1)', () => {
  it('an April 1 letter has only Noted, and again on an older letter then throws Too late to go back', () => {
    let april = 0, tried = 0;
    for (const seed of SEEDS) {
      const apr = runs.get(seed)!.months[5]!;
      const date = apr.talk!.messages.filter((m) => m.kind === 'trip' || m.kind === 'again').at(-1)?.date;
      for (const m of letters(apr).filter((x) => x.date === date && date!.endsWith('04-01'))) { april++; expect(m.choices!.map((c) => c.key), m.text).toEqual(['noted']); }
      // An older letter left open with "See him again" cannot be sent on now.
      const stale = { ...apr, talk: { ...apr.talk!, messages: apr.talk!.messages.map((m) => (m.choices?.some((c) => c.key === 'again') ? { ...m, picked: undefined } : m)) } };
      const any = stale.talk.messages.find((m) => m.choices?.some((c) => c.key === 'again') && m.prospect !== undefined && apr.prospects!.find((p) => p.id === m.prospect!.id)?.club === null);
      if (any !== undefined) { tried++; expect(() => answerLetter(stale, any.id, 'again')).toThrow('Too late to go back'); }
      expect(canGoBack(apr, apr.prospects![0])).toBe(false);
    }
    console.log(`April 1 letters ${april} (all Noted only); stale "See him again" tried ${tried} (all refused)`);
    expect(april).toBeGreaterThan(5);
    expect(tried).toBeGreaterThan(5);
  });

  it('no GM ever sends a scout back after the last month step, and no thin line asks to be sent back when no trip can be made or one is waiting', () => {
    const PROMISE = /send me back|more looks|see more of him/i;
    for (const seed of SEEDS) {
      const { months, threw } = runs.get(seed)!;
      expect(threw.filter((t) => t === 'Too late to go back'), `${seed}`).toEqual([]);
      const apr = months[5]!;
      expect(apr.talk!.messages.filter((m) => m.from === 'me' && m.kind === 'me' && m.date.endsWith('04-01') && m.text !== 'Noted.'), `${seed}`).toEqual([]);
      months.forEach((st, i) => {
        const prev = i === 0 ? null : months[i - 1]!;
        for (const m of said(st).filter((x) => isThinLine(x.text) && PROMISE.test(x.text) && (prev === null || !prev.talk!.messages.some((y) => y.id === x.id)))) {
          // Written this month: the man could still be sent to (a step to come) and was not on the list when it was written.
          expect(i, m.text).toBeLessThan(5);
        }
      });
    }
  });

  it('after a man is drafted, an unanswered letter about him can no longer send anyone', () => {
    const st = runs.get(5)!.months[4]!;
    const m = letters(st).find((x) => x.choices?.some((c) => c.key === 'again'))!;
    const picked = { ...st, prospects: st.prospects!.map((q) => (q.id === m.prospect!.id ? { ...q, club: 'OTT' } : q)), talk: { ...st.talk!, messages: st.talk!.messages.map((x) => (x.id === m.id ? { ...x, picked: undefined } : x)) } };
    expect(() => answerLetter(picked, m.id, 'again')).toThrow('He is gone');
    expect(canGoBack(picked, picked.prospects!.find((q) => q.id === m.prospect!.id))).toBe(false);
  });
});

describe('a second letter builds (item 3)', () => {
  it('a surer letter ends in a push of the stronger half; a cooler one about a man he still likes gives a worry; a must first letter ends in his push', () => {
    let surer = 0, cooler = 0, must = 0;
    const MINUS = Object.values(BITS.minus).flat().map((r) => parsePart(r).text).filter((t) => !t.includes('{'));
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      for (const m of letters(end)) {
        const open = m.kind === 'again' ? opening(m.text) : null;
        if (open === 'surer') {
          surer++;
          const p = pushOf(m.text);
          if (p !== undefined && ['must', 'for', 'against', 'bust'].includes(p.f)) expect(p.strong, m.text).toBe(true);
        }
        if (open === 'cooler' && ['must', 'for', 'fine'].includes(m.feeling!)) {
          cooler++;
          const body = m.text.toLowerCase();
          expect(MINUS.some((t) => body.includes(t.toLowerCase())) || TURNS.some((r) => r.test(sentences(m.text).at(-1)!)), m.text).toBe(true);
        }
        if (m.kind === 'trip' && m.feeling === 'must' && !isThinLine(m.text)) {
          must++;
          const last = sentences(m.text).at(-1)!;
          expect(BITS.push.must.some((r) => whole(r).test(last)) || TURNS.some((r) => r.test(last)), m.text).toBe(true);
        }
      }
    }
    console.log(`surer ${surer}, cooler (liked) ${cooler}, must first ${must}`);
    expect(surer).toBeGreaterThan(5);
    expect(must).toBeGreaterThan(5);
  });

  it('no surer letter ends in a softer push than his last letter about the man', () => {
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      for (const m of letters(end).filter((x) => x.kind === 'again' && opening(x.text) === 'surer')) {
        const now = pushOf(m.text), was = before(end, m).map((x) => pushOf(x.text)).filter((x) => x !== undefined).at(-1);
        if (now === undefined || was === undefined) continue;
        const rank = (p: (typeof PUSHES)[number]): number => ({ bust: 0, against: 1, fine: 2, top: 2, for: 3, must: 5 }[p.f] + (p.strong ? 1 : 0));
        // Pushes of a man he likes rise or hold; of a man he does not, the same kind of push stays as hard.
        if (['must', 'for'].includes(now.f)) expect(rank(now), `${m.text} | was: ${was.raw}`).toBeGreaterThanOrEqual(rank(was));
      }
    }
  });
});

describe('a sent man is reported on, with true numbers (item 4)', () => {
  it('"{other} has seen more of him" only when he has', () => {
    let n = 0;
    for (const seed of SEEDS) for (const st of runs.get(seed)!.months) for (const m of said(st)) {
      const x = /^(?:Not much from me yet\. )?(.+?) has seen (?:a lot )?more of him/.exec(m.text);
      if (x === null || m.date !== st.talk!.messages.at(-1)!.date) continue;
      const i = st.scouts!.findIndex((s) => s.name === x[1]);
      n++;
      expect(st.viewings![m.prospect!.id]![i]!, m.text).toBeGreaterThan(m.knew!.seen);
    }
    console.log(`"has seen more" lines checked: ${n}`);
  });

  it('a man the GM sent a scout who is not his lead to see, past eight games, gets a letter from that scout that is not a "not much to tell you"', () => {
    const st = runs.get(5)!.months[2]!, year = draftYear(st);
    let checked = 0;
    for (const p of st.prospects!.filter((q) => q.club === null && q.year === year && !isRealProspect(q) && noteInput(st, q) !== null && !(st.sent ?? []).includes(q.id))) {
      const who = tripScout(st, p.id), lead = noteInput(st, p)!.scout.id;
      if (who === null || who === lead) continue;
      const i = st.scouts!.findIndex((s) => s.id === who), k = st.scouts!.findIndex((s) => s.id === lead);
      const views = [...(st.viewings![p.id] ?? [])];
      views[i] = 10; views[k] = Math.max(views[k] ?? 0, 30);
      const set = sendScout({ ...st, viewings: { ...st.viewings, [p.id]: views } }, p.id);
      const next = simUntil(set, fakeSim(), { date: `${year}-02-01` });
      const got = next.talk!.messages.filter((m) => m.who === who && m.prospect?.id === p.id && m.from === 'them' && m.date === `${year}-02-01`);
      expect(got.length, p.name).toBe(1);
      expect(isThinLine(got[0]!.text), got[0]!.text).toBe(false);
      expect(got[0]!.text, got[0]!.text).not.toMatch(/eight times/);
      if (++checked >= 3) break;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('asked about a man seen past eight games with nothing to say, a scout never says "eight times"', () => {
    for (const seed of SEEDS) for (const m of said(runs.get(seed)!.end).filter((x) => x.kind === 'reply')) if ((m.knew?.seen ?? 0) > 8) expect(m.text, m.text).not.toMatch(/eight times/);
  });
});

describe('the staff does not write as one man (items 5, 6)', () => {
  it('no two letters of one month share a sentence of five words or more', () => {
    let pairs = 0, months = 0;
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      const byMonth = new Map<string, Message[]>();
      for (const m of said(end).filter((x) => ['trip', 'again', 'reply'].includes(x.kind))) byMonth.set(m.date, [...(byMonth.get(m.date) ?? []), m]);
      for (const [date, list] of byMonth) {
        months++; pairs += (list.length * (list.length - 1)) / 2;
        const seen = new Map<string, Message>();
        for (const m of list) for (const s of new Set(sentences(m.text).map((x) => x.toLowerCase()))) {
          if (s.split(/\s+/).length < 5) continue;
          const other = seen.get(s);
          expect(other, `${seed} ${date}: "${s}" in #${other?.id} and #${m.id}`).toBeUndefined();
          seen.set(s, m);
        }
      }
    }
    console.log(`months of mail ${months}, pairs of same-month messages checked ${pairs}, shared sentences of five words or more 0`);
  });

  it('a man he has written about, with nothing moved, gets no fresh first letter', () => {
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      for (const m of letters(end).filter((x) => x.kind === 'trip' && x.feeling !== undefined)) {
        const earlier = before(end, m).filter((x) => !isThinLine(x.text));
        expect(earlier.map((x) => x.text), `${seed} #${m.id}: ${m.text}`).toEqual([]);
      }
    }
  });
});

describe('a thin line is no stand on a man (item 8)', () => {
  it('no thin line carries a feeling, and no draft voice stands on thin lines alone', () => {
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      for (const m of said(end)) if (isThinLine(m.text)) expect(m.feeling, m.text).toBeUndefined();
      for (const m of said(end).filter((x) => x.kind === 'draft')) {
        const b = said(end).filter((x) => x.who === m.who && x.prospect?.id === m.prospect?.id && x.id < m.id && ['trip', 'again', 'reply'].includes(x.kind));
        // A lead who has seen the man enough may speak from his read, with no letter (Task 17). His read as the draft opened: the draft changes no viewings.
        const opened = runs.get(seed)!.opened, lead = leadOf(opened, opened.prospects!.find((p) => p.id === m.prospect!.id)!);
        expect(b.some((x) => !isThinLine(x.text)) || (lead !== null && lead.scout.id === m.who), m.text).toBe(true);
      }
    }
  });
});

describe('a call keeps his words (item 11)', () => {
  it('each call made in play has the words of the letter his feeling stood in', () => {
    let n = 0;
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      for (const c of end.talk!.calls) {
        n++;
        expect(c.said, c.name).toBeDefined();
        const from = said(end).filter((m) => m.who === c.scout && m.prospect?.id === c.prospect && m.feeling !== undefined && ['trip', 'again', 'reply'].includes(m.kind)).at(-1)!;
        expect(c.said).toBe(from.ai ?? from.text);
        expect(c.said!.length).toBeLessThanOrEqual(400);
      }
    }
    expect(n).toBeGreaterThan(10);
  });
});

describe('the bank, as letters say it (item 7)', () => {
  it('never "Top 61?", never "{last}\'s" on a name, never "uses his size" with "a bit light"', () => {
    for (const seed of SEEDS) for (const m of said(runs.get(seed)!.end)) {
      const top = /Top (\d+)\?/.exec(m.text);
      if (top !== null) expect(Number(top[1]), m.text).toBeLessThanOrEqual(32);
      expect(/uses his size/i.test(m.text) && /\b(light|fill out|skinny|put on weight|keep growing)\b/i.test(m.text), m.text).toBe(false);
      if (m.prospect !== undefined) expect(m.text, m.text).not.toContain(`${m.prospect.name.slice(m.prospect.name.indexOf(' ') + 1)}'s `);
    }
    for (const raw of [...Object.values(BITS.draft).flat(), ...Object.values(BITS.after).flat(), ...Object.values(BITS.asked).flat()]) expect(raw, raw).not.toMatch(/\{(last|other)\}'s/);
  });
});

describe('a first letter is a man writing to his boss (item 14)', () => {
  it('at most one first letter in ten has no I, me, we or you in it; no closing sentence ends more than a fifth of one scout\'s letters in a season', () => {
    let first = 0, flat = 0, worst = 0;
    const examples: string[] = [];
    for (const seed of SEEDS) {
      const end = runs.get(seed)!.end;
      for (const m of letters(end).filter((x) => x.kind === 'trip')) { first++; if (!PERSONAL.test(m.text)) { flat++; examples.push(m.text); } }
      for (const s of end.scouts!) {
        const mine = letters(end).filter((m) => m.who === s.id);
        const ends = new Map<string, number>();
        for (const m of mine) { const k = (sentences(m.text).at(-1) ?? '').replace(/\d+/g, 'N'); ends.set(k, (ends.get(k) ?? 0) + 1); }
        for (const [k, c] of ends) if (c > 1) worst = Math.max(worst, c / mine.length);
        for (const [k, c] of ends) if (c > 1) expect(c / mine.length, `${seed} ${s.name}: "${k}" ends ${c} of ${mine.length}`).toBeLessThanOrEqual(0.2);
      }
    }
    console.log(`first letters ${first}, with no first or second person ${flat} (${(flat / first * 100).toFixed(1)}%); the most one closing sentence ends of a scout's letters: ${(worst * 100).toFixed(1)}%`);
    for (const x of examples.slice(0, 8)) console.log(`  ${x}`);
    expect(first).toBeGreaterThan(100);
    expect(flat / first).toBeLessThanOrEqual(0.1);
  });
});

describe('talk stays small over seasons (item 12)', () => {
  it('three seasons of a talk league: talk under 150 KB, messages within the cap, the threads\' unread add up to the count; a talk filled to the cap with long AI words under 450 KB', () => {
    let st = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file, talk: true });
    for (let s = 0; s < 3; s++) {
      st = draftSim(openSummer(simUntil(st, fakeSim(), 'end')), 'mine');
      while (!st.draft!.done && st.draft!.at < st.draft!.picks.length) {
        const left = ourBoard(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
        st = draftSim(draftPick(st, left[0]!), 'mine');
      }
      if (s < 2) st = startNextSeason(st);
    }
    const bytes = JSON.stringify(st.talk).length;
    console.log(`three seasons: ${st.talk!.messages.length} messages, ${st.talk!.calls.length} calls, talk ${(bytes / 1024).toFixed(1)} KB of a ${(saveToJson(st).length / 1024 / 1024).toFixed(2)} MB save`);
    expect(bytes).toBeLessThan(150 * 1024);
    expect(st.talk!.messages.length).toBeLessThanOrEqual(TUNING.talk.cap);
    expect(threads(st).reduce((a, t) => a + t.unread, 0)).toBe(unreadCount(st));
    const m0 = st.talk!.messages[0]!;
    const long = 'He can really skate and the hands are something else, the kind of kid you build a team around if he keeps going the way he is going now. '.repeat(3).slice(0, 400);
    // Every message at the cap, each with the longest built-in words and a 400-character AI text (the calls as played).
    const full = { ...st.talk!, messages: Array.from({ length: TUNING.talk.cap }, (_, i) => ({ ...m0, id: i + 1, text: m0.text.padEnd(260, '.'), ai: long })) };
    const fullBytes = JSON.stringify(full).length;
    // For the report: the calls at their cap too, each with 400 characters of his words.
    const calls = Array.from({ length: TUNING.talk.calls.cap }, () => ({ scout: 'scout1', prospect: 'p2030-100', name: 'Aleksander Kowalczyk', feeling: 'must' as const, date: '2030-03-01', pick: { year: 2030, round: 1, overall: 14, team: 'TOR' }, said: long }));
    console.log(`filled to the message cap: ${(fullBytes / 1024).toFixed(1)} KB; with the calls at their cap too: ${(JSON.stringify({ ...full, calls }).length / 1024).toFixed(1)} KB`);
    expect(fullBytes).toBeLessThan(450 * 1024);
  });
});
