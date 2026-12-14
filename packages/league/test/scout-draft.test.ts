/** The draft: a scout speaks up when the GM is on the clock, remembers what the GM did with his man, and every pick of a man a scout wrote about is kept as his call (`scout-draft.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { draftPick, draftSim, newLeague, onClock, openSummer, publicRank, simUntil, standingWith, TUNING, type Call, type LeagueState, type Message, type ProspectsFile } from '../src/index';
import { afterPick, callsOf, draftVoices } from '../src/scout-draft';
import { BITS } from '../src/scout-bits';
import { splitPrefix } from '../src/scout-tags';
import { personasOf, sharesFamily } from '../src/scout-note';
import { ourBoard } from '../src/scouting';
import { emptyTalk, say } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [5, 9];
/** Each seed's league at the draft's opening: with talk (its letters written over the season) and the same league made without talk. */
const withTalk = new Map<number, LeagueState>(), plain = new Map<number, LeagueState>();
/** Seed 5 without letters, with an empty talk, the GM's team on the clock. */
let atGm: LeagueState;
/** Seeds 5 and 9 without letters, an empty talk, the GM's team on the clock at each of his picks (he took the best public man before). */
const gmStates: LeagueState[] = [];
const SCOUTS = ['scout1', 'scout2', 'scout3', 'scout4', 'scout5', 'scout6', 'scout7'];

beforeAll(() => {
  for (const seed of SEEDS) {
    withTalk.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true }), fakeSim(), 'end')));
    plain.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), 'end')));
  }
  atGm = draftSim({ ...plain.get(5)!, talk: emptyTalk() }, 'mine');
  for (const seed of SEEDS) {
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
      const must = board[60]!, kid = board[2]!, a = SCOUTS[i]!, b = SCOUTS[i + 1]!;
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
    expect(kid).toBeGreaterThanOrEqual(25);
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
      const must = left(st0)[150 + 10 * i + n]!;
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
      // Every pick of a man a scout wrote about (with a feeling) is one of his calls.
      const wrote = new Set(st.talk!.messages.filter((m) => m.feeling !== undefined && ['trip', 'again', 'reply'].includes(m.kind)).map((m) => `${m.who}|${m.prospect!.id}`));
      const picked = new Set(end.draft!.picks.map((p) => p.prospect));
      const want = [...wrote].filter((k) => picked.has(k.split('|')[1]!)).sort();
      expect(end.talk!.calls.map((c) => `${c.scout}|${c.prospect}`).sort()).toEqual(want);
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
    // A man who left the league: no `now`.
    const gone = { ...old('must'), prospect: 'nobody' };
    expect(callsOf({ ...st0, talk: { ...st0.talk!, calls: [gone] } }, 'scout2')[0]!.now).toBeNull();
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
  it('a still line says it in a sentence: none ends on a bare name (T.4 of round 2)', () => {
    for (const raw of D.still) expect(/\. \{last\}\.$/.test(textOf(raw)), raw).toBe(false);
  });
  it('a must line, a kid line and a warn line name the man', () => {
    for (const raw of [...D.must, ...D.must1, ...D.kid, ...D.warn, ...D.still]) expect(textOf(raw), raw).toContain('{last}');
  });
});
