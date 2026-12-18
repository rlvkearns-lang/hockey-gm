/** The scouts while the GM waits on other teams' picks: a man of theirs just taken (`gone`), a man of theirs still there as the GM's pick comes near (`near`) (`scout-draft.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { draftPick, draftSim, newLeague, onClock, openSummer, publicRank, setDraftAuto, simUntil, TUNING, type LeagueState, type Message, type ProspectsFile } from '../src/index';
import { afterPick, draftVoices } from '../src/scout-draft';
import { BITS } from '../src/scout-bits';
import { splitPrefix } from '../src/scout-tags';
import { personasOf, sharesFamily } from '../src/scout-note';
import { ourBoard } from '../src/scouting';
import { emptyTalk, say } from '../src/talk';
import { streamOf } from '../src/growth';
import { fakeSim, leagueFile, unseen } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [5, 9, 3, 7, 11, 13];
const SCOUTS = ['scout1', 'scout2', 'scout3', 'scout4', 'scout5', 'scout6', 'scout7'];
const W = TUNING.talk.draft.wait;
/** Each seed's league at the draft's opening, with the letters its scouts wrote over the season; seed 5 without talk too. */
const withTalk = new Map<number, LeagueState>();
let plain5: LeagueState;
/** Seed 5 without letters, an empty talk, the draft just open. */
let open5: LeagueState;
/** `open5` with no scout's viewings enough to speak from (`unseen`): only the letters a test plants speak at the table (Task 17 fix round 1). */
let quiet5: LeagueState;

beforeAll(() => {
  for (const seed of SEEDS) withTalk.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true }), fakeSim(), 'end')));
  plain5 = openSummer(simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }), fakeSim(), 'end'));
  open5 = { ...plain5, talk: emptyTalk() };
  quiet5 = { ...unseen(plain5), talk: emptyTalk() };
}, 300000);

const nameOf = (st: LeagueState, id: string): string => st.prospects!.find((p) => p.id === id)!.name;
const lastOf = (st: LeagueState, id: string): string => nameOf(st, id).split(' ').slice(1).join(' ');
const letter = (st: LeagueState, who: string, id: string, feeling: Message['feeling'], kind: 'trip' | 'again' = 'trip'): LeagueState =>
  say(st, { who, from: 'them', kind, prospect: { id, name: nameOf(st, id) }, feeling, text: `A letter about ${id}.` });
