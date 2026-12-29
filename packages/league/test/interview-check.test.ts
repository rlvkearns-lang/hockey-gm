import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { checkInterview, checkOption } from '../src/interview-check';
import { interviewFor, interviewTurn, interviewView, type InterviewTurn } from '../src/interviews';
import { cancelSend, sendScout, setAutoScout, setSendFocus, tripScout } from '../src/scouting';
import { draftSim, loadFromJson, newLeague, openSummer, publicRank, saveToJson, simUntil,
  type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import { fakeSim, leagueFile } from './helpers';

let start: LeagueState, p: Prospect;
const reload = (st: LeagueState) => loadFromJson(saveToJson(st));
const throughMonth = (st: LeagueState) => simUntil(st, fakeSim(), { date: '2026-11-01' });
const speak = (st: LeagueState, focus: InterviewTurn['focus'] = 'type') =>
  interviewTurn(st, p.id, interviewView(st, st.prospects!.find(q => q.id === p.id)!).choices.find(c => c.key.startsWith(focus + '.'))!.key);
const ask = (st: LeagueState) => checkInterview(st, p.id, checkOption(st, p)!.key);
const messages = (st: LeagueState) => st.talk!.messages.filter(m => m.interviewCheck && m.prospect?.id === p.id);
const check = (st: LeagueState) => interviewFor(st, p.id)?.check;

beforeAll(() => {
  start = setAutoScout(newLeague(leagueFile(), 'VAN', 7, {
    growth: true, prospects: prospectsJson as unknown as ProspectsFile, talk: true,
  }), false);
  const top = publicRank(start, 2027)[0];
  p = start.prospects!.find(x => x.id === top)!;
});

describe('asking for a second opinion', () => {
  it('the GM chooses the subject and pays for the trip, without repeating the conversation', () => {
    const privateOnly = speak(start);
    const option = checkOption(privateOnly, p)!;
    const turn = interviewFor(privateOnly, p.id)!.turns[0]!;
    expect(option.who).toBe(tripScout(start, p.id));
    expect(option.label).toContain(turn.subject);
    const requested = ask(privateOnly);
    expect(requested.sentFor?.[p.id]).toBe(turn.focus);
    expect(requested.viewings).toEqual(start.viewings);
    expect(checkOption(requested, p)).toBeUndefined();
    expect(() => checkInterview(requested, p.id, option.key)).toThrow();
    expect(messages(requested).map(m => m.from)).toEqual(['me']);
    const skipped = throughMonth(privateOnly), untouched = throughMonth(start);
    expect(skipped.talk!.messages).toEqual(untouched.talk!.messages);
    expect(skipped.viewings).toEqual(untouched.viewings);
    expect(skipped.talk!.memory).toEqual(untouched.talk!.memory);
    const back = throughMonth(reload(requested));
    expect(check(back)).toMatchObject({ answered: true, returned: true, who: option.who });
    expect(back.learned?.[p.id]).toContain('t');
    expect(messages(back).map(m => m.from)).toEqual(['me', 'them']);
    for (const m of messages(back)) {
      expect(m.k).toBeUndefined();
      expect(m.who).toBe(option.who);
      expect(m.text).not.toContain(turn.reply);
    }
    expect(back.talk!.memory[option.who]).toContainEqual(expect.objectContaining({ about: p.id, what: 'asked' }));
    expect(back.prospects).toEqual(skipped.prospects);
    expect(back.news).toEqual(skipped.news);
  });

  it('a cancelled or changed trip cannot answer, even if a scout subsequently watches him', () => {
    const st = ask(speak(start));
    const cancelled = cancelSend(st, p.id);
    expect(cancelled.sent).toBeUndefined();
    for (const revised of [sendScout(cancelled, p.id, 'type'), setSendFocus(st, p.id, 'game')]) {
      const later = throughMonth(revised);
      expect(check(later)?.resolved).toBe(true);
      expect(check(later)?.answered).toBeUndefined();
      expect(messages(later)).toHaveLength(1);
    }
  });

  it('waits for capacity, and the returning scout does not borrow the lead scout’s voice', () => {
    const who = tripScout(start, p.id)!;
    let st = start;
    for (const q of st.prospects!.filter(q => q.id !== p.id && !q.club && tripScout(st, q.id) === who).slice(0, 5)) {
      st = sendScout(st, q.id, 'game');
    }
    const other = start.scouts!.map(s => s.region === 'any' && s.id !== who ? 8 : 0);
    expect(other).toContain(8);
    const first = throughMonth(ask(speak({ ...st, viewings: { [p.id]: other } })));
    expect(first.sent).toContain(p.id);
    expect(messages(first)).toHaveLength(1);
    const second = simUntil(first, fakeSim(), { date: '2026-12-01' });
    expect(messages(second)[1]?.who).toBe(who);
    expect(messages(second)[1]?.feeling).toBeUndefined();
  });

  it('a late read comes from previous viewings, and reaches Staff only when it is a call', () => {
    const watched = sendScout(start, p.id, 'type');
    const summer = openSummer(simUntil(watched, fakeSim(), 'end'));
    const st = speak(summer);
    expect(checkOption({ ...st, viewings: {} }, p)).toBeUndefined();
    const token = checkOption(st, p)!.key;
    expect(() => checkInterview({ ...st, draft: { ...st.draft!, interviewsClosed: true } }, p.id, token)).toThrow();
    const back = ask(st);
    expect(back.sent).toEqual(st.sent);
    expect(back.viewings).toEqual(st.viewings);
    expect(check(back)?.returned).toBeUndefined();
    const answer = messages(back)[1]!;
    expect(answer.feeling).toBeDefined();
    const drafted = draftSim(reload(back), 'end');
    const pick = drafted.draft!.picks.find(x => x.prospect === p.id)!;
    expect(pick).toBeDefined();
    expect(check(drafted)?.resolved).toBe(true);
    expect(drafted.talk!.calls).toContainEqual(expect.objectContaining({
      scout: answer.who, prospect: p.id, said: answer.text, date: answer.date,
      pick: { year: 2027, round: pick.round, overall: pick.overall, team: pick.club },
    }));
  });
});
