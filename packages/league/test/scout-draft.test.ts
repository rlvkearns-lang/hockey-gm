/** The draft: a scout speaks up when the GM is on the clock, remembers what the GM did with his man, and every pick of a man a scout wrote about is kept as his call (`scout-draft.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { draftPick, draftSim, isRealProspect, loadFromJson, newLeague, onClock, openSummer, publicRank, saveToJson, setDraftAuto, simUntil, staffView, standingWith, TUNING, type Call, type LeagueState, type Message, type ProspectsFile } from '../src/index';
import { streamOf } from '../src/growth';
import { afterPick, callsOf, draftVoices } from '../src/scout-draft';
import { BITS } from '../src/scout-bits';
import { splitPrefix } from '../src/scout-tags';
import { personasOf, sharesFamily } from '../src/scout-note';
import { ourBoard } from '../src/scouting';
import { emptyTalk, say } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [5, 9];
/** More seeds for the rates only (the GM's clock states, no letters). */
const RATE_SEEDS = [3, 7, 11, 13];
const MONTHS = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/;
/** Seed 5 with talk at the season's end, before the summer opens. */
let done5: LeagueState;
/** Each seed's league at the draft's opening: with talk (its letters written over the season) and the same league made without talk. */
const withTalk = new Map<number, LeagueState>(), plain = new Map<number, LeagueState>();
/** Seed 5 without letters, with an empty talk, the GM's team on the clock. */
let atGm: LeagueState;
/** Seeds 5 and 9 without letters, an empty talk, the GM's team on the clock at each of his picks (he took the best public man before). */
const gmStates: LeagueState[] = [];
const SCOUTS = ['scout1', 'scout2', 'scout3', 'scout4', 'scout5', 'scout6', 'scout7'];

beforeAll(() => {
  for (const seed of SEEDS) {
    const done = simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true }), fakeSim(), 'end');
    if (seed === 5) done5 = done;
    withTalk.set(seed, openSummer(done));
    plain.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), 'end')));
  }
  atGm = draftSim({ ...plain.get(5)!, talk: emptyTalk() }, 'mine');
  for (const seed of RATE_SEEDS) plain.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), 'end')));
  for (const seed of [...SEEDS, ...RATE_SEEDS]) {
    let s = draftSim({ ...plain.get(seed)!, talk: emptyTalk() }, 'mine');
    while (!s.draft!.done && s.draft!.at < s.draft!.picks.length) {
      gmStates.push(s);
      const taken = new Set(s.draft!.picks.map((p) => p.prospect));
      s = draftSim(draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!), 'mine');
    }
  }
}, 300000);

