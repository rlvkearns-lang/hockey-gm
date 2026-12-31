/** The in-depth sums agree with the plain ones they sit beside, and what is kept of a finished year reads back the same (depth-stats.ts, past.ts). */
import { beforeAll, describe, expect, it } from 'vitest';
import careersJson from '@hockey/data/careers.json';
import prospectsJson from '@hockey/data/prospects.json';
import { simulateQuick } from '@hockey/sim';
import { goalieDepth, loadFromJson, newLeague, pastDepth, pastDrafts, saveToJson, simUntil, skaterDepth, teamDepth, type CareersFile, type LeagueState, type ProspectsFile } from '../src/index';
import { depthLines } from '../src/depth-stats';
import { keepYear } from '../src/past';
import { leagueFile } from './helpers';

let st: LeagueState;
beforeAll(() => {
  st = newLeague(leagueFile(), 'VAN', 7, { growth: true, careers: careersJson as unknown as CareersFile, prospects: prospectsJson as unknown as ProspectsFile, trades: true, market: true });
  for (let i = 0; i < 12; i++) st = simUntil(st, simulateQuick, 'nextUserGame', undefined, { archiveSpecialTeams: true });
}, 60_000);

describe('in-depth sums', () => {
  it('count the same games, assists and shots as the plain line', () => {
    let n = 0, all = 0, kinds = 0;
    for (const s of Object.values(st.stats.regular.skaters)) {
      if (s.gp === 0) continue;
      const d = skaterDepth(s); n++;
      expect(d.dgp).toBe(s.gp);
      expect(d.a1! + d.a2!).toBe(s.a);
      expect(d.a1!).toBeGreaterThanOrEqual(0); expect(d.a2!).toBeGreaterThanOrEqual(0);
      // A penalty shot is no kind of shot.
      const typed = [0, 1, 2, 3, 4, 5].reduce((t, k) => t + d[`ks${k}`]!, 0);
      expect(typed).toBeLessThanOrEqual(s.s); all += s.s; kinds += typed;
      expect(d.att!).toBeGreaterThanOrEqual(typed);
    }
    expect(n).toBeGreaterThan(500);
    expect(kinds / all).toBeGreaterThan(0.995);
    // Saved above expected leaves out what no expected goal covers, a goal on a penalty shot: a goal or two in a season's start, never more.
    let gap = 0;
    for (const g of Object.values(st.stats.regular.goalies)) if (g.gp > 0) { const d = goalieDepth(g), left = d.gsax! - (d.xga! - g.ga); expect(left).toBeGreaterThan(-1e-9); gap += left; }
    expect(gap / Object.values(st.stats.regular.goalies).reduce((t, g) => t + g.ga, 0)).toBeLessThan(0.01);
  });
  it('one team’s attempts for are another’s against', () => {
    const t = Object.values(teamDepth(st));
    expect(t).toHaveLength(32);
    const sum = (k: string) => t.reduce((s, x) => s + x[k]!, 0);
    expect(sum('cf')).toBe(sum('ca'));
    expect(sum('gf')).toBe(sum('ga'));
    expect(sum('xf')).toBeCloseTo(sum('xa'), 6);
    // Expected goals are goals, give or take: they are not another scale.
    expect(sum('xg') / t.reduce((s, x) => s + x.gfg! * x.gp!, 0)).toBeGreaterThan(0.85);
    expect(sum('xg') / t.reduce((s, x) => s + x.gfg! * x.gp!, 0)).toBeLessThan(1.15);
  });
  it('a finished year reads back as it was', () => {
    const lines = depthLines(st, 2027), [id, s] = Object.entries(st.stats.regular.skaters).sort((a, b) => b[1].a - a[1].a)[0]!;
    const back = pastDepth([lines[id]!], false)[0]!, now = skaterDepth(s);
    expect(back).toMatchObject({ year: 2027, gp: s.gp });
    for (const k of ['a1', 'a2', 'cfp', 'cfr', 'xfp']) expect(back.row[k]!).toBeCloseTo(now[k]!, 9);
  });
  it('is in the save', () => {
    const back = loadFromJson(saveToJson(st), leagueFile(), careersJson as unknown as CareersFile, prospectsJson as unknown as ProspectsFile);
    expect(back.stats.regular.teams).toEqual(st.stats.regular.teams);
  });
});

describe('past drafts', () => {
  it('a draft made in the save is kept whole, a man already on a team included; the older ones come from the men still known', () => {
    const p = st.prospects!.find((x) => x.club === null)!, man = st.clubs[3]!.players[0]!;
    const draft = { year: 2027, at: 2, picks: [{ overall: 1, round: 1, club: 'VAN', prospect: p.id }, { overall: 2, round: 1, club: 'BOS', prospect: man.id, from: 'TOR' }] };
    const after = { ...st, ...keepYear({ ...st, draft: draft as never }), draft: null } as LeagueState;
    expect(pastDrafts(after)[0]).toEqual({ year: 2027, whole: true, picks: [[1, 1, 'VAN', p.id, p.name, p.position, ''], [2, 1, 'BOS', man.id, man.name, man.position, 'TOR']] });
    const old = pastDrafts(st);
    expect(old.length).toBeGreaterThan(10);
    expect(old.every((d) => !d.whole)).toBe(true);
    expect(old.map((d) => d.year)).toEqual([...old.map((d) => d.year)].sort((a, b) => b - a));
  });
});
