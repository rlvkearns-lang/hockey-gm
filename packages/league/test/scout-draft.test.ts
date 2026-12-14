/** The draft: a scout speaks up when the GM is on the clock, remembers what the GM did with his man, and every pick of a man a scout wrote about is kept as his call (`scout-draft.ts`). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { draftPick, draftSim, newLeague, onClock, openSummer, publicRank, simUntil, standingWith, TUNING, type Call, type LeagueState, type Message, type ProspectsFile } from '../src/index';
import { afterPick, callsOf, draftVoices } from '../src/scout-draft';
import { BITS } from '../src/scout-bits';
import { splitPrefix } from '../src/scout-tags';
import { sharesFamily } from '../src/scout-note';
import { ourBoard } from '../src/scouting';
import { emptyTalk, say } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const SEEDS = [5, 9];
/** Each seed's league at the draft's opening: with talk (its letters written over the season) and the same league made without talk. */
const withTalk = new Map<number, LeagueState>(), plain = new Map<number, LeagueState>();
/** Seed 5 without letters, with an empty talk, the GM's team on the clock. */
let atGm: LeagueState;

beforeAll(() => {
  for (const seed of SEEDS) {
    withTalk.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file, talk: true }), fakeSim(), 'end')));
    plain.set(seed, openSummer(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), 'end')));
  }
  atGm = draftSim({ ...plain.get(5)!, talk: emptyTalk() }, 'mine');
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

  it('a must man and a for man on the board: the must voice first, at most two messages; called twice it adds nothing', () => {
    const board = left(atGm);
    const must = board[60]!, kid = board[2]!;
    let st = letter(letter(atGm, 'scout1', must, 'must'), 'scout1', must, 'must', 'again');
    st = letter(st, 'scout2', kid, 'for');
    const out = draftVoices(st);
    const said = draftMsgs(out);
    expect(said.length).toBeGreaterThanOrEqual(1);
    expect(said.length).toBeLessThanOrEqual(2);
    expect(said[0]!.who).toBe('scout1');
    expect(said[0]!.prospect!.id).toBe(must);
    expect(said[0]!.feeling).toBe('must');
    expect(said[0]!.off).toBe(true);
    expect(said[0]!.k).toBe(`draft|${atGm.draft!.year}|${onClock(atGm)!.overall}|${must}`);
    expect(said[0]!.text).toContain(nameOf(atGm, must).split(' ').slice(1).join(' '));
    if (said[1] !== undefined) { expect(said[1].who).toBe('scout2'); expect(said[1].prospect!.id).toBe(kid); }
    expect(draftVoices(out)).toEqual(out);
  });

  it('a for man far down our board stays silent; one near the top speaks', () => {
    const board = left(atGm);
    expect(draftMsgs(draftVoices(letter(atGm, 'scout2', board[40]!, 'for')))).toHaveLength(0);
    const near = draftMsgs(draftVoices(letter(atGm, 'scout2', board[TUNING.talk.draft.reach - 1]!, 'for')));
    expect(near).toHaveLength(1);
    expect(near[0]!.feeling).toBe('for');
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
    for (const i of [150, 160, 170, 180, 190, 200, 210, 220]) {
      const must = left(atGm)[i]!;
      let st = draftVoices(letter(atGm, 'scout1', must, 'must'));
      const first = draftMsgs(st)[0]!;
      expect(first.prospect!.id).toBe(must);
      st = draftSim(draftPick(st, left(st)[0]!), 'mine');
      expect(onClock(st)!.club).toBe('TOR');
      if (st.prospects!.find((p) => p.id === must)!.club !== null) continue;
      const next = draftMsgs(st).filter((m) => m.id > first.id && m.who === 'scout1');
      if (next.length === 0) { quiet++; continue; }
      again++;
      expect(next).toHaveLength(1);
      expect(next[0]!.prospect!.id).toBe(must);
      expect(still.some((r) => r.test(next[0]!.text)), next[0]!.text).toBe(true);
    }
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
  it('a must line, a kid line and a warn line name the man', () => {
    for (const raw of [...D.must, ...D.must1, ...D.kid, ...D.warn, ...D.still]) expect(textOf(raw), raw).toContain('{last}');
  });
});
