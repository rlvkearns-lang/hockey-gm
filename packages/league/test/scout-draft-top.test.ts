/** Task 17 fix round 1: at a top pick the table talks about the men around it, from what the scouts have seen as well as from their letters (`scout-draft.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { aroundPick, draftPick, draftSim, newLeague, onClock, openSummer, publicRank, simUntil, staffView, type LeagueState, type Message, type Prospect, type ProspectsFile } from '../src/index';
import { leadOf, noteInput } from '../src/report';
import { draftVoices } from '../src/scout-draft';
import { BITS } from '../src/scout-bits';
import { splitPrefix } from '../src/scout-tags';
import { ourBoard } from '../src/scouting';
import { say } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [5, 9, 3, 7, 11, 13];
/** Each seed's league at the draft's opening, with the letters its scouts wrote over the season (nothing planted). */
const opened = new Map<number, LeagueState>();

beforeAll(() => {
  for (const seed of SEEDS) opened.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true }), fakeSim(), 'end')));
}, 600000);

/** The league with the GM's team holding picks `os` (its own picks before the first of them given to the team that held it), played to the first: the voices are said. */
const atPicks = (st: LeagueState, os: number[]): LeagueState => {
  const d = st.draft!, mine = new Set(os), other = d.picks[os[0]! - 1]!.club;
  const picks = d.picks.map((p) => (mine.has(p.overall) ? { ...p, club: 'TOR', from: p.from ?? p.club } : p.club === 'TOR' && p.overall < os[0]! ? { ...p, club: other, from: p.from ?? 'TOR' } : p));
  const s = draftSim({ ...st, draft: { ...d, picks } }, 'mine');
  expect(onClock(s)!.overall).toBe(os[0]);
  return s;
};
const voicesAt = (st: LeagueState): Message[] => st.talk!.messages.filter((m) => m.k?.startsWith(`draft|${st.draft!.year}|${onClock(st)!.overall}|`) === true);
const manOf = (st: LeagueState, id: string): Prospect => st.prospects!.find((p) => p.id === id)!;
/** Whether `who` wrote the GM anything about the man (a letter, a second letter or an answer). */
const wroteAbout = (st: LeagueState, who: string, id: string): boolean =>
  st.talk!.messages.some((m) => m.who === who && m.prospect?.id === id && (m.kind === 'trip' || m.kind === 'again' || m.kind === 'reply'));
