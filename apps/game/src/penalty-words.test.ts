/** The box score's penalty lines, worded from a hand-made result; an old box score (no kind) reads as it did. */
import { describe, expect, it } from 'vitest';
import type { GoalSummary, PenaltySummary } from '@hockey/sim';
import { penaltyItem, penaltyLine } from './penalty-words';
import type { BoxView } from './protocol';
import { boxScorePage } from './ui/box-score';
import type { App } from './ui/app';

const names: Record<string, string> = { a: 'Ann Able', b: 'Bo Baker', c: 'Cy Cole', g: 'Gus Goalie' };
const name = (id: string) => names[id] ?? id;
const pen = (over: Partial<PenaltySummary>): PenaltySummary => ({ period: 1, clock: 300, side: 'home', player: 'a', call: 'Tripping', minutes: 2, ...over });
const item = (over: Partial<PenaltySummary>, goals: GoalSummary[] = []) => penaltyItem(pen(over), goals, 'TOR', name);

describe('penalty wording', () => {
  it('words each call as the brief says, with minutes as m:ss', () => {
    const c = (over: Partial<PenaltySummary>) => { const x = item(over); return `${x.call} ${x.minutes}`; };
    expect(c({ kind: 'fight', call: 'Fighting (major)', minutes: 5 })).toBe('Fighting (major) 5:00');
    expect(c({ kind: 'major', call: 'Boarding (major)', minutes: 5 })).toBe('Boarding (major) 5:00');
    expect(c({ kind: 'misconduct', call: 'Misconduct', minutes: 10 })).toBe('Misconduct 10:00');
    expect(c({ kind: 'game', call: 'Game misconduct', minutes: 10 })).toBe('Game misconduct 10:00');
    expect(c({ kind: 'match', call: 'Match penalty', minutes: 5 })).toBe('Match penalty 5:00');
    expect(c({ kind: 'bench', player: '', call: 'Too many men on the ice (bench)', minutes: 2 })).toBe('Too many men (bench) 2:00');
    expect(c({ kind: 'bench', player: '', call: 'Delay of game, unsuccessful challenge (bench)', minutes: 2 })).toBe('Delay of game, unsuccessful challenge (bench) 2:00');
    expect(c({ kind: 'double', call: 'High-sticking (double minor)', minutes: 4 })).toBe('High-sticking (double minor) 4:00');
    expect(c({ kind: 'double', call: 'High-sticking', minutes: 4 })).toBe('High-sticking (double minor) 4:00');
    expect(c({ kind: 'minor', call: 'Hooking', minutes: 2 })).toBe('Hooking 2:00');
  });
  it('a bench penalty has no man; served by, ejected and answered the hit follow the call', () => {
    const bench = item({ kind: 'bench', player: '', servedBy: 'b', call: 'Too many men on the ice (bench)' });
    expect(bench.playerId).toBe('');
    expect(bench.servedBy).toEqual({ id: 'b', name: 'Bo Baker' });
    const out = item({ kind: 'game', call: 'Game misconduct', minutes: 10, ejected: true });
    expect(out.ejected).toBe(true);
    expect(out.servedBy).toBeNull();
    expect(item({ kind: 'fight', call: 'Fighting (major)', minutes: 5, answer: true }).answered).toBe(true);
    expect(item({ kind: 'fight', call: 'Fighting (major)', minutes: 5 }).answered).toBe(false);
  });
  it('only the fighting majors of an answer whistle carry the answered tag, not the hit or its other calls', () => {
    const all = { answer: true as const, period: 2, clock: 500 };
    const calls = [
      pen({ ...all, kind: 'major', call: 'Boarding (major)', minutes: 5, side: 'home', player: 'a' }),
      pen({ ...all, kind: 'fight', call: 'Fighting (major)', minutes: 5, side: 'away', player: 'b' }),
      pen({ ...all, kind: 'fight', call: 'Fighting (major)', minutes: 5, side: 'home', player: 'c' }),
      pen({ ...all, kind: 'misconduct', call: 'Misconduct', minutes: 10, side: 'home', player: 'a' }),
    ];
    const tags = calls.map((p) => penaltyItem(p, [], 'TOR', name).answered);
    expect(tags).toEqual([false, true, true, false]);
    expect(calls.map((p) => /answered the hit/.test(penaltyLine(penaltyItem(p, [], 'TOR', name))))).toEqual(tags);
  });
  it('a penalty shot reads Penalty shot (call) and scored or saved, by the goal the shot left', () => {
    const shot = pen({ kind: 'shot', call: 'Penalty shot, hooking', minutes: 0, side: 'away', player: 'c' });
    const goal: GoalSummary = { period: 1, clock: 300, side: 'home', scorer: 'a', assists: [], strength: 'even', emptyNet: false, kind: 'wrist', penaltyShot: true };
    const scored = penaltyItem(shot, [goal], 'TOR', name), saved = penaltyItem(shot, [], 'TOR', name);
    expect(scored.call).toBe('Penalty shot (Hooking)');
    expect(scored.shot).toBe('scored');
    expect(saved.shot).toBe('saved');
    expect(scored.minutes).toBe('');
    // A goal of another moment, or an ordinary goal, is not this shot's.
    expect(penaltyItem(shot, [{ ...goal, clock: 301 }, { ...goal, penaltyShot: undefined }], 'TOR', name).shot).toBe('saved');
  });
  it('a penalty with no kind (an old save) reads as before: the call, then its minutes', () => {
    const x = item({ call: 'High-sticking', minutes: 4 });
    expect(x.call).toBe('High-sticking');
    expect(x.minutes).toBe('4 min');
    expect(x.servedBy).toBeNull();
    expect(x.ejected).toBe(false);
    expect(x.shot).toBeNull();
    expect(penaltyLine(x)).toBe('Ann Able High-sticking 4 min');
  });
});