/** The men still on the board, our order. */
const left = (st: LeagueState): string[] => ourBoard(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
const nameOf = (st: LeagueState, id: string): string => st.prospects!.find((p) => p.id === id)!.name;
/** A letter from a scout about a man, planted by hand. */
const letter = (st: LeagueState, who: string, id: string, feeling: Message['feeling'], kind: 'trip' | 'again' = 'trip'): LeagueState =>
  say(st, { who, from: 'them', kind, prospect: { id, name: nameOf(st, id) }, feeling, text: `A letter about ${id}.` });
/** A letter planted by hand on a given date, written in the season (no `off`). */
const dated = (st: LeagueState, who: string, id: string, feeling: Message['feeling'], date: string): LeagueState => {
  const t = st.talk!;
  const m: Message = { id: t.next, date, who, from: 'them', kind: 'trip', prospect: { id, name: nameOf(st, id) }, feeling, text: `A letter about ${id}.` };
  return { ...st, talk: { ...t, next: t.next + 1, messages: [...t.messages, m] } };
};
const bestLeft = (st: LeagueState): string[] => publicRank(st, st.draft!.year).filter((id) => st.prospects!.find((p) => p.id === id)!.club === null);
/**
 * Task 15: a man inside the room at the pick on the clock (at most floor(base + share x overall) men left above him on the public list), counted `k` up from the room's edge,
 * never `not`: a man a scout may tell the GM to take there.
 */
const inRoom = (st: LeagueState, k = 0, not?: string): string => {
  const E = TUNING.talk.draft.early, room = Math.floor(E.base + E.share * onClock(st)!.overall);
  const men = bestLeft(st).slice(0, room + 1).reverse().filter((id) => id !== not);
  return men[Math.min(k, men.length - 1)]!;
};
const draftMsgs = (st: LeagueState): Message[] => (st.talk?.messages ?? []).filter((m) => m.kind === 'draft');
const afterMsgs = (st: LeagueState): Message[] => (st.talk?.messages ?? []).filter((m) => m.kind === 'after');
const memos = (st: LeagueState, who: string): string[] => (st.talk?.memory[who] ?? []).map((m) => m.what);

describe('the GM on the clock', () => {
  it('is set up: the GM is on the clock and nobody has spoken', () => {
    expect(onClock(atGm)!.club).toBe('TOR');
    expect(draftMsgs(atGm)).toHaveLength(0);
    expect(atGm.talk!.calls).toHaveLength(0);
  });

  it('a must man and a for man on the board: when the must man speaks he is first; at most two messages; called twice it adds nothing', () => {
    let mustFirst = 0;
    for (const st0 of gmStates) for (let i = 0; i + 1 < SCOUTS.length; i++) {
      const board = left(st0);
      const kid = board[2]!, must = inRoom(st0, 0, kid), a = SCOUTS[i]!, b = SCOUTS[i + 1]!;
      let st = letter(letter(st0, a, must, 'must'), a, must, 'must', 'again');
      st = letter(st, b, kid, 'for');
      const out = draftVoices(st);
      const said = draftMsgs(out);
      expect(said.length).toBeLessThanOrEqual(2);
      expect(draftVoices(out)).toEqual(out);
      const m = said.find((x) => x.who === a);
      if (m === undefined) continue;
      expect(said[0]).toBe(m);
      expect(m.prospect!.id).toBe(must);
      expect(m.feeling).toBe('must');
      expect(m.off).toBe(true);
      expect(m.k).toBe(`draft|${st0.draft!.year}|${onClock(st0)!.overall}|${must}`);
      expect(m.text).toContain(nameOf(st0, must).split(' ').slice(1).join(' '));
      if (said[1] !== undefined) { expect(said[1].who).toBe(b); expect(said[1].prospect!.id).toBe(kid); }
      mustFirst++;
    }
    expect(mustFirst).toBeGreaterThan(20);
  });

  it('voices are likely, not certain: a must man speaks in 80% to 97% of cases, a for man of a talk-2 scout near the top of our board in 45% to 75%; one far down never', () => {
    let must = 0, mustSpoke = 0, kid = 0, kidSpoke = 0;
    for (const st0 of gmStates) {
      const board = left(st0), per = personasOf(st0.seed, st0.scouts!);
      for (const who of SCOUTS) {
        must++;
        if (draftMsgs(draftVoices(letter(st0, who, board[60]!, 'must'))).length > 0) mustSpoke++;
        expect(draftMsgs(draftVoices(letter(st0, who, board[40]!, 'for')))).toHaveLength(0);
        if (per.get(who)!.talk !== 2) continue;
        kid++;
        if (draftMsgs(draftVoices(letter(st0, who, board[TUNING.talk.draft.reach - 1]!, 'for'))).length > 0) kidSpoke++;
      }
    }
    expect(must).toBeGreaterThanOrEqual(80);
    expect(kid).toBeGreaterThanOrEqual(80);
    expect(mustSpoke / must, `${mustSpoke}/${must}`).toBeGreaterThanOrEqual(0.8);
    expect(mustSpoke / must, `${mustSpoke}/${must}`).toBeLessThanOrEqual(0.97);
    expect(kidSpoke / kid, `${kidSpoke}/${kid}`).toBeGreaterThanOrEqual(0.45);
    expect(kidSpoke / kid, `${kidSpoke}/${kid}`).toBeLessThanOrEqual(0.75);
  });

  it('warns only when the best man left on the public lists is one he called a bust', () => {
    const pub = publicRank(atGm, atGm.draft!.year).filter((id) => atGm.prospects!.find((p) => p.id === id)!.club === null);
    const top = draftMsgs(draftVoices(letter(atGm, 'scout3', pub[0]!, 'bust')));
    expect(top).toHaveLength(1);
    expect(top[0]!.who).toBe('scout3');
    expect(top[0]!.feeling).toBe('bust');
    expect(top[0]!.prospect!.id).toBe(pub[0]);
    expect(draftMsgs(draftVoices(letter(atGm, 'scout3', pub[1]!, 'bust')))).toHaveLength(0);
  });

  it('a man he spoke up for at an earlier pick, still there at the next: said as still there when he brings him up again (some of the time)', () => {
    const still = BITS.draft.still.map((raw) => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`));
    let again = 0, quiet = 0;
    for (const [n, st0] of gmStates.slice(0, 3).entries()) SCOUTS.forEach((who, i) => {
      const must = inRoom(st0, i + n);
      let st = draftVoices(letter(st0, who, must, 'must'));
      const first = draftMsgs(st)[0];
      if (first === undefined) return;
      expect(first.prospect!.id).toBe(must);
      st = draftSim(draftPick(st, left(st)[0]!), 'mine');
      expect(onClock(st)!.club).toBe('TOR');
      if (st.prospects!.find((p) => p.id === must)!.club !== null) return;
      const next = draftMsgs(st).filter((m) => m.id > first.id && m.who === who);
      if (next.length === 0) { quiet++; return; }
      again++;
      expect(next).toHaveLength(1);
      expect(next[0]!.prospect!.id).toBe(must);
      expect(still.some((r) => r.test(next[0]!.text)), next[0]!.text).toBe(true);
    });
    expect(again).toBeGreaterThan(0);
    expect(quiet).toBeGreaterThan(0);
  });

  it('{when} is the month of the letter that holds his feeling now; a letter of the summer gives no month', () => {
    let named = 0;
    for (const st0 of gmStates.filter((x) => onClock(x)!.round <= 2)) for (const who of SCOUTS) {
      const best = bestLeft(st0)[0]!, kid = left(st0)[1]!;
      // Liked him in November, called him a bust in February: the warning speaks of February.
      for (const m of draftMsgs(draftVoices(dated(dated(st0, who, best, 'for', '2026-11-01'), who, best, 'bust', '2027-02-01')))) {
        expect(m.text).not.toContain('November');
        if (MONTHS.test(m.text)) { expect(m.text).toContain('February'); named++; }
      }
      // Doubted him in November, for him in February.
      for (const m of draftMsgs(draftVoices(dated(dated(st0, who, kid, 'against', '2026-11-01'), who, kid, 'for', '2027-02-01')))) {
        expect(m.text).not.toContain('November');
        if (MONTHS.test(m.text)) { expect(m.text).toContain('February'); named++; }
      }
      // Letters of the summer (`off`): no month at all.
      for (const m of draftMsgs(draftVoices(letter(letter(st0, who, best, 'bust'), who, kid, 'for')))) expect(MONTHS.test(m.text), m.text).toBe(false);
    }
    expect(named).toBeGreaterThan(0);
  });

  it('the warning: once a draft a man, only in the first two rounds (T.15)', () => {
    const best = bestLeft(atGm)[0]!;
    const st1 = draftVoices(letter(letter(atGm, 'scout3', best, 'bust'), 'scout4', best, 'bust'));
    expect(draftMsgs(st1).filter((m) => m.feeling === 'bust')).toHaveLength(1);
    // The GM's next pick in the first two rounds, the same man still the best left: nobody warns of him again.
    const d = st1.draft!, next = d.picks.findIndex((p, i) => i > d.at && p.club === 'TOR');
    expect(d.picks[next]!.round).toBeLessThanOrEqual(2);
    const st2 = { ...st1, draft: { ...d, at: next } };
    expect(draftVoices(st2)).toBe(st2);
    // From the third round on, no warning.
    const late = gmStates.filter((x) => onClock(x)!.round >= 3);
    expect(late.length).toBeGreaterThan(0);
    for (const st0 of late) expect(draftMsgs(draftVoices(letter(st0, 'scout3', bestLeft(st0)[0]!, 'bust')))).toHaveLength(0);
  });

  it('a pick traded counts for the team that holds it now', () => {
    const p0 = { ...plain.get(5)!, talk: emptyTalk() }, d = p0.draft!;
    expect(d.picks[d.at]!.club).not.toBe('TOR');
    const ours = { ...p0, draft: { ...d, picks: d.picks.map((p, i) => (i === d.at ? { ...p, club: 'TOR', from: p.club } : p)) } };
    expect(draftMsgs(draftVoices(letter(ours, 'scout3', bestLeft(ours)[0]!, 'bust')))).toHaveLength(1);
    const g = atGm.draft!;
    const theirs = letter({ ...atGm, draft: { ...g, picks: g.picks.map((p, i) => (i === g.at ? { ...p, club: 'VAN', from: 'TOR' } : p)) } }, 'scout3', bestLeft(atGm)[0]!, 'bust');
    expect(draftVoices(theirs)).toBe(theirs);
  });

  it('with the staff making the GM\'s picks (auto) nobody speaks (T.14)', () => {
    const st = letter(letter(atGm, 'scout3', bestLeft(atGm)[0]!, 'bust'), 'scout1', left(atGm)[0]!, 'must');
    const auto = setDraftAuto(st, true);
    expect(draftVoices(auto)).toBe(auto);
  });

  it('nobody speaks when the GM is not on the clock', () => {
    const st = letter({ ...plain.get(5)!, talk: emptyTalk() }, 'scout1', left(atGm)[60]!, 'must');
    expect(onClock(st)!.club).not.toBe('TOR');
    expect(draftVoices(st)).toBe(st);
  });
});

describe('after a pick', () => {
  it('the GM takes his must man: his standing is up and a call is kept with the pick', () => {
    const must = left(atGm)[60]!, pk = onClock(atGm)!;
    const out = draftPick(letter(letter(atGm, 'scout1', must, 'must'), 'scout1', must, 'must', 'again'), must);
    expect(standingWith(out, 'scout1')).toBeGreaterThan(0);
    expect(memos(out, 'scout1')).toEqual(['tookHis']);
    const call = out.talk!.calls.find((c) => c.scout === 'scout1')!;
    expect(call).toMatchObject({ prospect: must, name: nameOf(atGm, must), feeling: 'must', pick: { year: atGm.draft!.year, round: pk.round, overall: pk.overall, team: 'TOR' } });
  });

  it('the GM passes on his must man: his standing is down; the man he took gets no call', () => {
    const board = left(atGm);
    const must = board[60]!, other = board[0]!;
    const out = draftPick(letter(atGm, 'scout1', must, 'must'), other);
    expect(standingWith(out, 'scout1')).toBeLessThan(0);
    expect(memos(out, 'scout1')).toEqual(['passedHis']);
    expect(out.talk!.calls).toHaveLength(0);
    for (const m of afterMsgs(out)) { expect(m.who).toBe('scout1'); expect(m.prospect!.id).toBe(must); }
  });

  it('passing on his must man twice: one passedHis, the first time (T.11)', () => {
    const must = left(atGm)[200]!;
    let st = draftPick(letter(atGm, 'scout1', must, 'must'), left(atGm)[0]!);
    st = draftSim(st, 'mine');
    expect(st.prospects!.find((p) => p.id === must)!.club).toBeNull();
    st = draftPick(st, left(st)[0]!);
    expect(memos(st, 'scout1')).toEqual(['passedHis']);
    expect(st.talk!.memory.scout1![0]!.about).toBe(must);
  });

  it('the staff\'s pick for the GM (auto): calls kept, no memo, no message (T.14)', () => {
    const { talk: _t, ...bare } = atGm;
    const staffTakes = draftSim(setDraftAuto(bare as LeagueState, true), 'next').draft!.picks[atGm.draft!.at]!.prospect!;
    const must = left(atGm)[200]!;
    let st = letter(letter(atGm, 'scout1', must, 'must'), 'scout2', staffTakes, 'for');
    st = letter(st, 'scout4', staffTakes, 'bust');
    const out = draftSim(setDraftAuto(st, true), 'next');
    expect(out.talk!.memory).toEqual({});
    expect(afterMsgs(out)).toHaveLength(0);
    expect(out.talk!.calls.map((c) => c.scout).sort()).toEqual(['scout2', 'scout4']);
  });

  it('the GM takes a man he called a bust: tookHisBust, no message', () => {
    const bust = left(atGm)[0]!;
    const out = draftPick(letter(atGm, 'scout4', bust, 'bust'), bust);
    expect(memos(out, 'scout4')).toEqual(['tookHisBust']);
    expect(afterMsgs(out)).toHaveLength(0);
    expect(standingWith(out, 'scout4')).toBeLessThan(0);
    expect(out.talk!.calls.find((c) => c.scout === 'scout4')!.feeling).toBe('bust');
  });

  it('a computer team\'s pick of a man he wrote about makes a call and no memo', () => {
    const start = { ...plain.get(5)!, talk: emptyTalk() };
    const pk = onClock(start)!;
    const taken = draftSim(plain.get(5)!, 'next').draft!.picks[pk.overall - 1]!.prospect!;
    const out = draftSim(letter(start, 'scout2', taken, 'for'), 'next');
    expect(out.talk!.calls).toEqual([expect.objectContaining({ scout: 'scout2', prospect: taken, feeling: 'for', pick: { year: start.draft!.year, round: 1, overall: pk.overall, team: pk.club } })]);
    expect(out.talk!.memory).toEqual({});
    expect(afterMsgs(out)).toHaveLength(0);
  });

  it('afterPick is the state itself for an empty pick or a league without talk', () => {
    const pk = { ...onClock(atGm)!, prospect: null };
    expect(afterPick(atGm, pk)).toBe(atGm);
    const p0 = plain.get(5)!;
    expect(afterPick(p0, { ...onClock(p0)!, prospect: left(p0)[0]! })).toBe(p0);
    expect(draftVoices(p0)).toBe(p0);
  });
});

describe('a whole draft', () => {
  it('on two seeds: nothing throws, the picks are those of the league without talk, no voice names a man already picked, and calls cover every pick of a man written about', () => {
    for (const seed of SEEDS) {
      const st = withTalk.get(seed)!, p0 = plain.get(seed)!;
      const end = draftSim(st, 'end');
      const endPlain = draftSim(p0, 'end');
      expect(end.draft!.picks).toEqual(endPlain.draft!.picks);
      const { talk: _t, ...rest } = st;
      expect(draftSim(rest as LeagueState, 'end').draft!.picks).toEqual(endPlain.draft!.picks);
      expect(endPlain.talk).toBeUndefined();
      // 'end' with the staff making the GM's picks too: no memo of the GM's picks.
      expect(Object.values(end.talk!.memory).flat().filter((m) => ['tookHis', 'passedHis', 'tookHisBust'].includes(m.what))).toEqual([]);
      // Every pick of a man a scout wrote about (with a feeling) is one of his calls.
      const wrote = new Set(st.talk!.messages.filter((m) => m.feeling !== undefined && ['trip', 'again', 'reply'].includes(m.kind)).map((m) => `${m.who}|${m.prospect!.id}`));
      const picked = new Set(end.draft!.picks.map((p) => p.prospect));
      const want = [...wrote].filter((k) => picked.has(k.split('|')[1]!)).sort();
      expect(end.talk!.calls.map((c) => `${c.scout}|${c.prospect}`).sort()).toEqual(want);
      // Under auto, the same calls, each once (afterPick runs once a pick).
      expect(draftSim(setDraftAuto(st, true), 'end').talk!.calls.map((c) => `${c.scout}|${c.prospect}`).sort()).toEqual(want);
      // The last pick of the draft: one call for each scout who wrote about the man, once.
      const lastMan = endPlain.draft!.picks[endPlain.draft!.picks.length - 1]!.prospect!;
      const lastEnd = draftSim(letter(letter(st, 'scout1', lastMan, 'for'), 'scout2', lastMan, 'bust'), 'end');
      expect(lastEnd.draft!.done || lastEnd.draft!.at === lastEnd.draft!.picks.length).toBe(true);
      expect(lastEnd.talk!.calls.filter((c) => c.prospect === lastMan).map((c) => c.scout).sort()).toEqual(['scout1', 'scout2']);
      // By hand: the GM's picks, each voice checked against the board it was said on.
      let s = st, voices = 0;
      for (let guard = 0; guard < 20; guard++) {
        const before = s.talk!.messages.length;
        s = draftSim(s, 'mine');
        for (const m of s.talk!.messages.slice(before)) if (m.kind === 'draft') {
          voices++;
          expect(s.prospects!.find((p) => p.id === m.prospect!.id)!.club, m.text).toBeNull();
        }
        if (s.draft!.done || s.draft!.at >= s.draft!.picks.length) break;
        const taken = new Set(s.draft!.picks.map((p) => p.prospect));
        s = draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!);
      }
      expect(voices, `${seed}`).toBeGreaterThan(0);
      // The table hears each other: no bank line is said twice in one draft (the banks are not used up in these drafts).
      const lines = [...Object.values(BITS.draft), ...Object.values(BITS.after)].flat().map((raw) => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`));
      const used = s.talk!.messages.filter((m) => m.kind === 'draft' || m.kind === 'after').map((m) => lines.findIndex((r) => r.test(m.text)));
      expect(used.every((i) => i >= 0)).toBe(true);
      expect(new Set(used).size, `${seed}`).toBe(used.length);
      // A scout's word after the pick does not repeat a word family of his voice on the clock just before (names aside).
      const mine = s.talk!.messages;
      for (const m of afterMsgs(s)) {
        const prev = mine.filter((x) => x.id < m.id && x.who === m.who).pop();
        if (prev === undefined || prev.kind !== 'draft') continue;
        const bare = (t: string): string => [prev.prospect!.name, m.prospect!.name].flatMap((n) => n.split(' ')).reduce((x, w) => x.split(w).join(''), t);
        expect(sharesFamily(bare(prev.text), bare(m.text)), `${prev.text} / ${m.text}`).toBe(false);
      }
      // After the GM's pick: "took" names the man he took at that pick; a pass names a man still there when he picked.
      for (const m of afterMsgs(s)) {
        const at = Number(m.k!.split('|')[2]);
        const went = s.prospects!.find((p) => p.id === m.prospect!.id)!.picked;
        if (m.feeling === 'must' && went?.[1] !== at) expect(went === null || went[1] > at, m.text).toBe(true);
        else expect(went?.[1], m.text).toBe(at);
      }
    }
  }, 120000);
});

