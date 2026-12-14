/** Two pure reads a page uses on a scout's letter: `isThinLine` (his "not much to tell you") and `letterReport` (the report with the speaking gate lifted). They change nothing a rating, a ranking or a pick reads. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { isThinLine, newLeague, report, simUntil, type LeagueState, type ProspectsFile } from '../src/index';
import { letterReport } from '../src/report';
import { thinLine } from '../src/scout-letters';
import { fakeSim, leagueFile } from './helpers';

let st: LeagueState;
beforeAll(() => {
  st = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: prospectsJson as unknown as ProspectsFile, talk: true });
  st = simUntil(st, fakeSim(), { date: '2027-02-01' });
}, 300000);

describe('isThinLine', () => {
  it('is true for every thin line whatever its slots were filled with, and false for a letter', () => {
    for (let i = 0; i < 30; i++) {
      expect(isThinLine(thinLine(1 + (i % 3), i % 2 === 0 ? null : { name: 'Brady MacLeod', more: 3 + (i % 4) }, `k${i}`))).toBe(true);
    }
    for (const m of st.talk!.messages.filter((x) => x.from === 'them' && x.feeling !== undefined && x.text.split(' ').length > 12)) expect(isThinLine(m.text)).toBe(false);
  });
});

describe('letterReport', () => {
  it('is the report where the lead scout speaks, and holds the facts of a man he would not have spoken of otherwise', () => {
    let lifted = 0;
    for (const p of st.prospects!.filter((q) => q.club === null)) {
      const r = report(st, p), l = letterReport(st, p);
      if (r === null) { expect(l).toBeNull(); continue; }
      expect(l).not.toBeNull();
      if (r.said !== null) expect(l).toEqual(r);
      else if (l!.said !== null) { lifted++; expect(l!.facts).not.toBeNull(); expect({ ...l!, said: null, facts: null }).toEqual(r); }
    }
    expect(lifted).toBeGreaterThan(0);
  });
});