const reOf = (raw: string): RegExp => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`, 'i');
const fromBank = (list: readonly string[], text: string): boolean => list.some((raw) => reOf(raw).test(text));
/** Wording that leans on an earlier word to the GM. */
const SAID_BEFORE = /\{when\}|\b(told you|wrote you|talking about|stop saying|know where I stand|keep going on|remember)\b/i;
const MONTHS = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/;
const plainKid = BITS.draft.kid.filter((raw) => !SAID_BEFORE.test(splitPrefix(raw).text));
/** Whether the line's man is the first on our board among the men around its pick (the others `aroundPick` gives). */
const firstOfOurs = (st: LeagueState, m: Message): boolean => {
  const board = ourBoard(st, st.draft!.year), at = board.indexOf(m.prospect!.id);
  return at >= 0 && aroundPick(st, m).every((x) => board.indexOf(x.id) > at);
};

describe('the table at a top pick, nothing planted', () => {
  it('a voice at no fewer than 12 of the 30 picks 1 to 5 (six seeds); before fix round 1, at none', () => {
    let spoke = 0;
    const rows: string[] = [];
    for (const seed of SEEDS) for (let o = 1; o <= 5; o++) {
      const v = voicesAt(atPicks(opened.get(seed)!, [o]));
      if (v.length > 0) spoke++;
      rows.push(`${seed}/${o}: ${v.map((m) => `[${m.who} ${m.feeling}] ${m.text}`).join(' / ')}`);
    }
    console.log(`picks 1-5 with a voice: ${spoke}/30\n${rows.join('\n')}`);
    expect(spoke).toBeGreaterThanOrEqual(12);
  });

  it('a man he likes no more than fine is put forward only when he is our board\'s first among the pick\'s men, only by the staff\'s lead on him, from the kid lines that lean on no earlier word', () => {
    let fine = 0;
    for (const seed of SEEDS) for (const o of [1, 2, 3, 4, 5, 8, 12, 20, 33, 50]) {
      const s = atPicks(opened.get(seed)!, [o]);
      for (const m of voicesAt(s).filter((x) => x.feeling === 'fine')) {
        const p = manOf(s, m.prospect!.id);
        expect(firstOfOurs(s, m), `${seed}/${o} ${m.text}`).toBe(true);
        expect(m.who, `${seed}/${o} ${m.text}`).toBe(leadOf(s, p)!.scout.id);
        expect(fromBank(plainKid, m.text), m.text).toBe(true);
        expect(MONTHS.test(m.text), m.text).toBe(false);
        fine++;
      }
    }
    expect(fine).toBeGreaterThan(0);
  });

  it('a letter\'s feeling beats the lead\'s read: his letter against our first man and he does not put him forward; his letter that he must have him and he says so', () => {
    let tried = 0;
    for (const seed of SEEDS) for (let o = 1; o <= 5; o++) {
      const s0 = atPicks(opened.get(seed)!, [o]);
      const lead = voicesAt(s0).find((m) => m.feeling === 'fine');
      if (lead === undefined) continue;
      tried++;
      // The same table, with his letter on the man (the pick's voices said afresh).
      const fresh = { ...s0, talk: { ...s0.talk!, messages: s0.talk!.messages.filter((m) => !(m.k?.startsWith(`draft|${s0.draft!.year}|${o}|`) === true)) } };
      const letter = (feeling: Message['feeling']): Message[] => voicesAt(draftVoices(say(fresh, { who: lead.who, from: 'them', kind: 'trip', prospect: lead.prospect!, feeling, text: 'A letter.' })))
        .filter((x) => x.who === lead.who && x.prospect!.id === lead.prospect!.id);
      for (const m of letter('against')) expect(m.feeling, m.text).toBe('against');
      // His letter that he must have him: said as a must man, from the must lines.
      for (const m of letter('must')) { expect(m.feeling, m.text).toBe('must'); expect(fromBank([...BITS.draft.must, ...BITS.draft.must1], m.text), m.text).toBe(true); }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('a man he has only seen is never said as still there and carries the feeling of his note (`noteInput`), at the next pick too', () => {
    let seen = 0, next = 0;
    for (const seed of SEEDS) for (const o of [1, 2, 3, 4, 5, 8, 12, 20]) {
      let s = atPicks(opened.get(seed)!, [o, o + 1]);
      const check = (st: LeagueState): number => {
        let n = 0;
        for (const m of voicesAt(st)) {
          if (wroteAbout(st, m.who, m.prospect!.id) || m.feeling === 'against' || m.feeling === 'bust') continue;
          const p = manOf(st, m.prospect!.id);
          expect(fromBank(BITS.draft.still, m.text), m.text).toBe(false);
          expect(SAID_BEFORE.test(m.text) || MONTHS.test(m.text), m.text).toBe(false);
          expect(m.feeling, m.text).toBe(noteInput(st, p)!.feeling);
          expect(m.who, m.text).toBe(noteInput(st, p)!.scout.id);
          n++;
        }
        return n;
      };
      seen += check(s);
      const said = voicesAt(s)[0];
      if (said === undefined) continue;
      // The GM takes another man: the one he spoke of is still there at the next pick.
      const other = publicRank(s, s.draft!.year).find((id) => id !== said.prospect!.id && manOf(s, id).club === null)!;
      s = draftSim(draftPick(s, other), 'mine');
      if (onClock(s)?.overall !== o + 1) continue;
      next += check(s);
    }
    expect(seen).toBeGreaterThan(0);
    expect(next).toBeGreaterThan(0);
  });
});


describe('while other teams pick, nothing planted', () => {
  const roomAt = (o: number): number => Math.floor(2 + 0.25 * o);
  const isGem = (st: LeagueState, id: string): boolean => { const v = staffView(st, manOf(st, id)); return v.scouted && v.gem !== null; };
  /** The men around pick `at` on the board as it stood just before pick `before` (the public list less the men taken at earlier picks), our board's order. */
  const aroundAt = (st: LeagueState, before: number, at: number): string[] => {
    const taken = new Set(st.draft!.picks.slice(0, before - 1).map((p) => p.prospect));
    const left = publicRank(st, st.draft!.year).filter((id) => !taken.has(id));
    const near = new Set(left.filter((id, j) => j <= roomAt(at) || (isGem(st, id) && j <= 2 * roomAt(at))));
    return ourBoard(st, st.draft!.year).filter((id) => near.has(id));
  };
  const tookLines = BITS.wait.gone.plain.filter((raw) => !/\bmy guy\b/i.test(splitPrefix(raw).text));

  it('our first man around our coming pick, taken before it: his lead may say he went, from the plain lines but "my guy"; of no other man, from nobody else, nothing he has no letter for', () => {
    let gone = 0;
    for (const seed of SEEDS) for (const o of [3, 4, 5, 6, 8, 10, 12, 16, 20]) {
      const s = atPicks(opened.get(seed)!, [o]), year = s.draft!.year;
      for (const m of s.talk!.messages.filter((x) => x.kind === 'gone' && x.k?.startsWith(`gone|${year}|`) === true)) {
        const at = Number(m.k!.split('|')[2]), id = m.prospect!.id;
        // A line for a man he wrote he must have or is for is the letters' (Task 15); the rest are this one.
        const letters = s.talk!.messages.filter((x) => x.who === m.who && x.prospect?.id === id && (x.kind === 'trip' || x.kind === 'again' || x.kind === 'reply') && x.feeling !== undefined);
        if (letters.length > 0 && ['must', 'for'].includes(letters[letters.length - 1]!.feeling!)) continue;
        expect(aroundAt(s, at, o)[0], `${seed}/${o} at ${at}: ${m.text}`).toBe(id);
        expect(m.who, m.text).toBe(leadOf(s, manOf(s, id))!.scout.id);
        expect(fromBank(tookLines, m.text), m.text).toBe(true);
        expect(o - at - 1, m.text).toBeLessThanOrEqual(3);
        gone++;
      }
    }
    console.log(`gone lines for our first man: ${gone}`);
    expect(gone).toBeGreaterThan(0);
  });
});
