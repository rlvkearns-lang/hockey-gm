/** Going on with a scout about a kid (`scout-more.ts`): what can be asked, that he says something new each time, and that he says so when there is nothing left. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { askScoutFor, askScoutMore, newLeague, scoutAsks, simUntil, threadOf, type LeagueState, type ProspectsFile } from '../src/index';
import { isRealProspect } from '../src/prospects';
import { draftYear } from '../src/draft';
import { noteInput } from '../src/report';
import { staffRead } from '../src/scouting';
import { fakeSim, leagueFile } from './helpers';

let st: LeagueState;
beforeAll(() => { st = simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: prospectsJson as unknown as ProspectsFile, talk: true, people: true }), fakeSim(), { date: '2027-03-01' }); }, 120_000);
const known = () => st.prospects!.filter((p) => p.year === draftYear(st) && !isRealProspect(p) && (staffRead(st, p)?.reads ?? []).some((r) => r.views >= 3) && noteInput(st, p) !== null).slice(0, 25);
const words = (s: LeagueState, who: string): string[] => threadOf(s, who).filter((m) => m.from === 'them').map((m) => m.text);

describe('asking again', () => {
  it('the same kid never gets the same words back, and there is an end to it', () => {
    for (const p of known()) {
      let s = st, who = '';
      const said: string[] = [];
      for (let i = 0; i < 14; i++) {
        const r = askScoutFor(s, p.id);
        if (r.st === s) break;
        s = r.st; who = r.who; said.push(words(s, who).at(-1)!);
      }
      expect(new Set(said).size, `${p.name}: ${said.join(' / ')}`).toBe(said.length);
      expect(said.length).toBeLessThan(14);
      expect(said.length).toBeGreaterThan(1);
      // The last thing he says is that there is no more, and asking once again adds nothing.
      expect(threadOf(s, who).at(-1)!.voice!.event).toBe('scout.out');
      expect(askScoutFor(s, p.id).st).toBe(s);
      for (const t of said) expect(t).not.toMatch(/\bclubs?\b|\{|\}|undefined/);
    }
  });
});

describe('a second question', () => {
  it('is about the kid he last spoke of, is answered in his thread, and is gone once asked', () => {
    let asked = 0;
    for (const p of known()) {
      const first = askScoutFor(st, p.id), last = p.name.slice(p.name.indexOf(' ') + 1), rows = scoutAsks(first.st, first.who);
      for (const row of rows) {
        if (row.key !== 'watch') expect(row.text).toContain(last);
        const next = askScoutMore(first.st, first.who, row.key), t = threadOf(next, first.who).slice(-2);
        expect(t.map((m) => m.from)).toEqual(['me', 'them']);
        expect(t[0]!.text).toBe(row.text);
        expect(t[1]!.text).not.toMatch(/\{|\}|undefined/);
        expect(scoutAsks(next, first.who).filter((r) => r.key === row.key && r.text === row.text)).toEqual([]);
        asked++;
      }
    }
    expect(asked).toBeGreaterThan(20);
  });

  it('moves nothing: not the board, not a read, not the draft', () => {
    const p = known()[0]!, first = askScoutFor(st, p.id), next = askScoutMore(first.st, first.who, scoutAsks(first.st, first.who)[0]!.key);
    expect({ ...next, talk: undefined }).toEqual({ ...first.st, talk: undefined });
  });

  it('nothing but what is offered can be asked', () => {
    const p = known()[0]!, first = askScoutFor(st, p.id);
    expect(() => askScoutMore(first.st, first.who, 'here')).toThrow();
    expect(() => askScoutMore(first.st, first.who, 'nonsense')).toThrow();
  });
});
