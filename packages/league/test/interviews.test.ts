import { beforeAll, describe, expect, it } from 'vitest';
import prospects from '@hockey/data/prospects.json';
import { lastGames, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import { interviewFor, interviewOptions, interviewTurn, interviewView } from '../src/interviews';
import { talkFromSaved, todayOf } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

const file = prospects as unknown as ProspectsFile;
let start: LeagueState, st: LeagueState, goalie: Prospect;
const candidate = (s: LeagueState, id: string) => s.prospects!.find(p => p.id === id)!;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s), leagueFile(), undefined, file);

beforeAll(() => {
  start = newLeague(leagueFile(), 'VAN', 7, { growth: true, prospects: file, talk: true });
  st = simUntil(start, fakeSim(), { date: '2026-11-02' });
  goalie = st.prospects!.find(p => p.position === 'G' && p.club === null)!;
}, 60_000);

describe('private draft meetings', () => {
  it('keeps the clip, a specific phrasing and its follow-up across saves and another month of games', () => {
    const id = goalie.id;
    const line = lastGames(st, goalie)[0]!;
    const first = interviewView(st, goalie).choices[0]!;
    expect(first.question).toContain(line.sa + ' shots against ' + line.opponent);
    const alternatives = interviewOptions(st, id, first.key);
    expect(alternatives.length).toBeGreaterThan(1);
    const met = interviewTurn(st, id, first.key, 1);
    const saved = interviewFor(met, id)!;
    expect(saved.turns[0]).toMatchObject({ ...first, reply: alternatives[1], focus: 'game', date: todayOf(st) });
    const second = interviewView(met, goalie).choices[0]!;
    const follow = interviewOptions(met, id, second.key);
    const later = simUntil(reload(met), fakeSim(), { date: '2026-12-02' });
    expect(lastGames(later, candidate(later, id))[0]!.date).not.toBe(line.date);
    expect(interviewView(later, candidate(later, id)).choices[0]).toEqual(second);
    expect(interviewOptions(later, id, second.key)).toEqual(follow);
    const done = reload(interviewTurn(later, id, second.key));
    expect(interviewFor(done, id)!.turns).toEqual([saved.turns[0], { ...second, date: todayOf(later), focus: 'game', subject: saved.turns[0]!.subject, reply: follow[0] }]);
    expect(interviewTurn(done, id, second.key)).toBe(done);
    const moved = { ...candidate(done, id), club: 'SEA', picked: [2, 45] as [number, number] };
    expect(interviewView(done, moved)).toEqual({ turns: interviewFor(done, id)!.turns, choices: [] });
    expect(interviewFor({ ...done, userClub: 'SEA' }, id)).toBeUndefined();
  });

  it('keeps pre-season answers private and preserves a skipped career, including older Talk data', () => {
    const id = goalie.id;
    const p = candidate(start, id);
    const before = saveToJson(start);
    const first = interviewView(start, p).choices[0]!;
    expect(first.question).toContain(p.team);
    const met = interviewTurn(start, id, first.key);
    expect(saveToJson(start)).toBe(before);
    expect(met.talk!.interviews).toHaveLength(1);
    expect({ ...met, talk: { ...met.talk!, interviews: undefined } }).toEqual(start);
    expect(reload(start).talk!.interviews).toBeUndefined();
    expect(reload(met).talk).toEqual(met.talk);
    const skip = simUntil(start, fakeSim(), { date: '2026-11-01' });
    const act = simUntil(met, fakeSim(), { date: '2026-11-01' });
    expect(saveToJson({ ...act, talk: { ...act.talk!, interviews: undefined } })).toEqual(saveToJson(skip));
  });

  it('rejects stale, invented, replayed, wrong-player and late commands', () => {
    const id = goalie.id;
    const { key } = interviewView(st, goalie).choices[0]!;
    const met = interviewTurn(st, id, key);
    expect(interviewTurn(met, id, key)).toBe(met);
    expect(interviewTurn(st, id, 'Fake response')).toBe(st);
    for (const i of [0.1, -1, 300, NaN]) expect(interviewTurn(st, id, key, i)).toBe(st);
    const other = st.prospects!.find(p => p.club === null && p.id !== id)!;
    expect(interviewTurn(st, other.id, key)).toBe(st);
    for (const variant of [{ id: '8471234' }, { club: 'VAN' }, { year: 2026 }, { picked: [1, 1] as [number, number] }]) {
      const p = { ...goalie, ...variant };
      expect(interviewView(st, p).choices).toEqual([]);
    }
    for (const draft of [{ at: 1 }, { at: 0, interviewsClosed: true }, { at: 0, done: true }]) {
      const live = { ...st, draft: { year: goalie.year, ...draft } as LeagueState['draft'] };
      expect(interviewTurn(live, id, key)).toBe(live);
    }
    const plain = { ...st, talk: undefined };
    expect(interviewTurn(plain, id, key)).toBe(plain);
    expect(interviewTurn(start, id, key)).toBe(start);
  });

  it('accepts only bounded and internally consistent saved exchanges', () => {
    const id = goalie.id;
    let s = st;
    for (let i = 0; i < 6; i++) s = interviewTurn(s, id, interviewView(s, goalie).choices[0]!.key);
    expect(interviewView(s, goalie).choices).toEqual([]);
    expect(reload(s).talk).toEqual(s.talk);
    const r = interviewFor(s, id)!;
    for (const corrupted of [null, [r, r], [{ ...r, turns: [r.turns[1]] }], [{ ...r, check: { key: 'wrong', date: todayOf(st), who: 'scout1', seen: 0 } }],
      [{ ...r, turns: [{ ...r.turns[0], date: '2026-02-30' }] }], [{ ...r, turns: [{ ...r.turns[0], reply: 'x'.repeat(401) }] }]]) {
      expect(() => talkFromSaved({ ...s.talk, interviews: corrupted })).toThrow('damaged save: talk interviews');
    }
  });
});