describe('his calls', () => {
  it('no mark before three seasons; good or bad for a planted old call by the games he has played', () => {
    const st0 = draftPick(letter(atGm, 'scout1', left(atGm)[0]!, 'must'), left(atGm)[0]!);
    const fresh = callsOf(st0, 'scout1');
    expect(fresh).toHaveLength(1);
    expect(fresh[0]!.mark).toBeNull();
    expect(fresh[0]!.now).toEqual({ team: 'TOR', gp: 0, pts: 0, overall: null });
    const man = st0.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position !== 'G')!;
    const year = st0.draft!.year - 4;
    const old = (feeling: Call['feeling']): Call => ({ scout: 'scout2', prospect: man.id, name: man.name, feeling, date: `${year}-02-01`, pick: { year, round: 1, overall: 9, team: 'VAN' } });
    const careers = { ...st0.careers, [man.id]: { r: [[year + 1, 'VAN', 80, 10, 15, 0, 0, 0, 0], [year + 2, 'VAN', 70, 5, 5, 0, 0, 0, 0]] as never, p: [] } };
    for (const [feeling, mark] of [['must', 'good'], ['for', 'good'], ['bust', 'bad'], ['against', 'bad'], ['fine', null]] as const) {
      const st = { ...st0, careers, talk: { ...st0.talk!, calls: [old(feeling)] } };
      const got = callsOf(st, 'scout2');
      expect(got[0]!.mark, feeling).toBe(mark);
      expect(got[0]!.now).toEqual({ team: 'VAN', gp: 150, pts: 35, overall: man.overall });
    }
    const few = { ...st0.careers, [man.id]: { r: [[year + 1, 'VAN', 10, 1, 1, 0, 0, 0, 0]] as never, p: [] } };
    expect(callsOf({ ...st0, careers: few, talk: { ...st0.talk!, calls: [old('bust')] } }, 'scout2')[0]!.mark).toBe('good');
    expect(callsOf({ ...st0, careers: few, talk: { ...st0.talk!, calls: [old('must')] } }, 'scout2')[0]!.mark).toBe('bad');
    // Two seasons on: no mark yet.
    const near = { ...old('must'), pick: { ...old('must').pick, year: st0.draft!.year - 2 } };
    expect(callsOf({ ...st0, careers, talk: { ...st0.talk!, calls: [near] } }, 'scout2')[0]!.mark).toBeNull();
    // A goalie: his wins to date beside his games (T.13); a skater has none.
    const g = st0.clubs.find((c) => c.id === 'VAN')!.players.find((p) => p.position === 'G')!;
    const gCall: Call = { ...old('must'), prospect: g.id, name: g.name };
    const gCareers = { ...st0.careers, [g.id]: { r: [[year + 1, 'VAN', 60, 30, 20, 5, 1500, 150, 3, 0], [year + 2, 'VAN', 70, 35, 25, 5, 1800, 170, 4, 0]] as never, p: [] } };
    expect(callsOf({ ...st0, careers: gCareers, talk: { ...st0.talk!, calls: [gCall] } }, 'scout2')[0]!.now).toEqual({ team: 'VAN', gp: 130, pts: 0, w: 65, overall: g.overall });
    expect(callsOf({ ...st0, careers, talk: { ...st0.talk!, calls: [old('must')] } }, 'scout2')[0]!.now!.w).toBeUndefined();
    // The season just closed is counted once, before and after the summer opens.
    const sk = done5.clubs.find((c) => c.id === 'TOR')!.players.find((p) => p.position !== 'G' && (done5.stats.regular.skaters[p.id]?.gp ?? 0) > 0 && p.age < 30)!;
    const skCall: Call = { ...old('must'), prospect: sk.id, name: sk.name };
    const before = callsOf({ ...done5, talk: { ...done5.talk!, calls: [skCall] } }, 'scout2')[0]!.now!;
    const after = callsOf({ ...withTalk.get(5)!, talk: { ...withTalk.get(5)!.talk!, calls: [skCall] } }, 'scout2')[0]!.now!;
    expect(before.gp).toBeGreaterThan(0);
    expect(after.gp).toBe(before.gp);
    expect(after.pts).toBe(before.pts);
    // A man who left the league: no `now`.
    const gone = { ...old('must'), prospect: 'nobody' };
    expect(callsOf({ ...st0, talk: { ...st0.talk!, calls: [gone] } }, 'scout2')[0]!.now).toBeNull();
  });
});