const waits = (st: LeagueState): Message[] => (st.talk?.messages ?? []).filter((m) => m.kind === 'near' || m.kind === 'gone');
const newer = (st: LeagueState, before: LeagueState): Message[] => waits(st).filter((m) => m.id >= before.talk!.next);
/** The GM's picks, by index into the draft's picks. */
const gmPicks = (st: LeagueState): number[] => st.draft!.picks.flatMap((p, i) => (p.club === 'TOR' ? [i] : []));
/** The draft moved on to the pick at `idx`: other teams by their staff, the GM taking the best man left on the public lists. */
function advanceTo(st: LeagueState, idx: number): LeagueState {
  let s = st;
  while (s.draft!.at < idx) {
    if (onClock(s)!.club === 'TOR') { const taken = new Set(s.draft!.picks.map((p) => p.prospect)); s = draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!); }
    else s = draftSim(s, 'next');
  }
  return s;
}
/** The man the team on the clock takes (picks do not depend on talk). */
const takenNext = (st: LeagueState): string => draftSim(st, 'next').draft!.picks[st.draft!.at]!.prospect!;
/** A bank's lines as patterns of what was said with them (slots as any words). */
const patterns = (list: readonly string[]): RegExp[] => list.map((raw) => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`, 'i'));
const from = (list: readonly string[], text: string): boolean => patterns(list).some((r) => r.test(text));
/** The men still on the board, our order. */
const left = (st: LeagueState): string[] => ourBoard(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
/**
 * Task 15: a man inside the room at the pick of overall `o` as the board stands (at most floor(base + share x o) men left above him on the public list), counted `k` up from the
 * room's edge: a man a scout may say is still there for that pick.
 */
const inRoom = (st: LeagueState, o: number, k = 0): string => {
  const E = TUNING.talk.draft.early, room = Math.floor(E.base + E.share * o);
  const men = publicRank(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null).slice(0, room + 1).reverse();
  return men[Math.min(k, men.length - 1)]!;
};
const talkOf = (st: LeagueState, who: string): number => personasOf(st.seed, st.scouts!).get(who)!.talk;

describe('gone: a man of his taken by another team', () => {
  it('a must man taken with one pick in between before the GM\'s: one gone line from that scout and none from the others (certain for a talker); no memo', () => {
    const g = gmPicks(open5)[1]!;
    const s0 = advanceTo(open5, g - 2);
    const taken = takenNext(s0);
    let spoke = 0;
    for (const who of SCOUTS) {
      let st = letter(letter(s0, who, taken, 'must'), who, taken, 'must', 'again');
      // The others have men taken nowhere near: a for man far down our board.
      for (const o of SCOUTS.filter((x) => x !== who)) st = letter(st, o, left(s0)[200]!, 'for');
      const out = draftSim(st, 'next');
      const said = newer(out, st);
      expect(said.length).toBeLessThanOrEqual(1);
      expect(out.talk!.memory).toEqual(st.talk!.memory);
      if (talkOf(s0, who) === 3) expect(said).toHaveLength(1);
      if (said.length === 0) continue;
      spoke++;
      const m = said[0]!;
      expect(m.kind).toBe('gone');
      expect(m.who).toBe(who);
      expect(m.prospect).toEqual({ id: taken, name: nameOf(s0, taken) });
      expect(m.feeling).toBe('must');
      expect(m.k).toBe(`gone|${s0.draft!.year}|${g - 1}|${taken}`);
      expect(m.text).toContain(lastOf(s0, taken));
      // He never spoke up for him at a pick of the GM's: the plain bank.
      expect(from(BITS.wait.gone.plain, m.text), m.text).toBe(true);
    }
    expect(spoke).toBeGreaterThanOrEqual(3);
  });

  it('a must man taken far from the GM\'s pick can still be said; a for man taken ten picks before the GM\'s never', () => {
    const g = gmPicks(open5)[1]!;
    const s0 = advanceTo(open5, g - 10);
    const taken = takenNext(s0);
    let st = s0;
    for (const who of SCOUTS) st = letter(st, who, taken, 'for');
    expect(newer(draftSim(st, 'next'), st)).toHaveLength(0);
    let must = s0;
    for (const who of SCOUTS) must = letter(must, who, taken, 'must');
    expect(newer(draftSim(must, 'next'), must)).toHaveLength(1);
  });

  it('a for man taken with one pick in between before the GM\'s: said some of the time', () => {
    let spoke = 0, tries = 0;
    for (const g of gmPicks(open5).slice(1, 5)) {
      const s0 = advanceTo(open5, g - 2);
      const taken = takenNext(s0);
      for (const who of SCOUTS) {
        tries++;
        const st = letter(s0, who, taken, 'for');
        const said = newer(draftSim(st, 'next'), st);
        if (said.length > 0) { spoke++; expect(said[0]!.feeling).toBe('for'); expect(said[0]!.who).toBe(who); }
      }
    }
    expect(spoke).toBeGreaterThan(0);
    expect(spoke).toBeLessThan(tries);
  });

  it('a thin line about the man taken makes no voice', () => {
    const g = gmPicks(open5)[1]!;
    const s0 = advanceTo(open5, g - 2);
    const taken = takenNext(s0);
    let st = s0;
    for (const who of SCOUTS) st = say(st, { who, from: 'them', kind: 'trip', prospect: { id: taken, name: nameOf(s0, taken) }, feeling: 'must', text: "Not much to tell you yet. I'd need to see more of him." });
    expect(newer(draftSim(st, 'next'), st)).toHaveLength(0);
  });
  it('a must man his scout spoke up for at the GM\'s pick, the GM taking another, then taken by another team: the gone line is from gone.passed', () => {
    let checked = 0;
    for (const g of gmPicks(open5).slice(0, 3)) {
      const s0 = advanceTo(open5, g);
      SCOUTS.forEach((who, i) => {
        const man = inRoom(s0, g + 1, i);
        let st = draftVoices(letter(s0, who, man, 'must'));
        if (!st.talk!.messages.some((m) => m.kind === 'draft' && m.who === who && m.prospect?.id === man)) return;
        const best = (x: LeagueState): string => { const t = new Set(x.draft!.picks.map((p) => p.prospect)); return publicRank(x, x.draft!.year).find((id) => !t.has(id))!; };
        if (best(st) === man) return;
        st = draftPick(st, best(st));
        while (!st.draft!.done && st.draft!.at < st.draft!.picks.length) {
          if (onClock(st)!.club === 'TOR') { if (best(st) === man) return; st = draftPick(st, best(st)); continue; }
          const before = st;
          st = draftSim(st, 'next');
          if (st.prospects!.find((p) => p.id === man)?.club == null) continue;
          for (const m of newer(st, before).filter((x) => x.kind === 'gone')) {
            expect(m.who).toBe(who);
            expect(from(BITS.wait.gone.passed, m.text), m.text).toBe(true);
            checked++;
          }
          return;
        }
      });
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('near: a man of his still there as the GM\'s pick comes', () => {
  it('a must man still there with the GM three picks away: a near line with "three"; none at four away', () => {
    const g = gmPicks(open5)[1]!;
    let three = 0;
    for (const who of SCOUTS) {
      const s3 = advanceTo(open5, g - 4), s4 = advanceTo(open5, g - 5);
      const man = inRoom(s3, g + 1);
      expect(takenNext(s3)).not.toBe(man);
      const st3 = letter(s3, who, man, 'must');
      const out = draftSim(st3, 'next');
      expect(out.draft!.at).toBe(g - 3);
      const said = newer(out, st3);
      if (talkOf(s3, who) === 3) expect(said).toHaveLength(1);
      for (const m of said) {
        three++;
        expect(m).toMatchObject({ kind: 'near', who, feeling: 'must', prospect: { id: man, name: nameOf(s3, man) } });
        // The stamp: kind, year, the GM's pick, the man, and the picks made when it was said (a fifth field, so a page can tell when its count stops being true).
        expect(m.k).toBe(`near|${s3.draft!.year}|${g + 1}|${man}|${out.draft!.at}`);
        expect(m.text).toMatch(/\bthree\b/i);
        expect(m.text).toContain(lastOf(s3, man));
      }
      const st4 = letter(s4, who, man, 'must');
      expect(newer(draftSim(st4, 'next'), st4)).toHaveLength(0);
    }
    expect(three).toBeGreaterThanOrEqual(3);
  });

  it('"one" and "two" said true at the pick they follow; once a man a scout for one pick of the GM\'s; the voice on the clock that follows says him as still there', () => {
    const still = BITS.draft.still.map((raw) => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`, 'i'));
    const words = ['one', 'two', 'three'];
    let checked = 0;
    for (const g of gmPicks(quiet5).slice(1, 4)) {
      const s0 = advanceTo(quiet5, g - 4);
      SCOUTS.forEach((who) => {
        const man = inRoom(s0, g + 1);
        let st = letter(s0, who, man, 'must');
        for (let k = 0; k < 4; k++) {
          const before = st;
          st = draftSim(st, 'next');
          for (const m of newer(st, before)) {
            const n = g - st.draft!.at;
            expect(m.text, m.text).toMatch(new RegExp(`\\b${words[n - 1]}\\b`, 'i'));
            checked++;
          }
        }
        expect(onClock(st)!.club).toBe('TOR');
        const near = waits(st).filter((m) => m.kind === 'near' && m.who === who);
        expect(near.length).toBeLessThanOrEqual(1);
        // The last pick before his ran the voices on the clock (`draftSim`).
        const clock = st.talk!.messages.filter((m) => m.kind === 'draft' && m.who === who && m.prospect?.id === man);
        if (near.length === 1 && clock.length === 1) expect(still.some((r) => r.test(clock[0]!.text)), clock[0]!.text).toBe(true);
      });
    }
    expect(checked).toBeGreaterThan(5);
  });
  it('the count is true with traded picks: a pick in between held by another team through a trade, and the GM\'s own pick traded away', () => {
    const g = gmPicks(open5)[1]!;
    const s0 = advanceTo(open5, g - 4), d = s0.draft!;
    const man = inRoom(s0, g - 1);
    const swap = (i: number, club: string) => (p: (typeof d.picks)[number], j: number) => (j === i ? { ...p, club, from: p.club } : p);
    const other = (i: number): string => (d.picks[i]!.club === 'VAN' ? 'EDM' : 'VAN');
    // (a) The pick two before his went from one other team to another: still three picks before his.
    const a = { ...s0, draft: { ...d, picks: d.picks.map(swap(g - 2, other(g - 2))) } };
    // (b) His pick traded away and the one two before it traded to him: one pick before his.
    const b = { ...s0, draft: { ...d, picks: d.picks.map(swap(g, 'VAN')).map(swap(g - 2, 'TOR')) } };
    let said = 0;
    for (const [st0, word] of [[a, 'three'], [b, 'one']] as const) {
      expect(takenNext(st0)).not.toBe(man);
      let st: LeagueState = st0;
      for (const who of SCOUTS) st = letter(st, who, man, 'must');
      const out = newer(draftSim(st, 'next'), st);
      expect(out.length).toBeLessThanOrEqual(1);
      for (const m of out) { said++; expect(m.kind).toBe('near'); expect(m.text, m.text).toMatch(new RegExp(`\\b${word}\\b`, 'i')); }
    }
    expect(said).toBe(2);
  });

  it('a second near about the same man from the same scout is from near.again; the first from near.first', () => {
    let again = 0;
    for (const g of gmPicks(open5).slice(1, 4)) {
      const s0 = advanceTo(open5, g - 4);
      SCOUTS.forEach((who, i) => {
        // Task 17: a man around the GM's coming pick (before Task 17 a man far down the lists, whose early word on the clock made his later near line an again).
        const man = inRoom(s0, g + 1, i);
        let st = letter(s0, who, man, 'must');
        // Through his next two picks, taking the best man on the public lists.
        const stop = gmPicks(open5).find((x) => x > g)!;
        while (st.draft!.at <= stop && st.prospects!.find((p) => p.id === man)!.club === null) {
          if (onClock(st)!.club === 'TOR') { const t = new Set(st.draft!.picks.map((p) => p.prospect)); const best = publicRank(st, st.draft!.year).find((id) => !t.has(id))!; if (best === man) return; st = draftPick(st, best); }
          else st = draftSim(st, 'next');
        }
        const mine = st.talk!.messages.filter((m) => m.who === who && m.prospect?.id === man && (m.kind === 'near' || m.kind === 'draft'));
        mine.forEach((m, j) => {
          if (m.kind !== 'near') return;
          if (j === 0) expect(from(BITS.wait.near.first, m.text), m.text).toBe(true);
          else { expect(from(BITS.wait.near.again, m.text), m.text).toBe(true); again++; }
        });
      });
    }
    expect(again).toBeGreaterThan(0);
  });
});

