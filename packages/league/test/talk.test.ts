/** The talk state: messages, reading and marking, memory, the AI's words, the save. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { loadFromJson, newLeague, saveToJson, TUNING, type LeagueState, type ProspectsFile } from '../src/index';
import { earlier, emptyTalk, keepAi, markRead, remember, say, standingWith, threadOf, threads, todayOf, unreadCount, withTalk, type Message } from '../src/talk';
import { SAID_MAX } from '../src/said';
import { addDays } from '../src/util';
import { leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
let base: LeagueState, plain: LeagueState;
beforeAll(() => {
  plain = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  base = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file, talk: true });
}, 60000);

type In = Omit<Message, 'id' | 'date'>;
const them = (who: string, text = 'hello', extra: Partial<In> = {}): In => ({ who, from: 'them', kind: 'trip', text, ...extra });
const later = (st: LeagueState, days: number): LeagueState => ({ ...st, day: st.day + days });

describe('say', () => {
  it('gives ids 1, 2, 3 and today\'s date, and an empty talk without clock or random', () => {
    expect(base.talk).toEqual(emptyTalk());
    let st = say(base, them('scout1'));
    st = say(st, them('scout2'));
    st = say(st, { who: 'scout1', from: 'me', kind: 'me', text: 'ok' });
    expect(st.talk!.messages.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(st.talk!.messages.every((m) => m.date === addDays(st.start, st.day) && m.date === todayOf(st))).toBe(true);
    expect(todayOf(later(st, 10))).toBe(addDays(st.start, st.day + 10));
  });
  it('a message from me is born read; one from them is not', () => {
    const st = say(say(base, them('scout1')), { who: 'scout1', from: 'me', kind: 'me', text: 'ok' });
    expect(st.talk!.messages[0]!.read).toBeUndefined();
    expect(st.talk!.messages[1]!.read).toBe(true);
    expect(unreadCount(st)).toBe(1);
  });
  it('the cap drops the oldest, ids are never reused, and threads still count right', () => {
    let st = base;
    const cap = TUNING.talk.cap;
    for (let i = 0; i < cap + 5; i++) st = say(st, them(i % 2 === 0 ? 'scout1' : 'scout2', `m${i}`));
    expect(st.talk!.messages).toHaveLength(cap);
    expect(st.talk!.messages[0]!.id).toBe(6);
    expect(st.talk!.next).toBe(cap + 6);
    st = say(st, them('scout3'));
    expect(st.talk!.messages[st.talk!.messages.length - 1]!.id).toBe(cap + 6);
    const total = threads(st).reduce((a, t) => a + t.unread, 0);
    expect(total).toBe(cap);
    expect(unreadCount(st)).toBe(cap);
  });
  it('returns the state unchanged on a league without talk', () => {
    expect(say(plain, them('scout1'))).toBe(plain);
    expect(remember(plain, 'scout1', { what: 'heard', weight: 0.1 })).toBe(plain);
    expect(markRead(plain, 'scout1')).toBe(plain);
    expect(keepAi(plain, 1, 'k', 'x')).toBe(plain);
    expect(threadOf(plain, 'scout1')).toEqual([]);
    expect(threads(plain)).toEqual([]);
    expect(unreadCount(plain)).toBe(0);
    expect(earlier(plain, 'scout1', 'p')).toEqual([]);
    expect(standingWith(plain, 'scout1')).toBe(0);
  });
});

describe('reading', () => {
  it('threadOf is oldest first; threads newest thread first with the right unread numbers; markRead clears one person', () => {
    let st = say(base, them('scout1', 'a'));
    st = say(st, them('scout2', 'b'));
    st = say(st, them('scout1', 'c'));
    st = say(st, them('scout3', 'd'));
    st = say(st, them('scout2', 'e'));
    expect(threadOf(st, 'scout1').map((m) => m.text)).toEqual(['a', 'c']);
    expect(threads(st).map((t) => [t.who, t.last.text, t.unread])).toEqual([['scout2', 'e', 2], ['scout3', 'd', 1], ['scout1', 'c', 2]]);
    expect(unreadCount(st)).toBe(5);
    const st2 = markRead(st, 'scout2');
    expect(threads(st2).map((t) => [t.who, t.unread])).toEqual([['scout2', 0], ['scout3', 1], ['scout1', 2]]);
    expect(unreadCount(st2)).toBe(3);
    expect(unreadCount(st)).toBe(5);
  });
  it('earlier gives his messages about that man, oldest first', () => {
    let st = say(base, them('scout1', 'a', { prospect: { id: 'p1', name: 'One' } }));
    st = say(st, them('scout1', 'b', { prospect: { id: 'p2', name: 'Two' } }));
    st = say(st, them('scout2', 'c', { prospect: { id: 'p1', name: 'One' } }));
    st = say(st, them('scout1', 'd', { prospect: { id: 'p1', name: 'One' } }));
    expect(earlier(st, 'scout1', 'p1').map((m) => m.text)).toEqual(['a', 'd']);
  });
});

describe('keepAi', () => {
  it('stores cleaned text once; refuses another k, an unknown id and a second text', () => {
    const st = say(base, them('scout1', 'a', { k: 'K1' }));
    const a = keepAi(st, 1, 'K1', '  one   two\nthree ');
    expect(a.talk!.messages[0]!.ai).toBe('one two three');
    expect(keepAi(st, 1, 'K2', 'x')).toBe(st);
    expect(keepAi(st, 9, 'K1', 'x')).toBe(st);
    expect(keepAi(a, 1, 'K1', 'other')).toBe(a);
    expect(keepAi(st, 1, 'K1', '   ')).toBe(st);
    const long = keepAi(st, 1, 'K1', 'word '.repeat(300));
    expect(long.talk!.messages[0]!.ai!.length).toBeLessThanOrEqual(SAID_MAX);
  });
  it('refuses a message made without a k', () => {
    const st = say(base, them('scout1', 'a'));
    expect(keepAi(st, 1, 'K1', 'x')).toBe(st);
    expect(keepAi(st, 1, undefined as never, 'x')).toBe(st);
  });
});

describe('the writers leave the state they were given unchanged', () => {
  it('say, remember, markRead and keepAi', () => {
    const choices = [{ key: 'a', label: 'A' }];
    const st = remember(say(base, them('scout1', 'a', { k: 'K1', choices })), 'scout1', { what: 'heard', weight: 0.1 });
    const was = JSON.stringify(st);
    say(st, them('scout1', 'b'));
    remember(st, 'scout1', { what: 'asked', weight: 0.05 });
    markRead(st, 'scout1');
    keepAi(st, 1, 'K1', 'words');
    expect(JSON.stringify(st)).toBe(was);
  });
  it('say copies the choices it is given', () => {
    const choices = [{ key: 'a', label: 'A' }];
    const st = say(base, them('scout1', 'a', { choices }));
    choices.push({ key: 'b', label: 'B' });
    choices[0]!.label = 'changed';
    expect(st.talk!.messages[0]!.choices).toEqual([{ key: 'a', label: 'A' }]);
  });
});

describe('the summer', () => {
  it('a message said in the off-season is marked off; one said in the season is not', () => {
    const inSeason = say(base, them('scout1'));
    expect(inSeason.talk!.messages[0]!.off).toBeUndefined();
    const summer = { ...base, offseason: { season: base.season } as never };
    const said = say(summer, them('scout1'));
    expect(said.talk!.messages[0]!.off).toBe(true);
    expect(said.talk!.messages[0]!.date).toBe(todayOf(summer));
  });
});

describe('memory', () => {
  it('standingWith is 0 with no memos, about 0.5 the day after tookHis and about half of it halfDays later', () => {
    expect(standingWith(base, 'scout1')).toBe(0);
    const st = remember(base, 'scout1', { what: 'tookHis', weight: TUNING.talk.weights.tookHis });
    expect(standingWith(st, 'scout1')).toBeCloseTo(0.5, 2);
    expect(standingWith(later(st, 1), 'scout1')).toBeCloseTo(0.5, 2);
    expect(standingWith(later(st, TUNING.talk.fade.halfDays), 'scout1')).toBeCloseTo(0.25, 2);
    expect(standingWith(st, 'scout2')).toBe(0);
  });
  it('stays within -1 and 1 and sums the memos', () => {
    let st = base;
    for (let i = 0; i < 5; i++) st = remember(st, 'scout1', { what: 'tookHis', weight: 0.5 });
    expect(standingWith(st, 'scout1')).toBe(1);
    st = base;
    st = remember(st, 'scout1', { what: 'tookHis', weight: 0.5 });
    st = remember(st, 'scout1', { what: 'passedHis', weight: -0.3 });
    expect(standingWith(st, 'scout1')).toBeCloseTo(0.2, 6);
  });
  it('a person keeps at most `memos` memos, the oldest go', () => {
    let st = base;
    for (let i = 0; i < TUNING.talk.memos + 7; i++) st = remember(st, 'scout1', { what: 'heard', about: `p${i}`, weight: 0.1 });
    const m = st.talk!.memory.scout1!;
    expect(m).toHaveLength(TUNING.talk.memos);
    expect(m[0]!.about).toBe('p7');
    expect(m[m.length - 1]!.about).toBe(`p${TUNING.talk.memos + 6}`);
    expect(m[0]!.date).toBe(todayOf(st));
  });
});

describe('withTalk and the save', () => {
  it('adds an empty talk to a league with scouts and leaves one without scouts alone', () => {
    const noTalk = { ...base }; delete noTalk.talk;
    expect(withTalk(noTalk).talk).toEqual(emptyTalk());
    expect(withTalk(base)).toBe(base);
    const bare = { ...noTalk }; delete bare.scouts;
    expect(withTalk(bare)).toBe(bare);
  });
  it('a league made without talk has none and equals the same league with talk removed', () => {
    expect('talk' in plain).toBe(false);
    const copy = { ...base }; delete copy.talk;
    expect(JSON.stringify(copy)).toBe(JSON.stringify(plain));
  });
  it('talk needs prospects and scouts', () => {
    expect(() => newLeague(leagueFile(), 'TOR', 5, { talk: true })).toThrow();
  });
  it('round-trips through saveToJson and loadFromJson', () => {
    let st = say(base, them('scout1', 'a', { prospect: { id: 'p1', name: 'One' }, choices: [{ key: 'k', label: 'L' }], feeling: 'must' }));
    st = remember(st, 'scout1', { what: 'heard', weight: 0.1 });
    const back = loadFromJson(saveToJson(st), leagueFile(), undefined, file);
    expect(back.talk).toEqual(st.talk);
  });
  it('a save without talk loads without it, and withTalk of the loaded league adds an empty one', () => {
    const back = loadFromJson(saveToJson(plain), leagueFile(), undefined, file);
    expect('talk' in back).toBe(false);
    expect(withTalk(back).talk).toEqual(emptyTalk());
  });
  it('a damaged talk throws "damaged save: talk"', () => {
    const j = JSON.parse(saveToJson(base)) as { talk: Record<string, unknown> };
    j.talk.messages = 'nope';
    expect(() => loadFromJson(JSON.stringify(j), leagueFile(), undefined, file)).toThrow('damaged save: talk');
    j.talk = null as never;
    expect(() => loadFromJson(JSON.stringify(j), leagueFile(), undefined, file)).toThrow('damaged save: talk');
  });
  it('a talk over its caps is cut on loading', () => {
    const j = JSON.parse(saveToJson(base)) as { talk: { messages: unknown[]; calls: unknown[]; next: number } };
    j.talk.messages = Array.from({ length: TUNING.talk.cap + 3 }, (_, i) => ({ id: i + 1, date: '2026-11-01', who: 'scout1', from: 'them', kind: 'trip', text: 't' }));
    j.talk.next = TUNING.talk.cap + 4;
    const back = loadFromJson(JSON.stringify(j), leagueFile(), undefined, file);
    expect(back.talk!.messages).toHaveLength(TUNING.talk.cap);
    expect(back.talk!.messages[0]!.id).toBe(4);
  });
  it('a loaded talk\'s next number is past its largest message id', () => {
    const j = JSON.parse(saveToJson(say(say(base, them('scout1')), them('scout2')))) as { talk: { next: number } };
    j.talk.next = 1;
    const back = loadFromJson(JSON.stringify(j), leagueFile(), undefined, file);
    expect(back.talk!.next).toBe(3);
    const again = say(back, them('scout3'));
    expect(again.talk!.messages.map((m) => m.id)).toEqual([1, 2, 3]);
    const k = JSON.parse(saveToJson(base)) as { talk: { next: number } };
    k.talk.next = 50;
    expect(loadFromJson(JSON.stringify(k), leagueFile(), undefined, file).talk!.next).toBe(50);
  });
});
