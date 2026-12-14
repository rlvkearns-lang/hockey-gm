/** The scouts while the GM waits on other teams' picks: a man of theirs just taken (`gone`), a man of theirs still there as the GM's pick comes near (`near`) (`scout-draft.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { draftPick, draftSim, newLeague, onClock, openSummer, publicRank, setDraftAuto, simUntil, TUNING, type LeagueState, type Message, type ProspectsFile } from '../src/index';
import { afterPick } from '../src/scout-draft';
import { BITS } from '../src/scout-bits';
import { splitPrefix } from '../src/scout-tags';
import { personasOf, sharesFamily } from '../src/scout-note';
import { ourBoard } from '../src/scouting';
import { emptyTalk, say } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [5, 9, 3, 7, 11, 13];
const SCOUTS = ['scout1', 'scout2', 'scout3', 'scout4', 'scout5', 'scout6', 'scout7'];
const W = TUNING.talk.draft.wait;
/** Each seed's league at the draft's opening, with the letters its scouts wrote over the season; seed 5 without talk too. */
const withTalk = new Map<number, LeagueState>();
let plain5: LeagueState;
/** Seed 5 without letters, an empty talk, the draft just open. */
let open5: LeagueState;

beforeAll(() => {
  for (const seed of SEEDS) withTalk.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true }), fakeSim(), 'end')));
  plain5 = openSummer(simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }), fakeSim(), 'end'));
  open5 = { ...plain5, talk: emptyTalk() };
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
/** The men still on the board, our order. */
const left = (st: LeagueState): string[] => ourBoard(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
const talkOf = (st: LeagueState, who: string): number => personasOf(st.seed, st.scouts!).get(who)!.talk;

describe('gone: a man of his taken by another team', () => {
  it('a must man taken two picks before the GM\'s: one gone line from that scout and none from the others (certain for a talker); no memo', () => {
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

  it('a for man taken two picks before the GM\'s: said some of the time', () => {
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
});

describe('near: a man of his still there as the GM\'s pick comes', () => {
  it('a must man still there with the GM three picks away: a near line with "three"; none at four away', () => {
    const g = gmPicks(open5)[1]!;
    let three = 0;
    for (const who of SCOUTS) {
      const s3 = advanceTo(open5, g - 4), s4 = advanceTo(open5, g - 5);
      const man = left(s3)[60]!;
      expect(takenNext(s3)).not.toBe(man);
      const st3 = letter(s3, who, man, 'must');
      const out = draftSim(st3, 'next');
      expect(out.draft!.at).toBe(g - 3);
      const said = newer(out, st3);
      if (talkOf(s3, who) === 3) expect(said).toHaveLength(1);
      for (const m of said) {
        three++;
        expect(m).toMatchObject({ kind: 'near', who, feeling: 'must', prospect: { id: man, name: nameOf(s3, man) }, k: `near|${s3.draft!.year}|${g + 1}|${man}` });
        expect(m.text).toMatch(/\bthree\b/i);
        expect(m.text).toContain(lastOf(s3, man));
      }
      const st4 = letter(s4, who, man, 'must');
      expect(newer(draftSim(st4, 'next'), st4)).toHaveLength(0);
    }
    expect(three).toBeGreaterThanOrEqual(3);
  });

  it('"one" and "two" said true at the pick they follow; once a man a scout for one pick of the GM\'s; the voice on the clock that follows fades and says him as still there', () => {
    const still = BITS.draft.still.map((raw) => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`, 'i'));
    const words = ['one', 'two', 'three'];
    let checked = 0;
    for (const g of gmPicks(open5).slice(1, 4)) {
      const s0 = advanceTo(open5, g - 4);
      SCOUTS.forEach((who, i) => {
        const man = left(s0)[120 + 7 * i]!;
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
    const g = gmPicks(open5)[1]!;
    const s0 = advanceTo(open5, g - 2);
    const taken = takenNext(s0);
    let st = s0;
    for (const who of SCOUTS) st = letter(letter(st, who, taken, 'must'), who, left(s0)[30]!, 'must');
    expect(newer(draftSim(st, 'next'), st).length).toBe(1);
    expect(newer(draftSim(setDraftAuto(st, true), 'next'), st)).toHaveLength(0);
    expect(waits(draftSim(st, 'end'))).toHaveLength(0);
    // After the GM's last pick.
    const last = gmPicks(open5).pop()!;
    const s1 = advanceTo(open5, last + 1);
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
    const bank = [...Object.values(BITS.draft), ...Object.values(BITS.after), ...Object.values(BITS.wait)].flat()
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
      }
    }
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    console.log(`wait lines a draft: ${counts.join(', ')} (mean ${mean.toFixed(2)})`);
    expect(mean).toBeGreaterThanOrEqual(0.5);
    expect(mean).toBeLessThanOrEqual(4);
  }, 240000);
});

describe('the banks', () => {
  const all = [...BITS.wait.near, ...BITS.wait.gone];
  it('each line is talk: three words or more, known slots, tone prefixes only, no club, no never or always, no forecast, neighbouring sentences of no shared word family', () => {
    for (const raw of all) {
      const { tokens, text } = splitPrefix(raw);
      for (const t of tokens) expect(['hedge', 'sure'], raw).toContain(t);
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
  it('a near line says how many picks are left; a gone line does not blame the GM or name his pick', () => {
    for (const raw of BITS.wait.near) expect(/\{(n|picks)\}/.test(raw), raw).toBe(true);
    for (const raw of BITS.wait.gone) {
      expect(/\{(n|picks)\}/.test(raw), raw).toBe(false);
      expect(/\b(you|your|should)\b/i.test(splitPrefix(raw).text), raw).toBe(false);
    }
  });
});