describe('the final review (Important 1, Minor 1, T2.f, T2.g)', () => {
  /** A copy of `st` with `extra` added to its messages as said now (no cap: the letters stay). */
  const plant = (st: LeagueState, extra: Omit<Message, 'id' | 'date'>[]): LeagueState => {
    const t = st.talk!, date = t.messages[t.messages.length - 1]?.date ?? '2027-06-20';
    return { ...st, talk: { ...t, next: t.next + extra.length, messages: [...t.messages, ...extra.map((m, i) => ({ ...m, id: t.next + i, date }))] } };
  };

  it('six seeds: a scout speaks on the clock of a man he gave a near line for at this very pick no less often than of the same man without that line', () => {
    let withNear = 0, without = 0, pairs = 0;
    for (const seed of SEEDS) {
      let s = draftSim(withTalk.get(seed)!, 'mine');
      for (let k = 0; k < 3 && !s.draft!.done && onClock(s)?.club === 'TOR'; k++) {
        const d = s.draft!, pk = d.picks[d.at]!;
        const stamp = `draft|${d.year}|${pk.overall}|`, nearStamp = `near|${d.year}|${pk.overall}|`;
        const bare: LeagueState = { ...s, talk: { ...s.talk!, messages: s.talk!.messages.filter((m) => m.k?.startsWith(stamp) !== true && m.k?.startsWith(nearStamp) !== true) } };
        const board = new Set(s.prospects!.filter((p) => p.year === d.year && p.club === null).map((p) => p.id));
        const men = new Map<string, Omit<Message, 'id' | 'date'>>();
        for (const m of bare.talk!.messages) {
          if (m.from !== 'them' || !['trip', 'again', 'reply'].includes(m.kind) || (m.feeling !== 'must' && m.feeling !== 'for') || m.prospect === undefined || !board.has(m.prospect.id)) continue;
          men.set(`${m.who}|${m.prospect.id}`, { who: m.who, from: 'them', kind: 'near', prospect: m.prospect, feeling: m.feeling, text: `Still there: ${m.prospect.name}.`, k: `${nearStamp}${m.prospect.id}|${d.at - 1}` });
        }
        const spoke = (st: LeagueState): Set<string> => new Set(st.talk!.messages.filter((m) => m.kind === 'draft' && m.k?.startsWith(stamp) === true && m.feeling !== 'bust').map((m) => `${m.who}|${m.prospect!.id}`));
        const a = spoke(draftVoices(plant(bare, [...men.values()]))), b = spoke(draftVoices(bare));
        for (const key of men.keys()) { pairs++; if (a.has(key)) withNear++; if (b.has(key)) without++; }
        const taken = new Set(d.picks.map((p) => p.prospect));
        s = draftSim(draftPick(s, publicRank(s, d.year).find((id) => !taken.has(id))!), 'mine');
      }
    }
    console.log(`on the clock about a man: ${withNear} with a near line at this pick, ${without} without (${pairs} men)`);
    expect(without).toBeGreaterThan(0);
    expect(withNear).toBeGreaterThanOrEqual(without);
  });

  it('every still line his tone allows already said this draft: a man he spoke up for before is said from his usual bank; with one left, from still', () => {
    const fill = (t: string, last: string): string => splitPrefix(t).text.replace(/\{last\}/g, last).replace(/\{when\}/g, 'March');
    let usual = 0, still = 0;
    const g0 = gmPicks(quiet5)[0]!;
    for (const g of gmPicks(quiet5).slice(1, 5)) {
      const s0 = advanceTo(quiet5, g), year = s0.draft!.year;
      SCOUTS.forEach((who, i) => {
        const man = left(s0)[30 + 3 * i]!;
        // A must man (one letter: his usual bank is must1) he spoke up for at the GM's first pick.
        const base = plant(letter(s0, who, man, 'must'), [{ who, from: 'them', kind: 'draft', prospect: { id: man, name: nameOf(s0, man) }, feeling: 'must', text: `Take ${lastOf(s0, man)}.`, k: `draft|${year}|${g0 + 1}|${man}` }]);
        const other = SCOUTS[(i + 1) % SCOUTS.length]!;
        const said = (lines: readonly string[]): LeagueState => plant(base, lines.map((t, j) => ({ who: other, from: 'them' as const, kind: 'draft' as const, prospect: { id: `x${j}`, name: 'Sam Smith' }, feeling: 'for' as const, text: fill(t, 'Smith'), k: `draft|${year}|${g0 + 1}|x${j}` })));
        const mineOf = (st: LeagueState): Message | undefined => draftVoices(st).talk!.messages.find((m) => m.kind === 'draft' && m.who === who && m.k === `draft|${year}|${g + 1}|${man}`);
        const all = mineOf(said(BITS.draft.still));
        if (all !== undefined) { expect(from(BITS.draft.must1, all.text), all.text).toBe(true); expect(from(BITS.draft.still, all.text), all.text).toBe(false); usual++; }
        // All but one unprefixed still line said: he says that one.
        const free = BITS.draft.still.filter((t) => !t.includes('|'));
        const one = mineOf(said(BITS.draft.still.filter((t) => t !== free[0])));
        if (one !== undefined) { expect(one.text).toBe(fill(free[0]!, lastOf(s0, man))); still++; }
      });
    }
    expect(usual).toBeGreaterThan(0);
    expect(still).toBeGreaterThan(0);
  });

  it('at most TUNING.talk.draft.wait.nearPerOwn near lines for one pick of the GM\'s, across the whole table', () => {
    expect(W.nearPerOwn).toBe(1);
    let near = 0;
    for (const g of gmPicks(open5).slice(1, 5)) {
      let st = advanceTo(open5, g - 4);
      const board = left(st);
      for (const [i, who] of SCOUTS.entries()) st = letter(letter(st, who, board[40 + 2 * i]!, 'must'), who, board[41 + 2 * i]!, 'must');
      while (onClock(st)!.club !== 'TOR') st = draftSim(st, 'next');
      const mine = waits(st).filter((m) => m.kind === 'near' && m.k!.startsWith(`near|${st.draft!.year}|${g + 1}|`));
      expect(mine.length, mine.map((m) => m.text).join(' / ')).toBeLessThanOrEqual(W.nearPerOwn);
      near += mine.length;
    }
    expect(near).toBeGreaterThan(0);
  });

  it('an after line about a man counts as bringing him up: his near line about that man is from near.again ("Look at that." never follows "I\'d have gone him")', () => {
    let again = 0;
    for (const g of gmPicks(open5).slice(1, 4)) {
      const s0 = advanceTo(open5, g - 4), year = s0.draft!.year, prev = gmPicks(open5).filter((x) => x < g).pop()!;
      SCOUTS.forEach((who, i) => {
        const man = left(s0)[60 + 5 * i]!;
        let st = plant(letter(s0, who, man, 'must'), [{ who, from: 'them', kind: 'after', prospect: { id: man, name: nameOf(s0, man) }, feeling: 'must', text: `Well, I'd have gone ${lastOf(s0, man)}.`, k: `after|${year}|${prev + 1}|${who}` }]);
        for (let k = 0; k < 3; k++) {
          const before = st;
          st = draftSim(st, 'next');
          for (const m of newer(st, before).filter((x) => x.kind === 'near' && x.who === who && x.prospect?.id === man)) {
            expect(from(BITS.wait.near.again, m.text), m.text).toBe(true);
            again++;
          }
        }
      });
    }
    expect(again).toBeGreaterThan(0);
  });

  it('a near line for a pick of the GM\'s not yet made, the man then taken by another team: the gone line is from gone.plain', () => {
    let checked = 0;
    for (const g of gmPicks(open5).slice(1, 5)) {
      const s0 = advanceTo(open5, g - 3);
      // The man another team takes at the pick right after the near line.
      const man = takenNext(advanceTo(open5, g - 2));
      for (const who of SCOUTS) {
        let st = letter(s0, who, man, 'must');
        st = draftSim(st, 'next');
        if (!waits(st).some((m) => m.kind === 'near' && m.who === who && m.prospect?.id === man)) continue;
        const before = st;
        st = draftSim(st, 'next');
        expect(st.prospects!.find((p) => p.id === man)!.club).not.toBeNull();
        for (const m of newer(st, before).filter((x) => x.kind === 'gone' && x.who === who)) {
          expect(from(BITS.wait.gone.plain, m.text), m.text).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a near line only (no word on the clock), the GM taking another at that pick, the man then taken by another team: the gone line is from gone.passed', () => {
    let checked = 0;
    for (const g of gmPicks(open5).slice(1, 4)) {
      const s0 = advanceTo(open5, g + 1), year = s0.draft!.year;
      if (onClock(s0)!.club === 'TOR') continue;
      const man = takenNext(s0);
      for (const who of SCOUTS) {
        const st = plant(letter(s0, who, man, 'must'), [{ who, from: 'them', kind: 'near', prospect: { id: man, name: nameOf(s0, man) }, feeling: 'must', text: `${lastOf(s0, man)} is still there, one pick before ours.`, k: `near|${year}|${g + 1}|${man}|${g - 1}` }]);
        for (const m of newer(draftSim(st, 'next'), st).filter((x) => x.kind === 'gone' && x.who === who)) {
          expect(from(BITS.wait.gone.passed, m.text), m.text).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('a man too early for the GM\'s pick while he waits (Task 15)', () => {
  const E = TUNING.talk.draft.early;
  const roomAt = (o: number): number => Math.floor(E.base + E.share * o);
  const pubLeft = (st: LeagueState): string[] => publicRank(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);

  it('a near line only for a man in range at the GM\'s coming pick: none for a man past twice the room; the man at the room\'s edge gets them', () => {
    let far = 0, inside = 0, tries = 0;
    for (const g of gmPicks(open5).slice(1, 4)) {
      const s3 = advanceTo(open5, g - 4);
      const out = pubLeft(s3)[E.gem * roomAt(g + 1) + 10]!, edge = inRoom(s3, g + 1);
      for (const who of SCOUTS) for (const [man, isFar] of [[out, true], [edge, false]] as const) {
        let st = letter(s3, who, man, 'must');
        for (let k = 0; k < 3; k++) {
          const before = st;
          st = draftSim(st, 'next');
          const near = newer(st, before).filter((m) => m.kind === 'near' && m.prospect?.id === man);
          if (isFar) { far += near.length; tries++; } else inside += near.length;
        }
      }
    }
    expect(tries).toBeGreaterThan(0);
    expect(far).toBe(0);
    expect(inside).toBeGreaterThan(0);
  });

  it('a must man out of range at the GM\'s pick (nothing said of him there), the GM taking another, then taken by another team: no gone.passed line from that scout', () => {
    let checked = 0;
    for (const g of gmPicks(open5).slice(0, 4)) {
      const s0 = advanceTo(open5, g);
      const man = pubLeft(s0)[E.gem * roomAt(g + 1) + 1]!;
      for (const who of SCOUTS) {
        let st = draftVoices(letter(letter(s0, who, man, 'must'), who, man, 'must', 'again'));
        expect(st.talk!.messages.filter((m) => m.kind === 'draft' && m.prospect?.id === man)).toEqual([]);
        st = draftPick(st, pubLeft(st).find((id) => id !== man)!);
        while (!st.draft!.done && st.draft!.at < st.draft!.picks.length && onClock(st)!.club !== 'TOR') {
          const before = st;
          st = draftSim(st, 'next');
          if (st.prospects!.find((p) => p.id === man)!.club === null) continue;
          for (const m of newer(st, before).filter((x) => x.kind === 'gone' && x.who === who && x.prospect?.id === man)) {
            expect(from(BITS.wait.gone.passed, m.text), m.text).toBe(false);
            expect(from(BITS.wait.gone.plain, m.text), m.text).toBe(true);
            checked++;
          }
          break;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(0);
  });
});

describe('gone, only for a man around our pick (Task 17)', () => {
  const E = TUNING.talk.draft.early;
  const roomAt = (o: number): number => Math.floor(E.base + E.share * o);
  const pubLeft = (st: LeagueState): string[] => publicRank(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
  /** The pick on the clock in `st` made by its team with `id`, and the scouts' words on it (`afterPick`, the GM making his own picks). */
  const takeBy = (st: LeagueState, id: string): LeagueState => {
    const d = st.draft!, pk = d.picks[d.at]!, made = { ...pk, prospect: id };
    const after: LeagueState = { ...st, prospects: st.prospects!.map((p) => (p.id === id ? { ...p, club: pk.club, picked: [pk.round, pk.overall] as [number, number] } : p)), draft: { ...d, at: d.at + 1, picks: d.picks.map((x, i) => (i === d.at ? made : x)) } };
    return afterPick(after, made, true);
  };
  const goneDraw = (st: LeagueState, who: string): number => streamOf(st.seed, `${st.draft!.year}:${onClock(st)!.overall}:${who}`, 'talk:gone')();
  const chance = (st: LeagueState, who: string): number => Math.min(1, W.gone.must * TUNING.talk.letter.talkFactor[talkOf(st, who) - 1]!);

  it('6. a must man taken while far from our coming pick: no gone line; one in range at our coming pick: a gone line on the usual draw', () => {
    let said = 0, quiet = 0;
    for (const g of gmPicks(open5).slice(0, 3)) {
      const s0 = advanceTo(open5, g - 2);
      expect(onClock(s0)!.club).not.toBe('TOR');
      const far = pubLeft(s0)[E.gem * roomAt(g + 1) + 15]!, near = inRoom(s0, g + 1);
      for (const who of SCOUTS) {
        const farSt = letter(letter(s0, who, far, 'must'), who, far, 'must', 'again');
        expect(newer(takeBy(farSt, far), farSt), `${g} ${who}`).toEqual([]);
        const nearSt = letter(letter(s0, who, near, 'must'), who, near, 'must', 'again');
        const lines = newer(takeBy(nearSt, near), nearSt);
        if (goneDraw(s0, who) < chance(s0, who)) {
          expect(lines).toHaveLength(1);
          expect(lines[0]).toMatchObject({ kind: 'gone', who, prospect: { id: near } });
          said++;
        } else { expect(lines).toEqual([]); quiet++; }
      }
    }
    expect(said).toBeGreaterThan(0);
  });
});

describe('when nobody speaks while he waits', () => {
  it('never two new lines after one pick', () => {
    for (const g of gmPicks(open5).slice(0, 4)) {
      let st = advanceTo(open5, Math.max(0, g - 6));
      const board = left(st);
      for (const [i, who] of SCOUTS.entries()) st = letter(letter(st, who, board[i]!, 'must'), who, board[i + 7]!, 'must');
      while (onClock(st)!.club !== 'TOR') { const before = st; st = draftSim(st, 'next'); expect(newer(st, before).length).toBeLessThanOrEqual(W.perPick); }
    }
  });

  it('none with auto on, none with "Sim to end", none after the GM\'s last pick, none in a league without talk', () => {
    const g = gmPicks(quiet5)[1]!;
    const s0 = advanceTo(quiet5, g - 2);
    const taken = takenNext(s0);
    let st = s0;
    for (const who of SCOUTS) st = letter(letter(st, who, taken, 'must'), who, left(s0)[30]!, 'must');
    expect(newer(draftSim(st, 'next'), st).length).toBe(1);
    expect(newer(draftSim(setDraftAuto(st, true), 'next'), st)).toHaveLength(0);
    expect(waits(draftSim(st, 'end'))).toHaveLength(0);
    // After the GM's last pick.
    const last = gmPicks(quiet5).pop()!;
    const s1 = advanceTo(quiet5, last + 1);
    const t1 = takenNext(s1);
    let st1 = s1;
    for (const who of SCOUTS) st1 = letter(letter(st1, who, t1, 'must'), who, left(s1)[3]!, 'must');
    expect(newer(draftSim(st1, 'next'), st1)).toHaveLength(0);
    // Without talk: the same object from afterPick, no talk after the picks.
    const p = advanceTo(plain5, g - 2);
    expect(afterPick(p, { ...onClock(p)!, prospect: taken }, true)).toBe(p);
    expect(draftSim(p, 'next').talk).toBeUndefined();
  });
});

describe('whole drafts with the GM picking', () => {
  it('six seeds: picks as without talk; 0.5 to 4 lines a draft on average; no bank sentence twice in one draft; each one names a man who was there or had just gone', () => {
    const bank = [...Object.values(BITS.draft), ...Object.values(BITS.after), ...Object.values(BITS.wait.near), ...Object.values(BITS.wait.gone)].flat()
      .map((raw) => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`, 'i'));
    const counts: number[] = [];
    for (const seed of SEEDS) {
      const st = withTalk.get(seed)!;
      let s = draftSim(st, 'mine');
      while (!s.draft!.done && s.draft!.at < s.draft!.picks.length) {
        const taken = new Set(s.draft!.picks.map((p) => p.prospect));
        s = draftSim(draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!), 'mine');
      }
      const { talk: _t, ...bare } = st;
      // The GM took the same men by the same rule, so every pick is the same.
      let p = draftSim(bare as LeagueState, 'mine');
      while (!p.draft!.done && p.draft!.at < p.draft!.picks.length) {
        const taken = new Set(p.draft!.picks.map((x) => x.prospect));
        p = draftSim(draftPick(p, publicRank(p, p.draft!.year).find((id) => !taken.has(id))!), 'mine');
      }
      expect(p.talk).toBeUndefined();
      expect(s.draft!.picks).toEqual(p.draft!.picks);
      const w = waits(s);
      counts.push(w.length);
      const used = s.talk!.messages.filter((m) => ['draft', 'after', 'near', 'gone'].includes(m.kind)).map((m) => bank.findIndex((r) => r.test(m.text)));
      if (new Set(used).size !== used.length) console.log(s.talk!.messages.filter((m) => ['draft', 'after', 'near', 'gone'].includes(m.kind)).map((m) => `${m.kind} ${m.who} ${m.k} ${m.text}`).join('\n'));
      expect(used.every((i) => i >= 0), `${seed}`).toBe(true);
      expect(new Set(used).size, `${seed}`).toBe(used.length);
      const year = s.draft!.year;
      for (const m of w) {
        const at = Number(m.k!.split('|')[2]);
        const went = s.draft!.picks.find((q) => q.prospect === m.prospect!.id)?.overall ?? null;
        if (m.kind === 'gone') { expect(went, m.text).toBe(at); expect(s.draft!.picks[at - 1]!.club).not.toBe('TOR'); }
        else { expect(went === null || went >= at - W.near, m.text).toBe(true); expect(s.draft!.picks[at - 1]!.club).toBe('TOR'); }
        expect(m.k!.startsWith(`${m.kind}|${year}|`)).toBe(true);
        if (m.kind === 'near') {
          const before = s.talk!.messages.some((x) => x.id < m.id && x.who === m.who && x.prospect?.id === m.prospect!.id && (x.kind === 'draft' || x.kind === 'near') && x.feeling !== 'bust');
          expect(from(before ? BITS.wait.near.again : BITS.wait.near.first, m.text), m.text).toBe(true);
        }
      }
    }
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    console.log(`wait lines a draft: ${counts.join(', ')} (mean ${mean.toFixed(2)})`);
    expect(mean).toBeGreaterThanOrEqual(0.5);
    expect(mean).toBeLessThanOrEqual(4);
  }, 240000);
});

describe('the banks', () => {
  const near = [...BITS.wait.near.first, ...BITS.wait.near.again], gone = [...BITS.wait.gone.plain, ...BITS.wait.gone.passed];
  const all = [...near, ...gone];
  it('each line is talk: three words or more, known slots, tone or attitude prefixes only, no club, no never or always, no forecast, neighbouring sentences of no shared word family', () => {
    for (const raw of all) {
      const { tokens, text } = splitPrefix(raw);
      for (const t of tokens) expect(['hedge', 'sure', 'hard', 'soft'], raw).toContain(t);
      expect(text.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length, raw).toBeGreaterThanOrEqual(3);
      for (const m of text.matchAll(/\{(\w+)\}/g)) expect(['last', 'team', 'n', 'picks'], raw).toContain(m[1]);
      expect(text, raw).toContain('{last}');
      expect(/\bclubs?\b/i.test(text), raw).toBe(false);
      expect(/\b(never|always)\b/i.test(text), raw).toBe(false);
      expect(/\b(will|won't|gonna|going to|he'll|they'll|star)\b/i.test(text), raw).toBe(false);
      const sentences = text.split(/(?<=[.?!])\s+/);
      for (let i = 1; i < sentences.length; i++) expect(sharesFamily(sentences[i - 1]!, sentences[i]!), raw).toBe(false);
    }
    expect(new Set(all.map((r) => splitPrefix(r).text)).size).toBe(all.length);
  });
  it('a near line says how many picks are left before ours, never "away" (one pick away reads as next); a surprised opening only on a first mention', () => {
    for (const raw of near) { expect(/\{(n|picks)\}/.test(raw), raw).toBe(true); expect(/\baway\b/i.test(raw), raw).toBe(false); }
    for (const raw of BITS.wait.near.again) expect(/look at that|nobody's (taken|touched)/i.test(raw), raw).toBe(false);
  });
  it('a gone line does not count picks; a plain one says nothing of the GM; one about a man the GM passed says it without lecturing', () => {
    for (const raw of gone) expect(/\{(n|picks)\}/.test(raw), raw).toBe(false);
    for (const raw of BITS.wait.gone.plain) expect(/\b(you|your|should|nothing we could)\b/i.test(splitPrefix(raw).text), raw).toBe(false);
    for (const raw of BITS.wait.gone.passed) expect(/\b(you should|your fault|blame|mistake|told you so)\b/i.test(splitPrefix(raw).text), raw).toBe(false);
  });
});