const skater = (id: string, pim: number) => ({ id, name: `Man ${id}`, number: 9, position: 'C', g: 0, a: 0, p: 0, plusMinus: 0, pim, s: 0, hits: 0, blocks: 0, fow: 0, fol: 0, toi: 600, ppToi: 0, shToi: 0 });
const goalie = (id: string, pim: number) => ({ id, name: `Goalie ${id}`, number: 31, shotsAgainst: 20, saves: 18, goalsAgainst: 2, savePct: 0.9, toi: 3600, decision: 'W' as const, pim });
const view = (extra: Partial<BoxView>): BoxView => ({
  id: 'g1', date: '2027-10-10', label: null, home: 'TOR', away: 'VAN', score: { home: 2, away: 1 }, decidedIn: 'regulation', trimmed: false,
  periods: ['1st'], byPeriod: { home: [2], away: [1] }, scoring: [], penalties: [], shootout: [], team: [],
  skaters: { home: [skater('a', 7)], away: [] }, goalies: { home: [goalie('g', 2)], away: [goalie('h', 0)] }, stars: [], decisions: [], shots: null, ...extra,
} as unknown as BoxView);
const draw = async (v: BoxView) => { const root = document.createElement('div'); await boxScorePage({ client: { get: async () => v } } as unknown as App, root, ['g1']); return root; };

describe('box score page', () => {
  it('draws each penalty line with its notes', async () => {
    const lines = [
      penaltyItem(pen({ kind: 'fight', call: 'Fighting (major)', minutes: 5, answer: true }), [], 'TOR', name),
      penaltyItem(pen({ kind: 'game', call: 'Game misconduct', minutes: 10, ejected: true, player: 'b' }), [], 'TOR', name),
      penaltyItem(pen({ kind: 'bench', call: 'Too many men on the ice (bench)', player: '', servedBy: 'c' }), [], 'TOR', name),
      penaltyItem(pen({ kind: 'shot', call: 'Penalty shot, tripping', minutes: 0 }), [], 'TOR', name),
    ];
    const root = await draw(view({ penalties: [{ period: '1st', items: lines }] }));
    const li = [...root.querySelectorAll('.goals li')].map((x) => x.textContent ?? '');
    expect(li[0]).toMatch(/Ann Able Fighting \(major\).*answered the hit.*5:00/);
    expect(li[1]).toMatch(/Bo Baker Game misconduct.*ejected.*10:00/);
    expect(li[2]).toMatch(/Too many men \(bench\).*served by Cy Cole.*2:00/);
    expect(li[2]).not.toMatch(/Ann Able/);
    expect(li[3]).toMatch(/Ann Able Penalty shot \(Tripping\).*saved/);
  });
  it('a penalty from an old save draws as it did', async () => {
    const root = await draw(view({ penalties: [{ period: '1st', items: [penaltyItem(pen({ call: 'Hooking' }), [], 'TOR', name)] }] }));
    expect(root.querySelector('.goals li')?.textContent).toMatch(/Ann Able Hooking.*2 min/);
  });
  it('a penalty-shot goal is tagged PS where a power-play goal is tagged PP (the view carries the tag)', async () => {
    const g = { clock: '5:00', side: 'home', club: 'TOR', scorer: 'Ann', scorerId: 'a', assists: [], assistIds: [], strength: 'PS', score: '0-1', gwg: false };
    const root = await draw(view({ scoring: [{ period: '1st', goals: [g] }] } as never));
    expect([...root.querySelectorAll('.tag')].map((t) => t.textContent)).toContain('PS');
  });
  it('shows the goalies\' and the bench\'s penalty minutes, so a team\'s minutes add up', async () => {
    const root = await draw(view({ team: [{ label: 'PIM', away: '0', home: '11' }, { label: 'Bench PIM', away: '0', home: '2' }] }));
    const th = [...root.querySelectorAll('th')].map((x) => x.textContent);
    expect(th.filter((x) => x === 'PIM').length).toBeGreaterThanOrEqual(3);
    const goalieTable = [...root.querySelectorAll('table')].find((t) => t.textContent?.includes('Goalie g'))!;
    const col = [...goalieTable.querySelectorAll('th')].findIndex((x) => x.textContent === 'PIM');
    expect(col).toBeGreaterThan(0);
    expect(goalieTable.querySelector('tbody tr')!.children[col]!.textContent).toBe('2');
    expect(root.textContent).toContain('Bench PIM');
  });
});