describe('a pick too early for his man (Task 15)', () => {
  const D = BITS.draft;
  /** The brief's numbers: room(o) = floor(2 + 0.25 o), twice that for a gem. */
  const roomAt = (o: number): number => Math.floor(2 + 0.25 * o);
  const GEM = 2;
  const reOf = (raw: string): RegExp => new RegExp(`^${splitPrefix(raw).text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`, 'i');
  const fromBank = (list: readonly string[] | undefined, text: string): boolean => (list ?? []).some((raw) => reOf(raw).test(text));
  const takeHim = (): string[] => [...D.must, ...D.must1, ...D.kid, ...D.still];
  const early = (): string[] => [...(D.earlyNext ?? []), ...(D.earlyDown ?? [])];
  const isGem = (st: LeagueState, id: string): boolean => {
    const p = st.prospects!.find((q) => q.id === id)!, v = staffView(st, p);
    return v.scouted && v.gem !== null && !isRealProspect(p);
  };
  /** How many men still on the board the public list has above him. */
  const aheadOf = (st: LeagueState, id: string): number => bestLeft(st).indexOf(id);
  /** The scout's `talk:says` draw at the pick on the clock (the draw a first voice is made with). */
  const saysDraw = (st: LeagueState, who: string): number => streamOf(st.seed, `${st.draft!.year}:${onClock(st)!.overall}:${who}`, 'talk:says')();
  const rigs = new Map<string, LeagueState>();
  /**
   * Seed 5 (no letters, an empty talk) played to the GM's pick `at`, the GM's team holding exactly the picks `at` and `later` (every other pick of his is given to Vancouver).
   */
  const rig = (at: number, later: number[] = []): LeagueState => {
    const key = `${at}|${later.join(',')}`;
    const got = rigs.get(key);
    if (got !== undefined) return got;
    const p0 = plain.get(5)!, d = p0.draft!, mine = new Set([at, ...later]);
    const picks = d.picks.map((p) => (mine.has(p.overall) ? { ...p, club: 'TOR', ...(p.club === 'TOR' ? {} : { from: p.from ?? p.club }) } : p.club === 'TOR' ? { ...p, club: 'VAN', from: p.from ?? 'TOR' } : p));
    const s = draftSim({ ...p0, draft: { ...d, picks } }, 'mine');
    expect(onClock(s)!.overall).toBe(at);
    const out = { ...s, talk: emptyTalk() };
    rigs.set(key, out);
    return out;
  };
  /** The same board with the clock moved to pick `o` (nobody taken in between), the GM's team holding `o` and `later` from there on. */
  const clockAt = (st: LeagueState, o: number, later: number[] = []): LeagueState => {
    const d = st.draft!, mine = new Set([o, ...later]);
    const picks = d.picks.map((p) => (p.overall < o ? p : mine.has(p.overall) ? { ...p, club: 'TOR' } : p.club === 'TOR' ? { ...p, club: 'VAN' } : p));
    return { ...st, draft: { ...d, at: o - 1, picks } };
  };
  /** The first man still on the board with at least `n` men ahead of him on the public list and no gem mark. */
  const plainManFrom = (st: LeagueState, n: number): string => bestLeft(st).find((id, j) => j >= n && !isGem(st, id))!;
  const twice = (st: LeagueState, who: string, id: string): LeagueState => letter(letter(st, who, id, 'must'), who, id, 'must', 'again');

  it('has the tuning of the brief', () => {
    expect(TUNING.talk.draft.early).toEqual({ base: 2, share: 0.25, gem: 2 });
  });

  it('1. pick 4, a must man with ten men ahead on the public list (no gem): no take-him line; an early line when his draw is under says.must', () => {
    const st0 = rig(4);
    const man = plainManFrom(st0, 10);
    expect(aheadOf(st0, man)).toBeGreaterThan(roomAt(4));
    let spoke = 0, quiet = 0;
    for (const who of SCOUTS) {
      const said = draftMsgs(draftVoices(twice(st0, who, man)));
      for (const m of said) expect(fromBank(takeHim(), m.text), m.text).toBe(false);
      if (saysDraw(st0, who) < TUNING.talk.draft.says.must) {
        expect(said).toHaveLength(1);
        expect(said[0]!.prospect!.id).toBe(man);
        expect(said[0]!.feeling).toBe('must');
        expect(said[0]!.early).toBeDefined();
        expect(fromBank(early(), said[0]!.text), said[0]!.text).toBe(true);
        spoke++;
      } else { expect(said).toHaveLength(0); quiet++; }
    }
    expect(spoke).toBeGreaterThan(0);
  });

  it('2. the same man at a pick where he is in range: a normal must line, no early mark; a man right at the edge of the room at pick 4 too', () => {
    const st0 = rig(4, [40]);
    const man = plainManFrom(st0, 10), edge = bestLeft(st0)[roomAt(4)]!;
    const at40 = clockAt(st0, 40);
    expect(aheadOf(at40, man)).toBeLessThanOrEqual(roomAt(40));
    let normal = 0;
    for (const who of SCOUTS) {
      // At pick 4 he is early (when he speaks at all).
      for (const m of draftMsgs(draftVoices(twice(st0, who, man)))) expect(m.early, m.text).toBeDefined();
      for (const [st, id] of [[at40, man], [st0, edge]] as const) {
        const said = draftMsgs(draftVoices(twice(st, who, id)));
        if (saysDraw(st, who) >= TUNING.talk.draft.says.must) { expect(said).toHaveLength(0); continue; }
        expect(said).toHaveLength(1);
        expect(said[0]!.early).toBeUndefined();
        expect(fromBank(D.must, said[0]!.text), said[0]!.text).toBe(true);
        normal++;
      }
    }
    expect(normal).toBeGreaterThan(0);
  });

  it('3. a later pick of the GM\'s where he would be in range: wait for it (`next`); none: move down (`down`)', () => {
    const cases: [LeagueState, 'next' | 'down'][] = [[rig(4, [40]), 'next'], [rig(4, [20, 40]), 'next'], [rig(4), 'down'], [rig(4, [20]), 'down']];
    const seen = { next: 0, down: 0 };
    for (const [st0, want] of cases) {
      const man = plainManFrom(st0, 10);
      expect(aheadOf(st0, man)).toBeGreaterThan(roomAt(20));
      expect(aheadOf(st0, man)).toBeLessThanOrEqual(roomAt(40));
      for (const who of SCOUTS) {
        const said = draftMsgs(draftVoices(twice(st0, who, man)));
        if (said.length === 0) continue;
        expect(said[0]!.early).toBe(want);
        expect(fromBank(want === 'next' ? D.earlyNext : D.earlyDown, said[0]!.text), said[0]!.text).toBe(true);
        seen[want]++;
      }
    }
    expect(seen.next).toBeGreaterThan(0);
    expect(seen.down).toBeGreaterThan(0);
  });

  it('4. a gem the staff marks: a normal must line within twice the room, early beyond it', () => {
    const st0 = rig(4);
    const gems = bestLeft(st0).map((id, j) => ({ id, j })).filter(({ id, j }) => j >= 6 && isGem(st0, id)).slice(0, 4);
    expect(gems.length).toBeGreaterThan(0);
    let inside = 0, beyond = 0;
    for (const { id, j } of gems) {
      // A pick where he is past the room but within twice it, and one where he is past twice the room.
      const oIn = Array.from({ length: 200 }, (_, i) => i + 1).find((o) => j > roomAt(o) && j <= GEM * roomAt(o))!;
      const oOut = Array.from({ length: 200 }, (_, i) => 200 - i).find((o) => j > GEM * roomAt(o))!;
      expect(oIn).toBeDefined(); expect(oOut).toBeDefined();
      for (const [o, ok] of [[oIn, true], [oOut, false]] as const) {
        const st = clockAt(st0, o);
        for (const who of SCOUTS) {
          const said = draftMsgs(draftVoices(twice(st, who, id)));
          if (said.length === 0) continue;
          if (ok) { expect(said[0]!.early).toBeUndefined(); expect(fromBank(D.must, said[0]!.text), said[0]!.text).toBe(true); inside++; }
          else { expect(said[0]!.early).toBeDefined(); expect(fromBank(early(), said[0]!.text), said[0]!.text).toBe(true); beyond++; }
        }
      }
    }
    expect(inside).toBeGreaterThan(0);
    expect(beyond).toBeGreaterThan(0);
  });

  it('5. a man he is only for, out of range: nothing is said for him, even inside reach on our board', () => {
    let tried = 0;
    for (const st0 of [rig(4), rig(4, [40])]) {
      const ours = left(st0);
      const kids = bestLeft(st0).filter((id, j) => j > roomAt(4) && ours.indexOf(id) < TUNING.talk.draft.reach).slice(0, 3);
      expect(kids.length).toBeGreaterThan(0);
      for (const kid of kids) for (const who of SCOUTS) {
        expect(draftMsgs(draftVoices(letter(st0, who, kid, 'for'))), kid).toHaveLength(0);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('6. once a draft: after his early line he says nothing about the man while he is still out of range; in range he speaks as today', () => {
    const st0 = rig(4, [6, 40]);
    const man = plainManFrom(st0, 10);
    let checked = 0, inRange = 0;
    for (const who of SCOUTS) {
      const at4 = draftVoices(twice(st0, who, man));
      const first = draftMsgs(at4)[0];
      if (first === undefined) continue;
      expect(first.early).toBeDefined();
      // The GM takes the best man left on the public lists; the rivals pick to his pick 6.
      const at6 = draftSim(draftPick(at4, bestLeft(at4)[0]!), 'mine');
      expect(onClock(at6)!.overall).toBe(6);
      expect(at6.prospects!.find((p) => p.id === man)!.club).toBeNull();
      expect(aheadOf(at6, man)).toBeGreaterThan(roomAt(6));
      expect(draftMsgs(at6).filter((m) => m.id > first.id && m.who === who && m.prospect?.id === man), who).toHaveLength(0);
      checked++;
      // The clock on to pick 40 with the board as it stands: he is in range, and speaks as for a man he has not yet put forward.
      const at40 = clockAt(at6, 40);
      expect(aheadOf(at40, man)).toBeLessThanOrEqual(roomAt(40));
      const said = draftMsgs(draftVoices(at40)).filter((m) => m.id > first.id && m.who === who);
      if (saysDraw(at40, who) < TUNING.talk.draft.says.must) {
        expect(said).toHaveLength(1);
        expect(said[0]!.early).toBeUndefined();
        expect(fromBank([...D.must, ...D.must1], said[0]!.text), said[0]!.text).toBe(true);
        inRange++;
      } else expect(said).toHaveLength(0);
    }
    expect(checked).toBeGreaterThan(0);
    expect(inRange).toBeGreaterThan(0);
  });

  it('7. an in-range voice of another scout is the first voice; the early line can be the second', () => {
    const base = rig(4);
    const man = plainManFrom(base, 10);
    let firstIn = 0, earlySecond = 0;
    for (let o = 4; o <= 20; o++) {
      const st0 = clockAt(base, o), ours = left(st0);
      if (aheadOf(st0, man) <= roomAt(o)) continue;
      const kid = bestLeft(st0).find((id, j) => j <= roomAt(o) && ours.indexOf(id) < TUNING.talk.draft.reach)!;
      for (const a of SCOUTS) for (const b of SCOUTS) {
        if (a === b) continue;
        const said = draftMsgs(draftVoices(letter(twice(st0, a, man), b, kid, 'for')));
        const mineA = said.find((m) => m.who === a), mineB = said.find((m) => m.who === b);
        if (mineB === undefined) continue;
        expect(said[0], `${o} ${a} ${b}`).toBe(mineB);
        firstIn++;
        if (mineA !== undefined) { expect(said[1]).toBe(mineA); expect(mineA.early).toBeDefined(); earlySecond++; }
      }
    }
    expect(firstIn).toBeGreaterThan(0);
    expect(earlySecond).toBeGreaterThan(0);
  });

  it('8. a league saved before this (no early mark anywhere) loads and drafts', () => {
    const st = withTalk.get(9)!;
    expect(st.talk!.messages.some((m) => 'early' in m)).toBe(false);
    let s = loadFromJson(saveToJson(st));
    s = draftSim(s, 'mine');
    const taken = new Set(s.draft!.picks.map((p) => p.prospect));
    s = draftSim(draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!), 'mine');
    const end = draftSim(s, 'end');
    expect(end.draft!.done || end.draft!.at >= end.draft!.picks.length).toBe(true);
  });

  it('9. over the real start, the GM picking: every draft line that is not early and not a warning is about a man in range (or a gem within twice it)', () => {
    let lines = 0, earlies = 0;
    for (const seed of SEEDS) {
      let s = withTalk.get(seed)!;
      for (let guard = 0; guard < 20; guard++) {
        const before = s.talk!.messages.length;
        s = draftSim(s, 'mine');
        if (s.draft!.done || s.draft!.at >= s.draft!.picks.length) break;
        const o = onClock(s)!.overall;
        for (const m of s.talk!.messages.slice(before)) {
          if (m.kind !== 'draft') continue;
          if (m.early !== undefined) { earlies++; expect(fromBank(early(), m.text), m.text).toBe(true); continue; }
          if (m.feeling === 'bust') continue;
          lines++;
          const ahead = aheadOf(s, m.prospect!.id);
          expect(ahead <= roomAt(o) || (isGem(s, m.prospect!.id) && ahead <= GEM * roomAt(o)), `${seed} pick ${o}: ${m.text} (${ahead} ahead)`).toBe(true);
        }
        const taken = new Set(s.draft!.picks.map((p) => p.prospect));
        s = draftPick(s, publicRank(s, s.draft!.year).find((id) => !taken.has(id))!);
      }
    }
    console.log(`draft lines in range: ${lines}, early lines: ${earlies}`);
    expect(lines).toBeGreaterThan(0);
  }, 120000);

  it('10. a gem he is only for: put forward between the room and twice it; a man he is for at such a spot who is no gem is not', () => {
    const st0 = rig(4);
    let spoke = 0, gemsTried = 0, plainTried = 0;
    for (let o = 8; o <= 60 && (gemsTried < 4 || plainTried < 4); o += 4) {
      const st = clockAt(st0, o), ours = left(st), pub = bestLeft(st);
      const between = pub.filter((id, j) => j > roomAt(o) && j <= GEM * roomAt(o) && ours.indexOf(id) < TUNING.talk.draft.reach);
      const gem = between.find((id) => isGem(st, id)), plainMan = between.find((id) => !isGem(st, id));
      if (gem !== undefined) {
        gemsTried++;
        for (const who of SCOUTS) {
          const said = draftMsgs(draftVoices(letter(st, who, gem, 'for')));
          if (said.length === 0) continue;
          expect(said[0]!.prospect!.id).toBe(gem);
          expect(said[0]!.early).toBeUndefined();
          expect(fromBank(D.kid, said[0]!.text), said[0]!.text).toBe(true);
          spoke++;
        }
      }
      if (plainMan !== undefined) {
        plainTried++;
        for (const who of SCOUTS) expect(draftMsgs(draftVoices(letter(st, who, plainMan, 'for'))), `${o} ${plainMan}`).toHaveLength(0);
      }
    }
    expect(gemsTried).toBeGreaterThan(0);
    expect(plainTried).toBeGreaterThan(0);
    expect(spoke).toBeGreaterThan(0);
  });

  it('11. words that name our next pick ("when we go again", "our next one") only when that very pick has him in range; when only a later pick does, a line that says later', () => {
    const NEXT = /\b(next one|go again|pick again|up again|come back around)\b/i;
    // The bank has such lines, and every tone keeps at least three that do not name the next pick.
    expect(D.earlyNext.some((raw) => NEXT.test(splitPrefix(raw).text))).toBe(true);
    for (const tone of ['sure', 'hedge', 'even']) expect(D.earlyNext.filter((raw) => splitPrefix(raw).tokens.every((x) => x === tone) && !NEXT.test(splitPrefix(raw).text)).length, tone).toBeGreaterThanOrEqual(3);
    let laterOnly = 0, nextWords = 0;
    for (const [st0, nextIn] of [[rig(4, [20, 40]), false], [rig(4, [40]), true]] as const) {
      const men = bestLeft(st0).filter((id, j) => j > roomAt(20) && j <= roomAt(40) && !isGem(st0, id));
      expect(men.length).toBeGreaterThan(2);
      for (const man of men) for (const who of SCOUTS) {
        const said = draftMsgs(draftVoices(twice(st0, who, man)));
        if (said.length === 0) continue;
        expect(said[0]!.early).toBe('next');
        expect(fromBank(D.earlyNext, said[0]!.text), said[0]!.text).toBe(true);
        if (nextIn) { if (NEXT.test(said[0]!.text)) nextWords++; } else { expect(NEXT.test(said[0]!.text), said[0]!.text).toBe(false); laterOnly++; }
      }
    }
    expect(laterOnly).toBeGreaterThan(10);
    expect(nextWords).toBeGreaterThan(0);
  });

  it('after his early line the GM passing on the man at that pick is no pass on his man: no passedHis, no word that he would have taken him', () => {
    const st0 = rig(4);
    const man = plainManFrom(st0, 10);
    let checked = 0;
    for (const who of SCOUTS) {
      const at4 = draftVoices(twice(st0, who, man));
      if (draftMsgs(at4)[0]?.early === undefined) continue;
      const out = draftPick(at4, bestLeft(at4).find((id) => id !== man)!);
      expect((out.talk!.memory[who] ?? []).filter((m) => m.what === 'passedHis' && m.about === man)).toHaveLength(0);
      expect(afterMsgs(out).filter((m) => m.who === who && m.prospect?.id === man)).toHaveLength(0);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('the banks', () => {
  const D = BITS.draft, A = BITS.after;
  const all = [...Object.values(D), ...Object.values(A)].flat();
  const textOf = (raw: string): string => splitPrefix(raw).text;
  it('has eight kid and must lines, six must1, warn and still, six took and passed', () => {
    expect(D.kid).toHaveLength(8); expect(D.must).toHaveLength(8); expect(D.must1).toHaveLength(6); expect(D.warn).toHaveLength(6); expect(D.still).toHaveLength(6);
    expect(A.took.length).toBeGreaterThanOrEqual(6); expect(A.passed.length).toBeGreaterThanOrEqual(6);
  });
  it('each line is talk: three words or more, known slots, tone prefixes only, no club, no never or always, no promise, neighbouring sentences of no shared word family', () => {
    for (const raw of all) {
      const { tokens, text } = splitPrefix(raw);
      for (const t of tokens) expect(['hedge', 'sure'], raw).toContain(t);
      expect(text.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length, raw).toBeGreaterThanOrEqual(3);
      for (const m of text.matchAll(/\{(\w+)\}/g)) expect(['last', 'when'], raw).toContain(m[1]);
      expect(/\bclubs?\b/i.test(text), raw).toBe(false);
      expect(/\b(never|always)\b/i.test(text), raw).toBe(false);
      expect(/won't be sorry|you'll see|he'll be|he will be|will be a\b/i.test(text), raw).toBe(false);
      const sentences = text.split(/(?<=[.?!])\s+/);
      for (let i = 1; i < sentences.length; i++) expect(sharesFamily(sentences[i - 1]!, sentences[i]!), raw).toBe(false);
    }
    expect(new Set(all.map(textOf)).size).toBe(all.length);
  });
  it('a draft line says it in a sentence: none ends on a bare name', () => {
    for (const raw of Object.values(D).flat()) expect(/\. \{last\}\.$/.test(textOf(raw)), raw).toBe(false);
  });
  it('a warning says where the lists have him and forecasts nothing (T.15)', () => {
    for (const raw of D.warn) expect(/\b(top|everybody|everyone|going to|gonna|will|wants)\b/i.test(textOf(raw)), raw).toBe(false);
  });
  it('a word after the pick does not thank the GM for listening', () => {
    for (const raw of Object.values(A).flat()) expect(/\bthank/i.test(textOf(raw)), raw).toBe(false);
  });
  it('a must line, a kid line and a warn line name the man', () => {
    for (const raw of [...D.must, ...D.must1, ...D.kid, ...D.warn, ...D.still]) expect(textOf(raw), raw).toContain('{last}');
  });
  it('the early banks: at least 12 lines each, each naming the man, no number, rank or round; every tone and attitude has at least 3 in each', () => {
    for (const bank of [D.earlyNext, D.earlyDown]) {
      expect(bank.length).toBeGreaterThanOrEqual(12);
      for (const raw of bank) {
        const t = textOf(raw);
        expect(t, raw).toContain('{last}');
        expect(/\d|\b(two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|round|rounds|rank|ranked|number|overall)\b/i.test(t), raw).toBe(false);
      }
      for (const tone of ['sure', 'hedge', 'even']) for (const attitude of ['hard', 'soft', 'none']) {
        const can = bank.filter((raw) => splitPrefix(raw).tokens.every((x) => x === tone || x === attitude));
        expect(can.length, `${tone} ${attitude}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
